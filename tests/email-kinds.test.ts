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

// La clave de la pausa sale de la PLANTILLA (spec §4): quien mande uno de estos
// correos desde cualquier lugar queda cubierto sin declarar nada. Por eso mismo
// `pauseKind` es opcional en `Rendered`, y una plantilla siempre activa podría
// ganarlo sin que el compilador diga nada: una convocatoria del Art. 9° bis
// pausable es un plazo que deja de correr. Estas dos tablas llaman a TODAS las
// plantillas del catálogo con argumentos mínimos, y cada tabla está atada a su
// lista del catálogo: una plantilla nueva obliga a sumarla acá.
describe("qué plantilla marca pauseKind", () => {
  const AT = new Date("2026-11-27T15:00:00.000Z");
  const LINK = "https://x/t";

  const PAUSABLE_CALLS: Record<string, () => { pauseKind?: unknown }> = {
    feeReminderEmail: () =>
      templates.feeReminderEmail({ name: "Ana", period: "2026-11", amount: 6000, arrears: 0, debt: 0 }),
    paymentReminderEmail: () => templates.paymentReminderEmail({ url: LINK }),
    boardDigestEmail: () =>
      templates.boardDigestEmail({
        label: "27/11/2026", payments: [], paymentsCount: 0, paymentsTotal: 0, applications: 1,
        inboxNew: 0, notificationsFailed: 0, cronFailures: [], webhookErrors: 0,
        reportsReceived: 0, reportsClaims: 0, reportsInitiatives: 0, reportsPending: 0,
      }),
    reportBoardAlertEmail: () =>
      templates.reportBoardAlertEmail({
        number: 1, kind: "claim", categoryLabel: "Alumbrado", subtypeLabel: null, street: null,
        description: "x", panelUrl: LINK,
        reporter: { name: null, dni: null, phone: null, email: null, anonymous: false },
      }),
  };

  // Dos devuelven `{ message, summary }` en vez del mensaje suelto
  // (`memberRequestDecided`, `loginEmailVerification`): ahí se mira el sobre y
  // el mensaje.
  const ALWAYS_ON_CALLS: Record<string, () => object> = {
    // Comprobantes y avisos a vecinos y socios.
    receiptEmail: () => templates.receiptEmail({ name: "Ana", number: "2026-00001", concept: "Cuota social", amount: 6000 }),
    paymentRejectedEmail: () => templates.paymentRejectedEmail({ name: "Ana", amount: 6000, reason: "x" }),
    // El link de pago se registra en la base como `fee_reminder`, igual que el
    // recordatorio: pausar el recordatorio no puede frenar el botón que aprieta
    // un operador (spec §3).
    paymentLinkEmail: () => templates.paymentLinkEmail({ name: "Ana", count: 1, amount: 6000, url: LINK, expiresAt: AT }),
    applicationReceivedEmail: () => templates.applicationReceivedEmail({ name: "Ana" }),
    applicationAcceptedEmail: () => templates.applicationAcceptedEmail({ name: "Ana" }),
    applicationRejectedEmail: () => templates.applicationRejectedEmail({ entryFeeRetained: false }),
    memberRequestDecided: () => templates.memberRequestDecided({ type: "withdrawal", accepted: true }),
    reportReceivedEmail: () =>
      templates.reportReceivedEmail({ number: 1, kind: "claim", categoryLabel: "Alumbrado", contactEmail: null }),
    reportFiledEmail: () =>
      templates.reportFiledEmail({ number: 1, kind: "claim", agencyLabel: null, filedAt: AT, reference: null }),
    // Ingreso y seguridad.
    verificationEmail: () => templates.verificationEmail({ url: LINK }),
    invitationEmail: () => templates.invitationEmail({ name: "Ana", url: LINK }),
    passwordResetEmail: () => templates.passwordResetEmail({ url: LINK }),
    loginEmailVerification: () => templates.loginEmailVerification({ baseUrl: "https://x", token: "t" }),
    loginEmailMovedNotice: () => templates.loginEmailMovedNotice(),
    applicationResumeEmail: () => templates.applicationResumeEmail({ url: LINK }),
    adminInvitationEmail: () => templates.adminInvitationEmail({ url: LINK }),
    // Re-empadronamiento y bajas.
    reregistrationCallEmail: () => templates.reregistrationCallEmail({ url: LINK, firstEndsAt: AT }),
    reregistrationSecondEmail: () => templates.reregistrationSecondEmail({ url: LINK, secondEndsAt: AT }),
    presentationReceivedEmail: () => templates.presentationReceivedEmail({ url: LINK, submittedAt: AT }),
    presentationObservedEmail: () => templates.presentationObservedEmail({ url: LINK }),
    presentationRejectedEmail: () => templates.presentationRejectedEmail({}),
    withdrawalDeclaredEmail: () =>
      templates.withdrawalDeclaredEmail({ appealUntil: AT, notified: { first: true, second: true } }),
  };

  it("las dos tablas cubren el catálogo entero, cada una su lista", () => {
    expect(Object.keys(PAUSABLE_CALLS).sort()).toEqual(PAUSABLE_EMAILS.map((e) => e.template).sort());
    expect(Object.keys(ALWAYS_ON_CALLS).sort()).toEqual(
      ALWAYS_ON_EMAIL_GROUPS.flatMap((g) => g.emails.map((e) => e.template)).sort(),
    );
  });

  it("cada una de las cuatro pausables trae exactamente su propia clave", () => {
    for (const e of PAUSABLE_EMAILS) {
      expect(PAUSABLE_CALLS[e.template]().pauseKind, e.template).toBe(e.kind);
    }
  });

  it("ninguna de las 22 siempre activas trae pauseKind", () => {
    for (const [name, call] of Object.entries(ALWAYS_ON_CALLS)) {
      const r = call();
      // `toHaveProperty` también ve un `pauseKind: undefined` escrito a mano.
      expect(r, name).not.toHaveProperty("pauseKind");
      if ("message" in r) expect(r.message, `${name}.message`).not.toHaveProperty("pauseKind");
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
