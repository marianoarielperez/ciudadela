// La vista de la grilla de Configuración → Avisos (spec 2026-11-28 §5.5): de los
// cuatro estados de pausa y los nombres de quienes los dejaron, arma el texto que
// se dibuja en cada fila.
//
// MÓDULO PURO: no importa Prisma ni Next, y el reloj entra como parámetro. De
// `@/lib/email/pauses` sólo se toma el TIPO (se borra al compilar), así que un
// test de este módulo no necesita `DATABASE_URL`.
import { PAUSABLE_EMAILS, type PausableEmailKind } from "@/lib/email/kinds";
import type { EmailPauseState } from "@/lib/email/pauses";
import { formatDateAR } from "@/lib/format";
import { civilDayOf, addMonths, currentPeriod, periodMonth, periodYear, type Period } from "@/lib/treasury/periods";

// La zona de negocio no tiene horario de verano (UTC-3 todo el año): las 10:00
// de acá son las 13:00 UTC. Mismo supuesto que `periods.ts`.
const AR_UTC_OFFSET_HOURS = 3;

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

// La hora del envío sale del catálogo y no se repite acá: es la misma "HH:MM" que
// dice la columna "Cuándo" de la grilla y que `tests/email-kinds.test.ts` ata a
// la línea del crontab. Si el catálogo dejara de tenerla, esto tiene que fallar
// ruidoso en vez de prometer una hora inventada.
function feeReminderTime(): { hour: number; minute: number; text: string } {
  const text = PAUSABLE_EMAILS.find((e) => e.kind === "fee_reminder")?.cronTime;
  const match = text ? /^(\d{2}):(\d{2})$/.exec(text) : null;
  if (!text || !match) throw new Error("fee_reminder has no cronTime in the e-mail catalog");
  return { hour: Number(match[1]), minute: Number(match[2]), text };
}

// El último día civil del mes de `period`, a la hora del cron (en UTC).
function lastDaySendAt(period: Period): Date {
  const { hour, minute } = feeReminderTime();
  // Día 0 del mes siguiente = último día de éste (con `periodMonth` 1-based, el
  // `month` de `Date.UTC` ya apunta al mes siguiente). Febrero (28 o 29) sale solo.
  const lastDay = new Date(Date.UTC(periodYear(period), periodMonth(period), 0)).getUTCDate();
  return new Date(
    Date.UTC(periodYear(period), periodMonth(period) - 1, lastDay, hour + AR_UTC_OFFSET_HOURS, minute),
  );
}

/** Cuándo sale el próximo recordatorio de vencimiento: el último día civil
 *  ARGENTINO del mes a la hora del cron (las 10:00 de acá), y si esa hora ya
 *  pasó, el del mes siguiente.
 *
 *  El mes se mira en hora argentina (`currentPeriod`), no en UTC: a las 23:30 del
 *  30/11 de acá el reloj UTC ya está en diciembre, y el envío del 30 ya pasó. */
export function nextFeeReminderAt(now: Date): Date {
  const period = currentPeriod(now);
  const thisMonth = lastDaySendAt(period);
  return thisMonth.getTime() >= now.getTime() ? thisMonth : lastDaySendAt(addMonths(period, 1));
}

export type EmailPauseRow = {
  kind: PausableEmailKind;
  label: string;
  when: string;
  to: string;
  paused: boolean;
  /** `null` si está activo. */
  pausedNote: string | null;
  /** Sólo el recordatorio de vencimiento tiene calendario. */
  nextNote: string | null;
};

function pausedNoteOf(state: EmailPauseState, userNames: Map<number, string>): string | null {
  if (!state.paused) return null;
  if (!state.explicit) return "Pausado de fábrica";
  const day = state.updatedAt ? ` el ${formatDateAR(state.updatedAt)}` : "";
  // Una pausa explícita sin autor registrado no se atribuye a nadie.
  if (state.updatedBy === null) return `Pausado${day}`;
  const who = userNames.get(state.updatedBy) ?? "una cuenta que ya no existe";
  return `Pausado${day} por ${who}`;
}

function nextNoteOf(state: EmailPauseState, now: Date): string | null {
  if (state.kind !== "fee_reminder") return null;
  const at = nextFeeReminderAt(now);
  // `civilDayOf` es el día civil ARGENTINO, al mediodía UTC: su `getUTCDay` es el
  // día de la semana de acá aunque el server esté en UTC.
  const weekday = WEEKDAYS[civilDayOf(at).getUTCDay()];
  const note = `Próximo envío: ${weekday} ${formatDateAR(at)} a las ${feeReminderTime().text}`;
  return state.paused ? `${note} · no va a salir` : note;
}

/** Una fila por estado, en el orden en que llegan (`emailPauses.list()` los da en
 *  el del catálogo). `userNames` traduce `updatedBy` a un nombre: quien no figura
 *  es una cuenta que ya no existe. */
export function buildEmailPauseRows(
  states: EmailPauseState[],
  userNames: Map<number, string>,
  now: Date,
): EmailPauseRow[] {
  return states.flatMap((state) => {
    const entry = PAUSABLE_EMAILS.find((e) => e.kind === state.kind);
    if (!entry) return [];
    return [{
      kind: state.kind,
      label: entry.label,
      when: entry.when,
      to: entry.to,
      paused: state.paused,
      pausedNote: pausedNoteOf(state, userNames),
      nextNote: nextNoteOf(state, now),
    }];
  });
}
