// Pantalla de decisión de un cobro sin conciliar: "¿De qué es este cobro?"
// (spec 2026-11-29-bandeja-de-que-es, §6.3 y §6.4). Server component: sólo enlaces.
// Elegir una tarjeta NAVEGA (`?es=…`); hasta confirmar en el formulario del camino
// elegido no se registra nada.
import { Ban, Building2, Users } from "lucide-react";
import Link from "next/link";

import { FormMessage } from "@/components/admin/form-message";
import { INLINE_LINK } from "@/lib/admin/link-styles";
import {
  RESOLVE_PATH_LABELS,
  VOIDED_INCOME_NOTICE,
  resolveHref,
  type ResolvePath,
} from "@/lib/admin/unmatched-resolve";
import { MAX_SPLIT_PARTS } from "@/lib/treasury/split-group";
import { cn } from "@/lib/utils";

const FOCUS = "outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

const CARD =
  "flex min-h-11 flex-col gap-2.5 rounded-xl border bg-card p-4 text-foreground no-underline transition-colors";
const CARD_LINK = cn(CARD, "hover:border-primary hover:bg-primary/5", FOCUS);
// Tarjeta no elegible: se atenúa por la SUPERFICIE y el control (borde punteado,
// fondo apagado, ícono a medias), nunca por `opacity` sobre el texto, que el
// aviso es lo único que lee el operador y tiene que conservar el contraste.
const CARD_DISABLED = cn(CARD, "border-dashed bg-muted/40");

const ICON_BOX = "grid size-10 place-items-center rounded-[10px] bg-primary/10 text-primary";

const PATH_ICONS: Record<ResolvePath, typeof Users> = {
  socios: Users,
  ingreso: Building2,
  descartar: Ban,
};

function CardFoot({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-auto flex items-baseline justify-between gap-2 border-t pt-2.5 text-[13px]">
      <b className="font-medium">{children}</b>
      <span className="font-medium whitespace-nowrap text-primary">Elegir</span>
    </p>
  );
}

export function ResolveChooser({
  rowId,
  payerMatches,
  unlinkedSubscription,
  voidedIncomeId,
}: {
  rowId: number;
  payerMatches: number;
  unlinkedSubscription: boolean;
  voidedIncomeId: number | null;
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">¿De qué es este cobro?</h2>
        <p className="text-sm text-muted-foreground">
          Elegí una opción para seguir. Hasta que confirmes, no se registra nada.
        </p>
      </div>

      {unlinkedSubscription && (
        <FormMessage kind="neutral" box as="div">
          Viene de una suscripción de débito que no está vinculada a ningún socio. Lo habitual es{" "}
          <Link className={INLINE_LINK} href="/admin/tesoreria/suscripciones">
            vincularla en Suscripciones
          </Link>
          : esta fila se aplica sola.
        </FormMessage>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href={resolveHref(rowId, { es: "socios" })} className={CARD_LINK}>
          <span className={ICON_BOX} aria-hidden="true">
            <Users className="size-[22px]" />
          </span>
          <h3 className="text-[17px] font-semibold">{RESOLVE_PATH_LABELS.socios}</h3>
          <p className="text-sm text-muted-foreground">
            Cuotas sociales, un aporte voluntario o extraordinario. Se puede repartir entre hasta{" "}
            {MAX_SPLIT_PARTS} socios.
          </p>
          {payerMatches > 0 && (
            <p className="rounded-lg bg-muted px-2.5 py-1.5 text-[13px]">
              {payerMatches === 1
                ? "1 socio tiene cargado el email del pagador."
                : `${payerMatches} socios tienen cargado el email del pagador.`}
            </p>
          )}
          <CardFoot>Emite un recibo por socio</CardFoot>
        </Link>

        {voidedIncomeId === null ? (
          <Link href={resolveHref(rowId, { es: "ingreso" })} className={CARD_LINK}>
            <span className={ICON_BOX} aria-hidden="true">
              <Building2 className="size-[22px]" />
            </span>
            <h3 className="text-[17px] font-semibold">{RESOLVE_PATH_LABELS.ingreso}</h3>
            <p className="text-sm text-muted-foreground">
              Alquiler del salón, un evento, una rifa, una donación: plata de la asociación que no es de
              ningún socio.
            </p>
            <CardFoot>Va a Otros ingresos, sin recibo</CardFoot>
          </Link>
        ) : (
          <div className={CARD_DISABLED}>
            <span className={cn(ICON_BOX, "bg-muted text-primary/50")} aria-hidden="true">
              <Building2 className="size-[22px]" />
            </span>
            <h3 className="text-[17px] font-semibold">{RESOLVE_PATH_LABELS.ingreso}</h3>
            <p className="text-sm text-muted-foreground">{VOIDED_INCOME_NOTICE}</p>
            <p className="mt-auto border-t pt-2.5 text-[13px]">
              <Link
                className={cn(INLINE_LINK, "inline-flex min-h-11 items-center")}
                href={`/admin/tesoreria/otros-ingresos?ingreso=${voidedIncomeId}`}
              >
                Ver ese ingreso
              </Link>
            </p>
          </div>
        )}
      </div>

      <p className="flex min-h-11 flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
        ¿No es plata de la vecinal, como un cobro de prueba o un error de Mercado Pago?
        <Link
          className={cn(INLINE_LINK, "inline-flex min-h-11 items-center")}
          href={resolveHref(rowId, { es: "descartar" })}
        >
          Descartar este cobro
        </Link>
      </p>
    </div>
  );
}

/** La salida ya elegida, en una línea, con la vuelta a la pregunta. */
export function ResolveChosenLine({ rowId, path }: { rowId: number; path: ResolvePath }) {
  const Icon = PATH_ICONS[path];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-muted py-2 pr-2 pl-3.5 text-sm">
      {/* h2: la columna de decisión no tiene otro, y los h3 de los paneles
          colgarían del h2 de la evidencia. El "Cambiar" queda afuera. */}
      <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-normal">
        <span className="text-muted-foreground">Este cobro es:</span>
        <strong className="inline-flex items-center gap-1.5 font-semibold">
          <Icon className="size-[18px] text-primary" aria-hidden="true" />
          {RESOLVE_PATH_LABELS[path]}
        </strong>
      </h2>
      <Link
        className={cn(INLINE_LINK, "ml-auto inline-flex min-h-11 items-center px-2.5")}
        href={resolveHref(rowId)}
      >
        Cambiar
      </Link>
    </div>
  );
}
