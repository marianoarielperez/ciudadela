// Vista de la pantalla de resolución de un cobro sin conciliar
// (spec 2026-11-29-bandeja-de-que-es): "¿para qué es esta plata?".
//
// Módulo PURO: decide qué vista toca a partir del estado de la fila y de lo que
// trae la URL, y arma los enlaces de vuelta. No importa `@/lib/prisma` (tira al
// evaluarse sin `DATABASE_URL`) sino sólo el TIPO del estado, así la tabla
// entera de casos se prueba sin base ni fixtures.
import type { UnmatchedStatus } from "@/generated/prisma/client";

/** Los tres caminos que el operador elige en la pantalla de decisión. */
export type ResolvePath = "socios" | "ingreso" | "descartar";

/** Lo que la pantalla puede mostrar: un camino, la decisión, o un estado final. */
export type ResolveView = "resolved" | "refunded" | "rest" | "ask" | ResolvePath;

export const RESOLVE_BASE = "/admin/tesoreria/sin-conciliar";

export const RESOLVE_PATH_LABELS: Record<ResolvePath, string> = {
  socios: "De uno o más socios",
  ingreso: "Ingreso no societario",
  descartar: "No es plata de la vecinal",
};

// Aviso de la tarjeta de ingreso cuando la fila ya fue un ingreso no societario
// que se anuló: el registro anulado sigue ocupando el cobro.
export const VOIDED_INCOME_NOTICE =
  "Este cobro ya se registró como ingreso no societario y ese registro se anuló: no se puede registrar de nuevo.";

const PATHS: readonly ResolvePath[] = ["socios", "ingreso", "descartar"];

/** Valida el `?es=` de la URL. Estricto: sin normalizar mayúsculas ni espacios. */
export function parseResolvePath(raw: string | undefined): ResolvePath | null {
  return PATHS.find((p) => p === raw) ?? null;
}

/**
 * Qué vista corresponde. El orden es la regla: un estado final manda sobre todo;
 * después el reembolso, después el resto de un reparto parcial; recién entonces
 * cuenta lo que el operador eligió (`es` explícito antes que socios o búsqueda).
 */
export function resolveView(input: {
  status: UnmatchedStatus;
  refunded: boolean;
  es: string | undefined;
  socios: number[];
  q: string;
}): ResolveView {
  if (input.status !== "open" && input.status !== "partial") return "resolved";
  if (input.refunded) return "refunded";
  if (input.status === "partial") return "rest";
  const path = parseResolvePath(input.es);
  if (path) return path;
  if (input.socios.length > 0 || input.q.trim() !== "") return "socios";
  return "ask";
}

/** Enlace a la pantalla de una fila, con el camino y lo ya elegido. */
export function resolveHref(
  rowId: number,
  opts: { es?: ResolvePath; socios?: number[]; q?: string } = {},
): string {
  const params = new URLSearchParams();
  if (opts.es) params.set("es", opts.es);
  if (opts.socios && opts.socios.length > 0) params.set("socios", opts.socios.join(","));
  if (opts.q) params.set("q", opts.q);
  const qs = params.toString();
  return qs ? `${RESOLVE_BASE}/${rowId}?${qs}` : `${RESOLVE_BASE}/${rowId}`;
}
