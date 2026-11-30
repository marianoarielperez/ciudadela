// Tarjetas de "elegí un camino" y la línea del camino ya elegido (spec
// 2026-11-30-efectivo-que-vas-a-cobrar, §6.2). Nacieron en la bandeja ("¿De qué es
// este cobro?") y las comparte el mostrador de Efectivo ("¿Qué vas a cobrar?"):
// que las dos pantallas pregunten con las MISMAS tarjetas es la idea, así que acá
// vive el marcado y cada pantalla pone sólo sus textos, sus íconos y sus enlaces.
// Server components: elegir una tarjeta NAVEGA; no hay estado de cliente.
//
// Ojo: el marcado de la bandeja quedó byte-idéntico al mudarse acá (comparado en
// la tarea, no supuesto). Cambiar una clase cambia las dos pantallas.
import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { INLINE_LINK } from "@/lib/admin/link-styles";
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

function CardFoot({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-auto flex items-baseline justify-between gap-2 border-t pt-2.5 text-[13px]">
      <b className="font-medium">{children}</b>
      <span className="font-medium whitespace-nowrap text-primary">Elegir</span>
    </p>
  );
}

/**
 * La tarjeta elegible: el bloque entero es el enlace (`min-h-11`, borde `--primary`
 * al pasar, anillo de foco). Sin `aria-label`: el nombre accesible sale del
 * contenido, que es lo que el operador lee. `foot` es la consecuencia de elegirla
 * ("Emite recibo"); `children`, lo extra que va entre la descripción y el pie (la
 * pista del email del pagador en la bandeja).
 */
export function PathChoiceCard({
  href,
  icon: Icon,
  title,
  description,
  foot,
  children,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  description: React.ReactNode;
  foot: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Link href={href} className={CARD_LINK}>
      <span className={ICON_BOX} aria-hidden="true">
        <Icon className="size-[22px]" />
      </span>
      <h3 className="text-[17px] font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground">{description}</p>
      {children}
      <CardFoot>{foot}</CardFoot>
    </Link>
  );
}

/**
 * La tarjeta que hoy no se puede elegir: misma forma, sin enlace ni "Elegir".
 * `description` dice por qué; `foot` es el pie tal cual (en la bandeja, el enlace
 * al ingreso que la bloquea), sin el "Elegir" de la tarjeta elegible.
 */
export function PathChoiceCardDisabled({
  icon: Icon,
  title,
  description,
  foot,
}: {
  icon: LucideIcon;
  title: string;
  description: React.ReactNode;
  foot: React.ReactNode;
}) {
  return (
    <div className={CARD_DISABLED}>
      <span className={cn(ICON_BOX, "bg-muted text-primary/50")} aria-hidden="true">
        <Icon className="size-[22px]" />
      </span>
      <h3 className="text-[17px] font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground">{description}</p>
      <p className="mt-auto border-t pt-2.5 text-[13px]">{foot}</p>
    </div>
  );
}

/**
 * El camino ya elegido, en una línea, con la vuelta a la pregunta. `lead` es el
 * rótulo de entrada ("Este cobro es:", "Estás cobrando:").
 */
export function PathChosenLine({
  lead,
  icon: Icon,
  label,
  changeHref,
}: {
  lead: string;
  icon: LucideIcon;
  label: string;
  changeHref: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-muted py-2 pr-2 pl-3.5 text-sm">
      {/* h2: titula lo que sigue debajo (en la bandeja, la columna de decisión no
          tiene otro y los h3 de los paneles colgarían del h2 de la evidencia). El
          "Cambiar" queda afuera: no es parte del nombre de la sección. */}
      <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-normal">
        <span className="text-muted-foreground">{lead}</span>
        <strong className="inline-flex items-center gap-1.5 font-semibold">
          <Icon className="size-[18px] text-primary" aria-hidden="true" />
          {label}
        </strong>
      </h2>
      <Link
        className={cn(INLINE_LINK, "ml-auto inline-flex min-h-11 items-center px-2.5")}
        href={changeHref}
      >
        Cambiar
      </Link>
    </div>
  );
}
