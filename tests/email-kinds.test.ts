import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ALWAYS_ON_EMAIL_GROUPS,
  EMAIL_PAUSE_KEY_PREFIX,
  EMAIL_PAUSED_CODE,
  PAUSABLE_EMAILS,
  PAUSABLE_EMAIL_KINDS,
  emailPauseKey,
  emailPausedError,
  isEmailPaused,
  isPausableEmailKind,
  resolvePause,
} from "@/lib/email/kinds";
import * as templates from "@/lib/email/templates";

// El catálogo es la única fuente de qué correos existen y cuáles se pueden
// pausar (spec 2026-11-28 §5.1). Es un módulo puro: este archivo no mockea
// nada, y si `kinds.ts` importara Prisma o Next se caería acá sin DATABASE_URL.

describe("el catálogo de correos", () => {
  it("son exactamente cuatro pausables, y nacen pausados los dos recordatorios", () => {
    expect(PAUSABLE_EMAILS.map((e) => e.kind)).toEqual([
      "fee_reminder",
      "application_payment_reminder",
      "board_digest",
      "report_board_alert",
    ]);
    expect(PAUSABLE_EMAILS.filter((e) => e.pausedByDefault).map((e) => e.kind)).toEqual([
      "fee_reminder",
      "application_payment_reminder",
    ]);
  });

  it("la lista de claves y el catálogo dicen lo mismo y en el mismo orden", () => {
    expect([...PAUSABLE_EMAIL_KINDS]).toEqual(PAUSABLE_EMAILS.map((e) => e.kind));
  });

  it("los siempre activos son 22, en tres grupos de 9, 7 y 6", () => {
    expect(ALWAYS_ON_EMAIL_GROUPS.map((g) => g.emails.length)).toEqual([9, 7, 6]);
    expect(ALWAYS_ON_EMAIL_GROUPS.map((g) => g.title)).toEqual([
      "Comprobantes y avisos a vecinos y socios",
      "Ingreso y seguridad",
      "Re-empadronamiento y bajas",
    ]);
    for (const g of ALWAYS_ON_EMAIL_GROUPS) expect(g.reason.length).toBeGreaterThan(0);
  });

  it("toda plantilla exportada figura una sola vez en el catálogo", () => {
    // `verifyUrl` es una función de URL y `portalInvite` arma la invitación con
    // el token (la plantilla es `invitationEmail`): ninguna de las dos es un
    // correo. Una plantilla nueva obliga a decidir en qué fila va.
    const exported = Object.entries(templates)
      .filter(([, v]) => typeof v === "function")
      .map(([name]) => name)
      .filter((name) => name !== "verifyUrl" && name !== "portalInvite")
      .sort();
    const cataloged = [
      ...PAUSABLE_EMAILS.map((e) => e.template),
      ...ALWAYS_ON_EMAIL_GROUPS.flatMap((g) => g.emails.map((e) => e.template)),
    ].sort();
    expect(cataloged).toEqual(exported);
  });

  // La clave de la pausa sale de la PLANTILLA (spec §4): quien mande uno de
  // estos correos desde cualquier lugar queda cubierto sin declarar nada. Y
  // ningún otro la trae: el link de pago se registra como `fee_reminder` en la
  // base igual que el recordatorio, y pausar el recordatorio no puede frenar el
  // botón que aprieta un operador.
  it("sólo las cuatro plantillas pausables marcan pauseKind", () => {
    const at = new Date("2026-11-27T15:00:00.000Z");
    expect(
      templates.feeReminderEmail({ name: "Ana", period: "2026-11", amount: 6000, arrears: 0, debt: 0 }).pauseKind,
    ).toBe("fee_reminder");
    expect(templates.paymentReminderEmail({ url: "https://x/asociate/retomar/t" }).pauseKind)
      .toBe("application_payment_reminder");
    expect(
      templates.boardDigestEmail({
        label: "27/11/2026", payments: [], paymentsCount: 0, paymentsTotal: 0, applications: 1,
        inboxNew: 0, notificationsFailed: 0, cronFailures: [], webhookErrors: 0,
        reportsReceived: 0, reportsClaims: 0, reportsInitiatives: 0, reportsPending: 0,
      }).pauseKind,
    ).toBe("board_digest");
    expect(
      templates.reportBoardAlertEmail({
        number: 1, kind: "claim", categoryLabel: "Alumbrado", subtypeLabel: null, street: null,
        description: "x", panelUrl: "https://x/admin",
        reporter: { name: null, dni: null, phone: null, email: null, anonymous: false },
      }).pauseKind,
    ).toBe("report_board_alert");

    for (const m of [
      templates.receiptEmail({ name: "Ana", number: "2026-00001", concept: "Cuota social", amount: 6000 }),
      templates.verificationEmail({ url: "https://x/verificar/t" }),
      templates.paymentLinkEmail({ name: "Ana", count: 1, amount: 6000, url: "https://mpago.la/x", expiresAt: at }),
    ]) {
      expect(m).not.toHaveProperty("pauseKind");
    }
  });

  it("cada correo de cron tiene su hora; la alerta de reportes, ninguna", () => {
    for (const e of PAUSABLE_EMAILS) {
      if (e.kind === "report_board_alert") {
        expect(e.cronJob).toBeNull();
        expect(e.cronTime).toBeNull();
      } else {
        expect(e.cronJob).not.toBeNull();
        expect(e.cronTime).toMatch(/^\d\d:\d\d$/);
      }
    }
  });

  it("la hora de cada correo de cron es la de deploy/cron/sigev.crontab", () => {
    const tab = readFileSync("deploy/cron/sigev.crontab", "utf8");
    for (const e of PAUSABLE_EMAILS.filter((x) => x.cronJob)) {
      const line = tab
        .split("\n")
        .find((l) => !l.startsWith("#") && l.includes(`/api/cron/${e.cronJob} `))!;
      expect(line, `no hay línea de crontab para ${e.cronJob}`).toBeDefined();
      const [min, hour] = line.trim().split(/\s+/);
      expect(`${hour.padStart(2, "0")}:${min.padStart(2, "0")}`).toBe(e.cronTime);
      expect(e.when).toContain(e.cronTime!);
    }
  });
});

describe("la clave de configuración", () => {
  it("cada clave entra en la columna de 64", () => {
    for (const k of PAUSABLE_EMAIL_KINDS) expect(emailPauseKey(k).length).toBeLessThanOrEqual(64);
    expect(emailPauseKey("fee_reminder")).toBe("correo_pausado:fee_reminder");
    expect(EMAIL_PAUSE_KEY_PREFIX).toBe("correo_pausado:");
  });
});

describe("resolvePause", () => {
  it.each([["true", true], [1, true], [null, true], [{}, true], [undefined, true]])(
    "un valor que no es booleano (%j) cae al de fábrica",
    (value, expected) => {
      expect(resolvePause("fee_reminder", value)).toBe(expected);
      expect(resolvePause("board_digest", value)).toBe(false);
    },
  );

  it("true y false mandan sobre el valor de fábrica", () => {
    expect(resolvePause("fee_reminder", false)).toBe(false);
    expect(resolvePause("board_digest", true)).toBe(true);
  });
});

describe("isPausableEmailKind", () => {
  it("acepta las cuatro y rechaza lo que no es de los cuatro", () => {
    for (const k of PAUSABLE_EMAIL_KINDS) expect(isPausableEmailKind(k)).toBe(true);
    for (const v of ["receipt", "reregistration_call", "", 3, null, "__proto__"]) {
      expect(isPausableEmailKind(v)).toBe(false);
    }
  });
});

describe("el error de correo pausado", () => {
  it("isEmailPaused reconoce sólo el código propio", () => {
    expect(isEmailPaused(emailPausedError("fee_reminder"))).toBe(true);
    expect(isEmailPaused(Object.assign(new Error("x"), { code: "EMAIL_ALLOWLIST" }))).toBe(false);
    expect(isEmailPaused(null)).toBe(false);
    expect(isEmailPaused(undefined)).toBe(false);
    expect(isEmailPaused("EMAIL_PAUSED")).toBe(false);
  });

  it("lleva el código y la clase, y su mensaje no trae ninguna dirección", () => {
    const e = emailPausedError("board_digest");
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe(EMAIL_PAUSED_CODE);
    expect(e.kind).toBe("board_digest");
    expect(e.message).toContain("board_digest");
    expect(e.message).not.toContain("@");
  });
});
