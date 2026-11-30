// Paso previo del mostrador: "¿Qué vas a cobrar?" (spec
// 2026-11-30-efectivo-que-vas-a-cobrar, §6.5). Server component: sólo enlaces.
// Elegir una tarjeta NAVEGA (`?es=…`); hasta confirmar en el formulario del camino
// elegido no se registra nada. Las tarjetas y la línea son las piezas compartidas
// de `path-choice.tsx` (las mismas de la bandeja, "¿De qué es este cobro?"); acá
// quedan los textos, los íconos y los enlaces del mostrador.
//
// Dos salidas y no tres: la bandeja tiene "Descartar" porque un cobro de Mercado
// Pago puede ser una prueba o un error; la plata que alguien trae a la sede no.
import { Building2, User, type LucideIcon } from "lucide-react";

import { PathChoiceCard, PathChosenLine } from "@/components/admin/path-choice";
import { CASH_PATH_LABELS, cashHref, type CashPath } from "@/lib/admin/cash-desk";

// Building2 es el ícono del ingreso no societario también en la bandeja: el
// mismo camino se ve igual en las dos pantallas.
const PATH_ICONS: Record<CashPath, LucideIcon> = {
  socio: User,
  ingreso: Building2,
};

export function CashChooser() {
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">¿Qué vas a cobrar?</h2>
        <p className="text-sm text-muted-foreground">
          Elegí una opción para seguir. Hasta que confirmes, no se registra nada.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <PathChoiceCard
          href={cashHref({ es: "socio" })}
          icon={PATH_ICONS.socio}
          title={CASH_PATH_LABELS.socio}
          description="Cuotas sociales, un aporte voluntario o extraordinario."
          foot="Emite recibo"
        />
        <PathChoiceCard
          href={cashHref({ es: "ingreso" })}
          icon={PATH_ICONS.ingreso}
          title={CASH_PATH_LABELS.ingreso}
          description="Alquiler del salón, un evento, una rifa, una donación: plata de la asociación que no es de ningún socio."
          foot="Va a Otros ingresos, sin recibo"
        />
      </div>
    </div>
  );
}

/** La salida ya elegida, en una línea; "Cambiar" vuelve a la pregunta. */
export function CashChosenLine({ path }: { path: CashPath }) {
  return (
    <PathChosenLine
      lead="Estás cobrando:"
      icon={PATH_ICONS[path]}
      label={CASH_PATH_LABELS[path]}
      changeHref={cashHref()}
    />
  );
}
