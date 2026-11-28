// El estado de la pausa de cada correo (spec 2026-11-28 §5.2).
//
// Una fila de `Configuration` por correo pausable, clave `correo_pausado:<kind>`
// y valor booleano JSON. Quien la escribe deja `updatedBy`, y `updatedAt` es
// "desde cuándo". Lo que dice cada valor —y qué pasa cuando no hay fila— lo
// decide `resolvePause`, una sola función para el mailer, la grilla y Salud.
//
// Por eso no hay siembra ni migración: una base nueva arranca igual que
// producción, y reanudar ESCRIBE `false` en vez de borrar la fila.
//
// El cliente de Prisma se INYECTA (precedente: `applications/query.ts`) y no se
// importa `@/lib/config`, que arrastra `unstable_cache` de Next: la guarda del
// mailer no puede depender del runtime de las páginas. El singleton de abajo es
// lo único que toca `@/lib/prisma`.
import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  PAUSABLE_EMAIL_KINDS,
  emailPauseKey,
  resolvePause,
  type PausableEmailKind,
} from "@/lib/email/kinds";

export type EmailPauseState = {
  kind: PausableEmailKind;
  /** El estado EFECTIVO: lo que el mailer va a hacer con un correo de esta clase. */
  paused: boolean;
  /** `true` si hay una fila con un valor booleano; `false` si el estado es el de fábrica. */
  explicit: boolean;
  /** Desde cuándo está así. `null` si no es explícito. */
  updatedAt: Date | null;
  /** Quién lo dejó así. `null` si no es explícito o la fila no tiene autor. */
  updatedBy: number | null;
};

export function makeEmailPauses(db: Pick<PrismaClient, "configuration">) {
  return {
    /** Una lectura por la clave de esa clase, SIN caché: es una guarda, y un
     *  `true` viejo seguiría mudo un correo después de reanudarlo. Si la base
     *  falla, PROPAGA: quien decide qué hacer es el mailer, no esta función. */
    async isPaused(kind: PausableEmailKind): Promise<boolean> {
      const row = await db.configuration.findUnique({ where: { key: emailPauseKey(kind) } });
      return resolvePause(kind, row?.value);
    },

    /** Las cuatro clases, SIEMPRE y en el orden del catálogo, con una sola
     *  lectura. Una fila de otra clave no aparece: se pregunta por las cuatro
     *  claves, no por el prefijo. */
    async list(): Promise<EmailPauseState[]> {
      const rows = await db.configuration.findMany({
        where: { key: { in: PAUSABLE_EMAIL_KINDS.map(emailPauseKey) } },
      });
      const byKey = new Map(rows.map((r) => [r.key, r]));
      return PAUSABLE_EMAIL_KINDS.map((kind) => {
        const row = byKey.get(emailPauseKey(kind));
        // Una fila con un valor que no es booleano vale como si no estuviera:
        // no se la presenta como una decisión de nadie ni con una fecha.
        const explicit = typeof row?.value === "boolean";
        return {
          kind,
          paused: resolvePause(kind, row?.value),
          explicit,
          updatedAt: explicit ? row!.updatedAt : null,
          updatedBy: explicit ? row!.updatedBy : null,
        };
      });
    },
  };
}

export const emailPauses = makeEmailPauses(prisma);
