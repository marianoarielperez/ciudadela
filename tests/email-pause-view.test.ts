import { describe, expect, it } from "vitest";

import { buildEmailPauseRows, nextFeeReminderAt } from "@/lib/admin/email-pause-view";
import { PAUSABLE_EMAIL_KINDS } from "@/lib/email/kinds";
import type { EmailPauseState } from "@/lib/email/pauses";

// La vista de la grilla de Configuración → Avisos (spec 2026-11-28 §5.5). Es un
// módulo PURO: este archivo no mockea nada, y si importara Prisma o Next se caería
// acá sin DATABASE_URL. El reloj entra como parámetro.

describe("nextFeeReminderAt", () => {
  it.each([
    ["2026-11-28T15:00:00Z", "2026-11-30T13:00:00.000Z"], // sábado 28/11 → lunes 30/11 10:00 AR
    ["2026-11-30T12:59:00Z", "2026-11-30T13:00:00.000Z"], // el mismo día, antes de las 10:00
    ["2026-11-30T13:00:01Z", "2026-12-31T13:00:00.000Z"], // pasada la hora → el mes que viene
    ["2027-02-01T03:30:00Z", "2027-02-28T13:00:00.000Z"], // febrero
    ["2026-12-01T02:30:00Z", "2026-12-31T13:00:00.000Z"], // 30/11 23:30 AR: ya es diciembre en UTC, y el envío del 30 ya pasó
  ])("nextFeeReminderAt(%s) = %s", (now, expected) => {
    expect(nextFeeReminderAt(new Date(now)).toISOString()).toBe(expected);
  });

  it("en un año bisiesto febrero termina el 29", () => {
    expect(nextFeeReminderAt(new Date("2028-02-10T15:00:00Z")).toISOString()).toBe(
      "2028-02-29T13:00:00.000Z",
    );
  });

  it("diciembre cruza el año", () => {
    expect(nextFeeReminderAt(new Date("2026-12-31T13:00:01Z")).toISOString()).toBe(
      "2027-01-31T13:00:00.000Z",
    );
  });
});

const NOW = new Date("2026-11-28T15:00:00Z");

// Los cuatro estados, en el orden del catálogo, como los devuelve `emailPauses.list()`.
function states(over: Partial<Record<(typeof PAUSABLE_EMAIL_KINDS)[number], Partial<EmailPauseState>>> = {}) {
  const base: Record<(typeof PAUSABLE_EMAIL_KINDS)[number], EmailPauseState> = {
    fee_reminder: { kind: "fee_reminder", paused: true, explicit: false, updatedAt: null, updatedBy: null },
    application_payment_reminder: {
      kind: "application_payment_reminder", paused: true, explicit: false, updatedAt: null, updatedBy: null,
    },
    board_digest: { kind: "board_digest", paused: false, explicit: false, updatedAt: null, updatedBy: null },
    report_board_alert: { kind: "report_board_alert", paused: false, explicit: false, updatedAt: null, updatedBy: null },
  };
  return PAUSABLE_EMAIL_KINDS.map((k) => ({ ...base[k], ...over[k] }));
}

describe("buildEmailPauseRows", () => {
  it("arma las cuatro filas, en el orden del catálogo, con el nombre, el cuándo y el a quién", () => {
    const rows = buildEmailPauseRows(states(), new Map(), NOW);
    expect(rows.map((r) => r.kind)).toEqual([...PAUSABLE_EMAIL_KINDS]);
    expect(rows[0]).toMatchObject({
      label: "Recordatorio de vencimiento de cuota",
      when: "El último día del mes a las 10:00",
      to: "Socios con la cuota del mes impaga",
    });
  });

  it("de fábrica: el recordatorio nace pausado, sin autor ni fecha, y dice que no va a salir", () => {
    const [fee] = buildEmailPauseRows(states(), new Map(), NOW);
    expect(fee.paused).toBe(true);
    expect(fee.pausedNote).toBe("Pausado de fábrica");
    expect(fee.nextNote).toBe("Próximo envío: lunes 30/11/2026 a las 10:00 · no va a salir");
  });

  it("activo: sin nota de pausa, y el recordatorio promete su próximo envío sin el 'no va a salir'", () => {
    const rows = buildEmailPauseRows(
      states({ fee_reminder: { paused: false, explicit: true, updatedAt: new Date("2026-11-28T14:00:00Z"), updatedBy: 7 } }),
      new Map([[7, "Ana Ruiz"]]),
      NOW,
    );
    expect(rows[0].paused).toBe(false);
    expect(rows[0].pausedNote).toBeNull();
    expect(rows[0].nextNote).toBe("Próximo envío: lunes 30/11/2026 a las 10:00");
  });

  it("pausado por alguien: dice el día (en hora argentina) y quién", () => {
    const rows = buildEmailPauseRows(
      states({ board_digest: { paused: true, explicit: true, updatedAt: new Date("2026-11-28T15:30:00Z"), updatedBy: 7 } }),
      new Map([[7, "Ana Ruiz"]]),
      NOW,
    );
    expect(rows[2].paused).toBe(true);
    expect(rows[2].pausedNote).toBe("Pausado el 28/11/2026 por Ana Ruiz");
  });

  it("el día es el argentino: a las 01:00Z del 29 todavía es 28/11 acá", () => {
    const rows = buildEmailPauseRows(
      states({ board_digest: { paused: true, explicit: true, updatedAt: new Date("2026-11-29T01:00:00Z"), updatedBy: 7 } }),
      new Map([[7, "Ana Ruiz"]]),
      NOW,
    );
    expect(rows[2].pausedNote).toBe("Pausado el 28/11/2026 por Ana Ruiz");
  });

  it("si el autor ya no está entre las cuentas, lo dice", () => {
    const rows = buildEmailPauseRows(
      states({ board_digest: { paused: true, explicit: true, updatedAt: new Date("2026-11-28T15:30:00Z"), updatedBy: 7 } }),
      new Map(),
      NOW,
    );
    expect(rows[2].pausedNote).toBe("Pausado el 28/11/2026 por una cuenta que ya no existe");
  });

  it("una pausa explícita sin autor registrado no inventa uno", () => {
    const rows = buildEmailPauseRows(
      states({ board_digest: { paused: true, explicit: true, updatedAt: new Date("2026-11-28T15:30:00Z"), updatedBy: null } }),
      new Map(),
      NOW,
    );
    expect(rows[2].pausedNote).toBe("Pausado el 28/11/2026");
  });

  it("sólo el recordatorio de vencimiento tiene calendario: los otros tres no llevan próximo envío", () => {
    const rows = buildEmailPauseRows(states(), new Map(), NOW);
    expect(rows.map((r) => r.nextNote !== null)).toEqual([true, false, false, false]);
  });

  it("report_board_alert activo: ni nota de pausa ni de próximo envío", () => {
    const rows = buildEmailPauseRows(states(), new Map(), NOW);
    expect(rows[3]).toMatchObject({ paused: false, pausedNote: null, nextNote: null });
  });

  it("el próximo envío sale del reloj que se le pasa: pasado el 30, apunta a diciembre", () => {
    const rows = buildEmailPauseRows(states(), new Map(), new Date("2026-11-30T13:00:01Z"));
    expect(rows[0].nextNote).toBe("Próximo envío: jueves 31/12/2026 a las 10:00 · no va a salir");
  });
});
