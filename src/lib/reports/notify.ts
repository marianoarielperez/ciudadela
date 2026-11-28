// Correos de un reporte (spec §9). Best-effort, DESPUÉS del commit: un SMTP
// caído no puede convertir "tu reporte entró" en "no pudimos recibirlo". Se
// loguea el CÓDIGO del fallo, nunca la dirección (Ley 25.326). Un bloqueo por
// EMAIL_ALLOWLIST no es un fallo y se cuenta como no enviado sin ruido; la
// alerta a la Comisión pausada desde Configuración → Avisos, tampoco.
import type { PrismaClient } from "@/generated/prisma/client";
import { CONFIG_KEYS, configReader } from "@/lib/config";
import { mailer } from "@/lib/email";
import { isEmailPaused } from "@/lib/email/kinds";
import { reportBoardAlertEmail, reportFiledEmail, reportReceivedEmail } from "@/lib/email/templates";
import { ALLOWLIST_BLOCK_CODE } from "@/lib/email/transport";
import { prisma } from "@/lib/prisma";
import { AGENCY_LABELS, categoryLabel, subtypeLabel } from "./catalog";

function codeOf(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" && code !== "" ? code.slice(0, 200) : "unknown";
}

/** El N° que va al correo es el PÚBLICO, nunca el id: es el que el vecino cita
 *  cuando pregunta y el que el operador busca en la cola. El respaldo por `id`
 *  no debería usarse jamás —los tres correos corren DESPUÉS del envío, y el
 *  envío escribe el número en su misma transacción— pero un correo sin ningún
 *  número es peor que uno con la llave interna. */
function publicNumber(r: { id: number; number: number | null }): number {
  return r.number ?? r.id;
}

export function makeReportNotifier(deps: {
  db: Pick<PrismaClient, "report">;
  mailer: Pick<typeof mailer, "sendToReport">;
  baseUrl: () => string;
  contactEmail: () => Promise<string | null>;
}) {
  async function load(reportId: number) {
    return deps.db.report.findUnique({ where: { id: reportId } });
  }

  function streetOf(r: { streetName: string | null; addressDetail: string | null }): string | null {
    const parts = [r.streetName, r.addressDetail].filter((p): p is string => Boolean(p && p.trim()));
    return parts.length ? parts.join(" ") : null;
  }

  return {
    async sendReceived(reportId: number): Promise<void> {
      try {
        const r = await load(reportId);
        if (!r?.reporterEmail) return;
        await deps.mailer.sendToReport({
          reportId, to: r.reporterEmail, type: "report_received",
          message: reportReceivedEmail({
            number: publicNumber(r), kind: r.kind, categoryLabel: categoryLabel(r.kind, r.category),
            contactEmail: await deps.contactEmail(),
          }),
          summary: "acuse de reporte recibido",
        });
      } catch (e) {
        if (codeOf(e) !== ALLOWLIST_BLOCK_CODE) console.error("[reports] falló el acuse del reporte", reportId, "code:", codeOf(e));
      }
    },

    async sendFiled(reportId: number): Promise<void> {
      try {
        const r = await load(reportId);
        if (!r?.reporterEmail || !r.filedAt) return;
        const agencyLabel =
          r.filedAgency === "other" ? r.filedAgencyOther : r.filedAgency ? AGENCY_LABELS[r.filedAgency] : null;
        await deps.mailer.sendToReport({
          reportId, to: r.reporterEmail, type: "report_filed",
          message: reportFiledEmail({ number: publicNumber(r), kind: r.kind, agencyLabel, filedAt: r.filedAt, reference: r.filedReference }),
          summary: r.kind === "claim" ? "aviso de reporte presentado" : "aviso de iniciativa tratada",
        });
      } catch (e) {
        if (codeOf(e) !== ALLOWLIST_BLOCK_CODE) console.error("[reports] falló el aviso de presentado", reportId, "code:", codeOf(e));
      }
    },

    /** Una fila por destinatario, como el digest. Devuelve conteos para el log
     *  de la action; nunca direcciones. Best-effort de punta a punta: también la
     *  lectura y el armado del mensaje van dentro del `try`, porque esto corre
     *  DESPUÉS del commit y una base que se cae acá no puede tirarle el alta del
     *  reporte al vecino. */
    async sendBoardAlert(reportId: number, recipients: string[]): Promise<{ sent: number; failed: number }> {
      const out = { sent: 0, failed: 0 };
      let message: ReturnType<typeof reportBoardAlertEmail>;
      try {
        const r = await load(reportId);
        if (!r) return out;
        message = reportBoardAlertEmail({
          number: publicNumber(r), kind: r.kind,
          categoryLabel: categoryLabel(r.kind, r.category),
          subtypeLabel: r.kind === "claim" ? subtypeLabel(r.category, r.subtype) || null : null,
          street: streetOf(r),
          description: r.description ?? "",
          reporter: {
            name: r.reporterName, dni: r.reporterDni, phone: r.reporterPhone, email: r.reporterEmail, anonymous: r.anonymous,
          },
          panelUrl: `${deps.baseUrl()}/admin/solicitudes/reportes/${r.id}`,
        });
      } catch (e) {
        console.error("[reports] no se pudo armar la alerta a la Comisión", reportId, "code:", codeOf(e));
        return out;
      }
      for (const to of recipients) {
        try {
          await deps.mailer.sendToReport({ reportId, to, type: "report_board_alert", message, summary: "alerta de reporte nuevo a la Comisión" });
          out.sent++;
        } catch (e) {
          if (codeOf(e) === ALLOWLIST_BLOCK_CODE) continue;
          // Tampoco es un fallo la alerta pausada (spec 2026-11-28 §5.4): la
          // decide el superadmin en Configuración → Avisos, y un reporte nuevo
          // no puede dejar una línea roja en el log por cada destinatario. Sin
          // contador propio: el spec no la cuenta en ningún lado (no hay corrida
          // que la muestre) y el retorno sigue siendo `{ sent, failed }`.
          if (isEmailPaused(e)) continue;
          out.failed++;
          console.error("[reports] falló la alerta a la Comisión", reportId, "code:", codeOf(e));
        }
      }
      return out;
    },
  };
}

export const reportNotifier = makeReportNotifier({
  db: prisma,
  mailer,
  baseUrl: () => process.env.AUTH_URL ?? "http://localhost:3000",
  contactEmail: () => configReader.getString(CONFIG_KEYS.contactEmail),
});
