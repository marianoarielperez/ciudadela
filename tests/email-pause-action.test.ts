import { beforeEach, describe, expect, it, vi } from "vitest";

// La action que pausa y reanuda uno de los cuatro correos pausables (spec
// 2026-11-28 §5.5).
//
// Es un endpoint HTTP público como cualquier server action: Next la despacha por
// el id del encabezado `Next-Action`, así que la pantalla de bloqueo de
// Configuración no la protege. Lo que la cierra es el `requireSuperadmin()` que
// la abre, y la primera prueba fija que el rechazo no lea, no escriba, no
// audite y no redirija.
//
// Lo que se asierta son los ARGUMENTOS que llegan a Prisma y a la auditoría: que
// la fila quede con `updatedBy`, que reanudar ESCRIBA `false` (nunca borra: el
// doble ni siquiera tiene `delete`), y que el `from` del asiento sea el estado
// EFECTIVO anterior —el de fábrica si no había fila—, no el `null` de "no
// existía".
//
// `vi.hoisted` porque `vi.mock` se iza al tope del archivo y el mock de prisma es
// un `const` de este módulo.
const prismaMock = vi.hoisted(() => ({
  configuration: {
    findUnique: vi.fn<(args: { where: { key: string } }) => Promise<unknown>>(async () => null),
    upsert: vi.fn(async () => ({})),
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth/require-admin", () => ({
  requireSuperadmin: vi.fn(async () => ({ ok: true, actorId: 7 })),
}));
vi.mock("@/lib/audit", () => ({ audit: vi.fn(async () => {}) }));
// `x-forwarded-for` está a propósito: la IP del asiento sale SOLO de
// `x-real-ip`, que es la que fija nginx; la otra la puede mandar el cliente.
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "10.0.0.9", "x-forwarded-for": "6.6.6.6" }),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireSuperadmin } from "@/lib/auth/require-admin";
import { setEmailPauseAction } from "@/app/admin/configuracion/actions";

/** Fija lo que hay guardado hoy, por clave. Una clave ausente del mapa devuelve
 *  `null`, que es lo que Prisma devuelve cuando la fila no existe. */
function stored(rows: Record<string, unknown>) {
  prismaMock.configuration.findUnique.mockImplementation(async ({ where }) =>
    where.key in rows ? { key: where.key, value: rows[where.key], updatedBy: 1 } : null,
  );
}

/** Ni lectura, ni escritura, ni asiento, ni redirección: el pedido se cortó
 *  antes de tocar nada. */
function expectUntouched() {
  expect(prismaMock.configuration.findUnique).not.toHaveBeenCalled();
  expect(prismaMock.configuration.upsert).not.toHaveBeenCalled();
  expect(audit).not.toHaveBeenCalled();
  expect(updateTag).not.toHaveBeenCalled();
  // Sin redirect la pantalla se queda donde está y muestra el motivo.
  expect(redirect).not.toHaveBeenCalled();
}

describe("setEmailPauseAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stored({});
    prismaMock.configuration.upsert.mockImplementation(async () => ({}));
  });

  it("sin superadmin: rechaza sin leer, escribir, auditar ni redirigir", async () => {
    vi.mocked(requireSuperadmin).mockResolvedValueOnce({
      ok: false,
      reason: "not_admin",
      error: "Solo el superadmin puede cambiar la configuración.",
    });
    // Un pedido VÁLIDO y que cambia el estado: si la guarda faltara, esto
    // escribiría y asentaría.
    const result = await setEmailPauseAction({ kind: "board_digest", paused: true });
    expect(result).toEqual({ error: "Solo el superadmin puede cambiar la configuración." });
    expectUntouched();
  });

  // Los tres primeros son correos reales del sistema que NO se pueden pausar
  // (de ellos corren plazos o la persona los espera); `__proto__` es la trampa
  // de comparar contra las claves de un objeto en vez de contra la lista.
  it.each(["receipt", "reregistration_call", "withdrawal_declared", "", "__proto__", "constructor"])(
    "rechaza %j: no es uno de los cuatro",
    async (kind) => {
      expect(await setEmailPauseAction({ kind, paused: true })).toEqual({
        error: "Ese correo no se puede pausar.",
      });
      expectUntouched();
    },
  );

  it.each([
    ["paused en 'on' (el valor de un checkbox)", { kind: "fee_reminder", paused: "on" }],
    ["paused en 1", { kind: "fee_reminder", paused: 1 }],
    ["paused en 'false' (texto)", { kind: "fee_reminder", paused: "false" }],
    ["paused undefined", { kind: "fee_reminder", paused: undefined }],
    ["sin paused", { kind: "fee_reminder" }],
    ["sin kind", { paused: true }],
    ["kind no texto", { kind: 1, paused: true }],
    ["raw nulo", null],
    ["raw undefined", undefined],
    ["raw texto", "fee_reminder"],
    ["raw lista", ["fee_reminder", true]],
  ])("rechaza un pedido mal formado: %s", async (_label, raw) => {
    expect(await setEmailPauseAction(raw)).toEqual({ error: "Pedido inválido." });
    expectUntouched();
  });

  it("reanudar un recordatorio sin fila: escribe false y asienta email_resume con from de fábrica", async () => {
    await setEmailPauseAction({ kind: "fee_reminder", paused: false });
    expect(prismaMock.configuration.findUnique).toHaveBeenCalledWith({
      where: { key: "correo_pausado:fee_reminder" },
    });
    // `false` escrito, no la fila borrada: sin fila, el recordatorio vuelve a
    // nacer pausado de fábrica.
    expect(prismaMock.configuration.upsert).toHaveBeenCalledTimes(1);
    expect(prismaMock.configuration.upsert).toHaveBeenCalledWith({
      where: { key: "correo_pausado:fee_reminder" },
      update: { value: false, updatedBy: 7 },
      create: { key: "correo_pausado:fee_reminder", value: false, updatedBy: 7 },
    });
    // `from: true` y no `null`: el recordatorio NACE pausado, así que antes de
    // este pedido estaba pausado aunque no hubiera fila.
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit).toHaveBeenCalledWith({
      userId: 7,
      action: "email_resume",
      entity: "configuration",
      entityId: "correo_pausado:fee_reminder",
      detail: { kind: "fee_reminder", from: true, to: false },
      ip: "10.0.0.9",
    });
    // Nada cacheado lee estas claves: el mailer las consulta en cada envío.
    expect(updateTag).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith("/admin/configuracion?tab=avisos&correo=reanudado");
  });

  it("pausar un recordatorio que ya está pausado de fábrica: ni escribe ni asienta", async () => {
    await setEmailPauseAction({ kind: "fee_reminder", paused: true });
    expect(prismaMock.configuration.findUnique).toHaveBeenCalledTimes(1);
    expect(prismaMock.configuration.upsert).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
    // Pero la pantalla vuelve igual a Avisos: el pedido no es un error.
    expect(redirect).toHaveBeenCalledWith("/admin/configuracion?tab=avisos&correo=pausado");
  });

  it("pausar el resumen diario: escribe true y asienta email_pause", async () => {
    await setEmailPauseAction({ kind: "board_digest", paused: true });
    expect(prismaMock.configuration.upsert).toHaveBeenCalledWith({
      where: { key: "correo_pausado:board_digest" },
      update: { value: true, updatedBy: 7 },
      create: { key: "correo_pausado:board_digest", value: true, updatedBy: 7 },
    });
    expect(audit).toHaveBeenCalledWith({
      userId: 7,
      action: "email_pause",
      entity: "configuration",
      entityId: "correo_pausado:board_digest",
      detail: { kind: "board_digest", from: false, to: true },
      ip: "10.0.0.9",
    });
    expect(updateTag).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith("/admin/configuracion?tab=avisos&correo=pausado");
  });

  // La fila manda sobre la fábrica, en las dos direcciones.
  it("un recordatorio ya reanudado (fila false) se vuelve a pausar: from es el de la fila", async () => {
    stored({ "correo_pausado:application_payment_reminder": false });
    await setEmailPauseAction({ kind: "application_payment_reminder", paused: true });
    expect(prismaMock.configuration.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { value: true, updatedBy: 7 } }),
    );
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "email_pause",
        detail: { kind: "application_payment_reminder", from: false, to: true },
      }),
    );
  });

  it("reanudar la alerta de reporte pausada a mano (fila true): asienta email_resume", async () => {
    stored({ "correo_pausado:report_board_alert": true });
    await setEmailPauseAction({ kind: "report_board_alert", paused: false });
    expect(prismaMock.configuration.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: "correo_pausado:report_board_alert" },
        update: { value: false, updatedBy: 7 },
      }),
    );
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "email_resume",
        detail: { kind: "report_board_alert", from: true, to: false },
      }),
    );
    expect(redirect).toHaveBeenCalledWith("/admin/configuracion?tab=avisos&correo=reanudado");
  });

  it("reanudar lo que ya está activo por fila: ni escribe ni asienta, y redirige igual", async () => {
    stored({ "correo_pausado:fee_reminder": false });
    await setEmailPauseAction({ kind: "fee_reminder", paused: false });
    expect(prismaMock.configuration.upsert).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith("/admin/configuracion?tab=avisos&correo=reanudado");
  });

  // Un valor que no es booleano cuenta como "sin fila" (`resolvePause`): el
  // `from` del asiento es el de fábrica, no el texto basura.
  it("una fila con basura cuenta como de fábrica para el from del asiento", async () => {
    stored({ "correo_pausado:board_digest": "true" });
    await setEmailPauseAction({ kind: "board_digest", paused: true });
    expect(prismaMock.configuration.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { value: true, updatedBy: 7 } }),
    );
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { kind: "board_digest", from: false, to: true } }),
    );
  });

  // Un POST armado a mano con campos de más no puede desviar la escritura: la
  // clave sale del `kind` validado, nunca de lo que mande el cliente.
  it("los campos de más del pedido se ignoran: escribe solo la clave del kind", async () => {
    await setEmailPauseAction({
      kind: "board_digest",
      paused: true,
      key: "asociate_activo",
      value: false,
      updatedBy: 1,
    });
    expect(prismaMock.configuration.upsert).toHaveBeenCalledTimes(1);
    expect(prismaMock.configuration.upsert).toHaveBeenCalledWith({
      where: { key: "correo_pausado:board_digest" },
      update: { value: true, updatedBy: 7 },
      create: { key: "correo_pausado:board_digest", value: true, updatedBy: 7 },
    });
  });
});
