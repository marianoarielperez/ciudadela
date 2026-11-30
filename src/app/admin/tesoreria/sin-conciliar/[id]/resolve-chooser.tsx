// Pantalla de decisión de un cobro sin conciliar: "¿De qué es este cobro?"
// (spec 2026-11-29-bandeja-de-que-es, §6.3 y §6.4). Server component: sólo enlaces.
// Elegir una tarjeta NAVEGA (`?es=…`); hasta confirmar en el formulario del camino
// elegido no se registra nada. Las tarjetas y la línea son las piezas compartidas de
// `path-choice.tsx` (las mismas del mostrador de Efectivo); acá quedan los textos,
// los íconos y los enlaces de la bandeja.
import { Ban, Building2, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { FormMessage } from "@/components/admin/form-message";
import { PathChoiceCard, PathChoiceCardDisabled, PathChosenLine } from "@/components/admin/path-choice";
import { INLINE_LINK } from "@/lib/admin/link-styles";
import {
  RESOLVE_PATH_LABELS,
  VOIDED_INCOME_NOTICE,
  resolveHref,
  type ResolvePath,
} from "@/lib/admin/unmatched-resolve";
import { MAX_SPLIT_PARTS } from "@/lib/treasury/split-group";
import { cn } from "@/lib/utils";

const PATH_ICONS: Record<ResolvePath, LucideIcon> = {
  socios: Users,
  ingreso: Building2,
  descartar: Ban,
};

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
        <PathChoiceCard
          href={resolveHref(rowId, { es: "socios" })}
          icon={Users}
          title={RESOLVE_PATH_LABELS.socios}
          description={
            <>
              Cuotas sociales, un aporte voluntario o extraordinario. Se puede repartir entre hasta{" "}
              {MAX_SPLIT_PARTS} socios.
            </>
          }
          foot="Emite un recibo por socio"
        >
          {payerMatches > 0 && (
            <p className="rounded-lg bg-muted px-2.5 py-1.5 text-[13px]">
              {payerMatches === 1
                ? "1 socio tiene cargado el email del pagador."
                : `${payerMatches} socios tienen cargado el email del pagador.`}
            </p>
          )}
        </PathChoiceCard>

        {voidedIncomeId === null ? (
          <PathChoiceCard
            href={resolveHref(rowId, { es: "ingreso" })}
            icon={Building2}
            title={RESOLVE_PATH_LABELS.ingreso}
            description="Alquiler del salón, un evento, una rifa, una donación: plata de la asociación que no es de ningún socio."
            foot="Va a Otros ingresos, sin recibo"
          />
        ) : (
          <PathChoiceCardDisabled
            icon={Building2}
            title={RESOLVE_PATH_LABELS.ingreso}
            description={VOIDED_INCOME_NOTICE}
            foot={
              <Link
                className={cn(INLINE_LINK, "inline-flex min-h-11 items-center")}
                href={`/admin/tesoreria/otros-ingresos?ingreso=${voidedIncomeId}`}
              >
                Ver ese ingreso
              </Link>
            }
          />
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
  return (
    <PathChosenLine
      lead="Este cobro es:"
      icon={PATH_ICONS[path]}
      label={RESOLVE_PATH_LABELS[path]}
      changeHref={resolveHref(rowId)}
    />
  );
}
