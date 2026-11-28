// Catálogo de los correos del sistema: cuáles existen, cómo se llaman, cuáles se
// pueden pausar y cómo nacen (spec 2026-11-28 §5.1).
//
// MÓDULO PURO: no importa Prisma, ni Next, ni nada de `@/lib/*` que tenga
// efectos al evaluarse. Lo leen el mailer, la grilla de Configuración, la action
// que guarda y Salud, y un test de dominio sin `DATABASE_URL` tiene que poder
// importarlo (mismo precedente que `config-keys.ts`).
//
// Hay cuatro correos pausables y veintidós que NO: los segundos están acá sólo
// para que la grilla los muestre, con el motivo de por qué no se pueden apagar.
// Cada entrada nombra su plantilla de `templates.ts`, y un test recorre las
// funciones exportadas de ese archivo y falla si alguna no figura: una plantilla
// nueva obliga a decidir en qué fila va.

/** Las cuatro clases de correo que se pueden pausar, en el orden de la grilla. */
export const PAUSABLE_EMAIL_KINDS = [
  "fee_reminder",
  "application_payment_reminder",
  "board_digest",
  "report_board_alert",
] as const;
export type PausableEmailKind = (typeof PAUSABLE_EMAIL_KINDS)[number];

export type PausableEmail = {
  kind: PausableEmailKind;
  /** El nombre que ve el superadmin en la grilla. */
  label: string;
  /** Nombre de la función exportada de `templates.ts` que arma el mensaje. */
  template: string;
  /** Cuándo sale. */
  when: string;
  /** A quién le llega. */
  to: string;
  /** Con qué estado nace cuando no hay fila en la base: true = pausado. */
  pausedByDefault: boolean;
  /** Qué ruta de `/api/cron/<job>` lo dispara; `null` si no lo dispara un cron. */
  cronJob: "reminder" | "applications" | "digest" | null;
  /** La hora "HH:MM" que `when` dice, o `null` si no hay cron. */
  cronTime: string | null;
};

// Las horas NO las fija el código: salen del crontab del servidor
// (`deploy/cron/sigev.crontab`, que explica `docs/11` Parte H). Se escriben acá
// para que la pantalla las diga; `tests/email-kinds.test.ts` ata `cronTime` a la
// línea del crontab del repo, así que cambiar una sin la otra rompe el test.
export const PAUSABLE_EMAILS: readonly PausableEmail[] = [
  {
    kind: "fee_reminder",
    label: "Recordatorio de vencimiento de cuota",
    template: "feeReminderEmail",
    when: "El último día del mes a las 10:00",
    to: "Socios con la cuota del mes impaga",
    pausedByDefault: true,
    cronJob: "reminder",
    cronTime: "10:00",
  },
  {
    kind: "application_payment_reminder",
    label: "Recordatorio de pago a solicitudes",
    template: "paymentReminderEmail",
    when: "Todos los días a las 08:05, una vez por solicitud",
    to: "Quien dejó el pago pendiente hace 3 días",
    pausedByDefault: true,
    cronJob: "applications",
    cronTime: "08:05",
  },
  {
    kind: "board_digest",
    label: "Resumen diario a la Comisión",
    template: "boardDigestEmail",
    when: "Todos los días a las 07:30, si hubo novedades",
    to: "Destinatarios del resumen diario",
    pausedByDefault: false,
    cronJob: "digest",
    cronTime: "07:30",
  },
  {
    kind: "report_board_alert",
    label: "Alerta de reporte nuevo a la Comisión",
    template: "reportBoardAlertEmail",
    when: "Al entrar un reporte",
    to: "Destinatarios del resumen diario",
    pausedByDefault: false,
    cronJob: null,
    cronTime: null,
  },
];

export type AlwaysOnGroup = {
  title: string;
  /** Por qué ninguno de estos se puede pausar. */
  reason: string;
  emails: ReadonlyArray<{ label: string; template: string }>;
};

export const ALWAYS_ON_EMAIL_GROUPS: readonly AlwaysOnGroup[] = [
  {
    title: "Comprobantes y avisos a vecinos y socios",
    reason: "La persona los espera o alguien los manda a propósito.",
    emails: [
      { label: "Recibo por mail", template: "receiptEmail" },
      { label: "Aviso de cobro rechazado", template: "paymentRejectedEmail" },
      { label: "Link de pago por mail", template: "paymentLinkEmail" },
      { label: "Acuse de solicitud recibida", template: "applicationReceivedEmail" },
      { label: "Acuse de pago de ingreso", template: "applicationAcceptedEmail" },
      { label: "Solicitud de alta rechazada", template: "applicationRejectedEmail" },
      { label: "Pedido del socio resuelto", template: "memberRequestDecided" },
      { label: "Acuse de reporte", template: "reportReceivedEmail" },
      { label: "Aviso de reporte presentado o tratado", template: "reportFiledEmail" },
    ],
  },
  {
    title: "Ingreso y seguridad",
    reason: "Llevan un enlace de acceso o son un aviso de seguridad: sin ellos la persona no puede entrar.",
    emails: [
      { label: "Verificación de email", template: "verificationEmail" },
      { label: "Invitación al portal", template: "invitationEmail" },
      { label: "Restablecer contraseña", template: "passwordResetEmail" },
      { label: "Verificación del nuevo mail de ingreso", template: "loginEmailVerification" },
      { label: "Aviso de cambio del mail de ingreso", template: "loginEmailMovedNotice" },
      { label: "Enlace para retomar la solicitud", template: "applicationResumeEmail" },
      { label: "Invitación de cuenta de administración", template: "adminInvitationEmail" },
    ],
  },
  {
    title: "Re-empadronamiento y bajas",
    reason: "Notificaciones del Art. 5° ter: de ellas corren plazos.",
    emails: [
      { label: "Convocatoria al re-empadronamiento", template: "reregistrationCallEmail" },
      { label: "Segunda instancia del re-empadronamiento", template: "reregistrationSecondEmail" },
      { label: "Constancia de re-empadronamiento", template: "presentationReceivedEmail" },
      { label: "Pedido de corrección del re-empadronamiento", template: "presentationObservedEmail" },
      { label: "Presentación rechazada", template: "presentationRejectedEmail" },
      { label: "Baja declarada", template: "withdrawalDeclaredEmail" },
    ],
  },
];

/** Prefijo de la clave de `Configuration` donde se guarda cada pausa. La clave
 *  entera (prefijo + clase) tiene que entrar en `configuration.key`, que es un
 *  `VarChar(64)`: lo verifica un test. */
export const EMAIL_PAUSE_KEY_PREFIX = "correo_pausado:";

export function emailPauseKey(kind: PausableEmailKind): string {
  return `${EMAIL_PAUSE_KEY_PREFIX}${kind}`;
}

/** Guarda de tipo para lo que llega de afuera (un campo de formulario, una fila
 *  de la base). Compara contra la lista, no contra las claves de un objeto: con
 *  un objeto, `"__proto__"` o `"constructor"` pasarían. */
export function isPausableEmailKind(v: unknown): v is PausableEmailKind {
  return typeof v === "string" && (PAUSABLE_EMAIL_KINDS as readonly string[]).includes(v);
}

/** LA función que decide si un correo está pausado, y la usan todos (mailer,
 *  grilla, Salud): `true` pausa, `false` activa, y una fila ausente o un valor
 *  que no es booleano cae al valor de fábrica del catálogo. Lo que no es de los
 *  cuatro pausables nunca está pausado, diga lo que diga la base. */
export function resolvePause(kind: PausableEmailKind, value: unknown): boolean {
  const entry = PAUSABLE_EMAILS.find((e) => e.kind === kind);
  if (!entry) return false;
  return typeof value === "boolean" ? value : entry.pausedByDefault;
}

export const EMAIL_PAUSED_CODE = "EMAIL_PAUSED";

/** El error que lanza el mailer cuando el correo está pausado. El mensaje no
 *  lleva la dirección del destinatario (Ley 25.326). */
export function emailPausedError(kind: PausableEmailKind): Error & { code: string; kind: PausableEmailKind } {
  return Object.assign(new Error(`E-mail kind "${kind}" is paused`), {
    code: EMAIL_PAUSED_CODE,
    kind,
  });
}

export function isEmailPaused(e: unknown): boolean {
  return (e as { code?: unknown } | null | undefined)?.code === EMAIL_PAUSED_CODE;
}
