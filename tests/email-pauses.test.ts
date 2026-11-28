import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { PAUSABLE_EMAIL_KINDS, emailPauseKey } from "@/lib/email/kinds";

// `pauses.ts` exporta el singleton `emailPauses = makeEmailPauses(prisma)`, así
// que importarlo construye el PrismaClient real, y ése tira sin DATABASE_URL.
// Se stubea el módulo (como `tests/config.test.ts`) y todo lo que se ejercita
// acá entra por `makeEmailPauses` con un doble propio.
//
// El singleton lee de `singletonRows`: alcanza para probar que `emailPauses`
// está armado sobre el cliente de la aplicación y no sobre otra cosa.
const singletonRows = vi.hoisted(() => ({}) as Record<string, unknown>);
vi.mock("@/lib/prisma", () => ({
  prisma: {
    configuration: {
      findUnique: async ({ where }: { where: { key: string } }) =>
        where.key in singletonRows ? { key: where.key, value: singletonRows[where.key] } : null,
    },
  },
}));

import { emailPauses, makeEmailPauses } from "@/lib/email/pauses";

type Row = { key: string; value: unknown; updatedBy: number | null; updatedAt: Date };

// El doble HONRA el `where` que recibe: `findUnique` filtra por `key` y
// `findMany` por `key.in`. Un doble que devolviera siempre la misma fila (o
// todas) probaría que la función corre, no que pregunte por lo que dice
// preguntar. Si el código pidiera otra forma de `where`, tira en vez de adivinar.
function makeDb(rows: Row[]) {
  const findUnique = vi.fn(async ({ where }: { where: { key: string } }) => {
    return rows.find((r) => r.key === where.key) ?? null;
  });
  const findMany = vi.fn(async ({ where }: { where: { key: { in: string[] } } }) => {
    if (!Array.isArray(where?.key?.in)) throw new Error("fake: findMany espera where.key.in");
    return rows.filter((r) => where.key.in.includes(r.key));
  });
  const db = { configuration: { findUnique, findMany } } as unknown as Pick<PrismaClient, "configuration">;
  return { db, findUnique, findMany };
}

const D = new Date("2026-11-20T15:00:00.000Z");
const row = (kind: string, value: unknown, updatedBy: number | null = 7, updatedAt: Date = D): Row => ({
  key: `correo_pausado:${kind}`,
  value,
  updatedBy,
  updatedAt,
});

describe("isPaused", () => {
  it("sin fila, los recordatorios están pausados y los otros dos activos", async () => {
    const { db } = makeDb([]);
    const pauses = makeEmailPauses(db);
    expect(await pauses.isPaused("fee_reminder")).toBe(true);
    expect(await pauses.isPaused("application_payment_reminder")).toBe(true);
    expect(await pauses.isPaused("board_digest")).toBe(false);
    expect(await pauses.isPaused("report_board_alert")).toBe(false);
  });

  it("una fila false reanuda un recordatorio; una fila true pausa el resumen", async () => {
    const { db } = makeDb([row("fee_reminder", false), row("board_digest", true)]);
    const pauses = makeEmailPauses(db);
    expect(await pauses.isPaused("fee_reminder")).toBe(false);
    expect(await pauses.isPaused("board_digest")).toBe(true);
    // Las que no tienen fila siguen en su valor de fábrica.
    expect(await pauses.isPaused("application_payment_reminder")).toBe(true);
    expect(await pauses.isPaused("report_board_alert")).toBe(false);
  });

  it("un valor que no es booleano en la fila cae al de fábrica", async () => {
    const { db } = makeDb([row("fee_reminder", "false"), row("board_digest", 1)]);
    const pauses = makeEmailPauses(db);
    expect(await pauses.isPaused("fee_reminder")).toBe(true);
    expect(await pauses.isPaused("board_digest")).toBe(false);
  });

  it("hace una lectura por la clave de esa clase, en cada llamada y sin caché", async () => {
    const { db, findUnique } = makeDb([row("fee_reminder", false)]);
    const pauses = makeEmailPauses(db);
    await pauses.isPaused("fee_reminder");
    await pauses.isPaused("fee_reminder");
    expect(findUnique).toHaveBeenCalledTimes(2);
    expect(findUnique).toHaveBeenNthCalledWith(1, { where: { key: emailPauseKey("fee_reminder") } });
  });

  it("propaga el error de la base", async () => {
    const { db, findUnique } = makeDb([]);
    findUnique.mockRejectedValueOnce(new Error("db down"));
    await expect(makeEmailPauses(db).isPaused("board_digest")).rejects.toThrow("db down");
  });
});

describe("list", () => {
  it("devuelve las cuatro en orden, con explicit, updatedAt y updatedBy", async () => {
    const { db } = makeDb([row("fee_reminder", false, 7, D)]);
    expect(await makeEmailPauses(db).list()).toEqual([
      { kind: "fee_reminder", paused: false, explicit: true, updatedAt: D, updatedBy: 7 },
      { kind: "application_payment_reminder", paused: true, explicit: false, updatedAt: null, updatedBy: null },
      { kind: "board_digest", paused: false, explicit: false, updatedAt: null, updatedBy: null },
      { kind: "report_board_alert", paused: false, explicit: false, updatedAt: null, updatedBy: null },
    ]);
  });

  it("el orden es el del catálogo aunque la base devuelva las filas al revés", async () => {
    const { db } = makeDb([
      row("report_board_alert", true),
      row("board_digest", true),
      row("application_payment_reminder", false),
      row("fee_reminder", false),
    ]);
    const list = await makeEmailPauses(db).list();
    expect(list.map((s) => s.kind)).toEqual([...PAUSABLE_EMAIL_KINDS]);
    expect(list.map((s) => s.paused)).toEqual([false, false, true, true]);
    expect(list.every((s) => s.explicit)).toBe(true);
  });

  it("hace una sola lectura, por las cuatro claves", async () => {
    const { db, findMany, findUnique } = makeDb([]);
    await makeEmailPauses(db).list();
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findUnique).not.toHaveBeenCalled();
    expect(findMany).toHaveBeenCalledWith({
      where: { key: { in: PAUSABLE_EMAIL_KINDS.map(emailPauseKey) } },
    });
  });

  it("una fila de otra clave (correo_pausado:reregistration_call) no aparece", async () => {
    const { db } = makeDb([row("reregistration_call", true), row("board_digest", true)]);
    const list = await makeEmailPauses(db).list();
    expect(list).toHaveLength(4);
    expect(list.map((s) => s.kind)).toEqual([...PAUSABLE_EMAIL_KINDS]);
    expect(list.find((s) => s.kind === "board_digest")!.paused).toBe(true);
    // Y las otras tres siguen como nacen: la fila ajena no se les cuela.
    expect(list.filter((s) => s.explicit).map((s) => s.kind)).toEqual(["board_digest"]);
  });

  it("una fila con un valor que no es booleano no cuenta como explícita ni dice desde cuándo", async () => {
    const { db } = makeDb([row("fee_reminder", "false", 9, D)]);
    const [fee] = await makeEmailPauses(db).list();
    expect(fee).toEqual({ kind: "fee_reminder", paused: true, explicit: false, updatedAt: null, updatedBy: null });
  });

  it("una fila sin autor (updatedBy null) sigue siendo explícita", async () => {
    const { db } = makeDb([row("board_digest", true, null, D)]);
    const state = (await makeEmailPauses(db).list()).find((s) => s.kind === "board_digest")!;
    expect(state).toEqual({ kind: "board_digest", paused: true, explicit: true, updatedAt: D, updatedBy: null });
  });

  it("propaga el error de la base", async () => {
    const { db, findMany } = makeDb([]);
    findMany.mockRejectedValueOnce(new Error("db down"));
    await expect(makeEmailPauses(db).list()).rejects.toThrow("db down");
  });
});

describe("el singleton", () => {
  beforeEach(() => {
    for (const k of Object.keys(singletonRows)) delete singletonRows[k];
  });

  it("emailPauses lee del cliente de la aplicación", async () => {
    expect(await emailPauses.isPaused("fee_reminder")).toBe(true);
    singletonRows[emailPauseKey("fee_reminder")] = false;
    expect(await emailPauses.isPaused("fee_reminder")).toBe(false);
  });
});
