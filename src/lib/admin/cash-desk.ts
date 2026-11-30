// Vista de la pestaña Efectivo de Tesorería (spec
// 2026-11-30-efectivo-que-vas-a-cobrar): "¿qué vas a cobrar?".
//
// Módulo PURO: decide qué vista toca a partir de lo que trae la URL y arma los
// enlaces de cada salida. No importa `@/lib/prisma` (tira al evaluarse sin
// `DATABASE_URL`), así la tabla entera de casos se prueba sin base ni fixtures.
// El `?socio=` que llega ya parseado (entero positivo o `null`) lo resuelve la
// página: acá sólo se decide qué mostrar, no si ese socio existe.

/** Las dos salidas que el operador elige en la pregunta. */
export type CashPath = "socio" | "ingreso";

/** Lo que la pantalla puede mostrar: la pregunta, la ficha de un socio, o una salida. */
export type CashDeskView = "ask" | "member" | CashPath;

export const CASH_BASE = "/admin/tesoreria/efectivo";

export const CASH_PATH_LABELS: Record<CashPath, string> = {
  socio: "De un socio",
  ingreso: "Ingreso no societario",
};

const PATHS: readonly CashPath[] = ["socio", "ingreso"];

/** Valida el `?es=` de la URL. Estricto: sin normalizar mayúsculas ni espacios. */
export function parseCashPath(raw: string | undefined): CashPath | null {
  return PATHS.find((p) => p === raw) ?? null;
}

/**
 * Qué vista corresponde. El orden es la regla: un socio en la URL manda sobre
 * todo (es lo que traen la ficha, la cuenta corriente, Exenciones y el link de
 * pago, y ninguno pasa por la pregunta); después un `es` válido; después una
 * búsqueda compartida sin `es`. Todo lo demás —un `es` inválido cuenta como
 * ausente— es la pregunta.
 */
export function cashDeskView(input: {
  es: string | undefined;
  socio: number | null;
  q: string;
}): CashDeskView {
  if (input.socio !== null) return "member";
  const path = parseCashPath(input.es);
  if (path) return path;
  if (input.q.trim() !== "") return "socio";
  return "ask";
}

/** Enlace a la pantalla de Efectivo, con la salida y la búsqueda ya elegidas.
 *  Sin opciones es la base pelada, que es la pregunta. */
export function cashHref(opts: { es?: CashPath; q?: string } = {}): string {
  const params = new URLSearchParams();
  if (opts.es) params.set("es", opts.es);
  if (opts.q) params.set("q", opts.q);
  const qs = params.toString();
  return qs ? `${CASH_BASE}?${qs}` : CASH_BASE;
}
