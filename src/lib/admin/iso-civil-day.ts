// "Hoy" en formato `AAAA-MM-DD` para los campos de fecha del panel. Lo comparten
// Efectivo (ingreso no societario) y Otros ingresos, así que vive acá y no
// dentro de ninguna de las dos pantallas. Sólo importa `periods`, que es puro.
import { civilDayOf } from "@/lib/treasury/periods";

/** "AAAA-MM-DD" del día civil argentino: `civilDayOf` devuelve el mediodía UTC
 *  de ese día, así que el ISO recortado no puede correrse de fecha. */
export function isoCivilDay(at: Date = new Date()): string {
  return civilDayOf(at).toISOString().slice(0, 10);
}
