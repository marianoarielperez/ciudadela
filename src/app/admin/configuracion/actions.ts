"use server";
// Pantalla de Configuración: los parámetros que el panel expone al sitio
// público. Hoy son nueve —el flag, la llave de la categoría colaborador (spec
// 2026-09-02), los dos contactos, los dos textos legales del wizard ASOCIATE,
// los dos ids de plan de Mercado Pago y los destinatarios del resumen diario a
// la Comisión (4C)— y el que importa es `asociate_activo`: es la llave que abre
// y cierra el alta de socios de cara al vecino (docs/05:129).
//
// Por eso ESTA pantalla no la comparte el admin común. Es la primera consumidora
// real de `requireSuperadmin`, y vale acá el mismo recordatorio que abre
// `@/lib/auth/require-admin`: una server action NO se despacha por su URL sino
// por el id del encabezado `Next-Action` contra un manifiesto global del build,
// así que ni el proxy (matcher `/admin/:path*`) ni el chequeo de rol del layout
// corren sobre este POST. La pantalla de bloqueo de `page.tsx` esconde el
// formulario; lo único que efectivamente cierra la puerta es el
// `requireSuperadmin()` que abre esta función.
//
// Desde el Módulo 4 el archivo tiene una segunda action —`createFeeValueAction`,
// el valor de la cuota— que comparte pantalla, guarda y motivo: el monto de la
// cuota es la única fuente de plata del sistema y no lo toca el admin común.
import { headers } from "next/headers";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSuperadmin } from "@/lib/auth/require-admin";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { parseForm } from "@/lib/forms";
import { civilDateUtc, parseCivilDate } from "@/lib/dates";
import { CONFIG_KEYS } from "@/lib/config";
import { isUniqueViolation } from "@/lib/treasury/unique-violation";
import { civilDayOf } from "@/lib/treasury/periods";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { emailPauseKey, isPausableEmailKind, resolvePause } from "@/lib/email/kinds";

// Sin `export`: en un módulo "use server" todo lo exportado tiene que ser una
// función async (es un endpoint).
async function clientIp(): Promise<string> {
  // Solo X-Real-IP, como en el resto del panel: las demás cabeceras de IP las
  // puede fijar el cliente si le pega directo al origen.
  return (await headers()).get("x-real-ip") ?? "unknown";
}

// Todos los mensajes en castellano a propósito: una server action es un endpoint
// público, así que un campo basura es tráfico esperable y el texto que zod
// devuelve por defecto ("Invalid input: expected \"on\"") terminaría en pantalla
// tal cual.
//
// Todos los campos son `.optional()` y eso cubre DOS casos que no son el mismo:
// el input vacío del formulario, que `parseForm` traduce a `undefined`, y la
// clave directamente ausente de un POST armado a mano. Los dos significan acá lo
// mismo —"sin valor"— y por eso ninguno necesita mensaje propio: se guardan como
// `false` / `""` más abajo. El resto de las validaciones sí lo lleva.
const schema = z.object({
  // El checkbox: el navegador manda "on" o no manda nada. Cualquier otro valor
  // es un POST a mano.
  asociateActivo: z.literal("on", { error: "Valor inválido para el botón ASOCIATE." }).optional(),
  // La llave de la categoría colaborador (spec 2026-09-02): mismo checkbox
  // nativo con piel de switch que el interruptor de ASOCIATE, misma semántica
  // ("on" o nada; cualquier otro valor es un POST a mano).
  collaboratorEnabled: z.literal("on", { error: "Valor inválido para la llave de colaborador." }).optional(),
  contactPhone: z
    .string("Teléfono de contacto inválido.")
    .max(40, "El teléfono no puede superar los 40 caracteres.")
    .optional(),
  contactEmail: z
    .email("El email de contacto no es válido.")
    .max(191, "El email de contacto no puede superar los 191 caracteres.")
    .optional(),
  // Textos legales del wizard ASOCIATE. Texto PLANO: el sitio los renderiza con
  // `whitespace-pre-line`, así que acá no hay marcado que validar ni sanitizar.
  termsText: z
    .string("Términos y condiciones inválidos.")
    .max(20000, "Los términos no pueden superar los 20.000 caracteres.")
    .optional(),
  privacyConsentText: z
    .string("Texto de consentimiento inválido.")
    .max(20000, "El consentimiento no puede superar los 20.000 caracteres.")
    .optional(),
  mpPlanActiveId: z
    .string("Id de plan inválido.")
    .max(64, "El id de plan no puede superar los 64 caracteres.")
    .optional(),
  mpPlanSharedId: z
    .string("Id de plan inválido.")
    .max(64, "El id de plan no puede superar los 64 caracteres.")
    .optional(),
  // Destinatarios del resumen diario a la Comisión (4C §6). CSV, y por eso no
  // alcanza `z.email()`. La validación es acá y no en el cron: el cron descarta
  // en silencio lo que no parece una dirección —tiene que correr igual— así que
  // el único momento en que alguien puede enterarse de un dedazo es al guardar.
  // Un renglón vacío entre comas se tolera (el superadmin separa con ", " y
  // deja una coma colgada); una dirección mal escrita, no.
  digestRecipients: z
    .string("Destinatarios del resumen inválidos.")
    .max(500, "La lista de destinatarios no puede superar los 500 caracteres.")
    .refine(
      (v) => v.split(",").every((s) => s.trim() === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())),
      "Alguna de las direcciones del resumen diario no es válida. Separalas con comas.",
    )
    .optional(),
});

type ActionState = { error?: string };

export async function updateConfigAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await requireSuperadmin();
  if (!actor.ok) return { error: actor.error };
  const parsed = parseForm(schema, formData);
  if (!parsed.ok) return { error: parsed.error };

  // SIEMPRE valores JSON simples: boolean para el flag, string para todo lo demás
  // ("" = sin valor; `configReader.getString` ya devuelve null para ""). Guardar
  // un `null` de JSON obligaría a `Prisma.DbNull` en cada escritura y a
  // distinguirlo del `null` de "columna nula" en cada lectura, sin ganar nada:
  // el lector ya trata al vacío como ausente.
  const entries: Array<[string, boolean | string]> = [
    [CONFIG_KEYS.asociateActivo, parsed.data.asociateActivo === "on"],
    [CONFIG_KEYS.collaboratorEnabled, parsed.data.collaboratorEnabled === "on"],
    [CONFIG_KEYS.contactPhone, parsed.data.contactPhone ?? ""],
    [CONFIG_KEYS.contactEmail, parsed.data.contactEmail ?? ""],
    [CONFIG_KEYS.termsText, parsed.data.termsText ?? ""],
    [CONFIG_KEYS.privacyConsentText, parsed.data.privacyConsentText ?? ""],
    [CONFIG_KEYS.mpPlanActiveId, parsed.data.mpPlanActiveId ?? ""],
    [CONFIG_KEYS.mpPlanSharedId, parsed.data.mpPlanSharedId ?? ""],
    [CONFIG_KEYS.digestRecipients, parsed.data.digestRecipients ?? ""],
  ];
  const ip = await clientIp();

  // Todas las claves se escriben en UNA transacción. Sin ella, si la segunda
  // falla (deadlock, P2024) la primera ya quedó escrita: el alta de socios
  // podría quedar cerrada en la base mientras el superadmin ve una pantalla de
  // error y cree que no se guardó nada.
  const changed = await prisma.$transaction(async (tx) => {
    const applied: Array<{ key: string; from: unknown; to: boolean | string }> = [];
    for (const [key, value] of entries) {
      const previous = await tx.configuration.findUnique({ where: { key } });
      // Un guardado sin cambios no es un evento: si se asentara igual, el día
      // que haya que reconstruir cuándo se cerró el alta de socios el asiento
      // útil estaría enterrado entre decenas de "de false a false".
      if (previous !== null && previous.value === value) continue;
      // `updatedBy` es la columna que existe desde el Módulo 0 y que hasta hoy
      // no escribía nadie: sin ella el asiento dice quién tocó qué, pero la
      // fila no sabe quién la dejó como está.
      await tx.configuration.upsert({
        where: { key },
        update: { value, updatedBy: actor.actorId },
        create: { key, value, updatedBy: actor.actorId },
      });
      applied.push({ key, from: previous?.value ?? null, to: value });
    }
    return applied;
  });

  // La invalidación va ANTES de auditar y fuera de la transacción: si algo
  // fallara acá abajo, el peor caso tiene que ser un asiento perdido, no el
  // sitio público sirviendo para siempre un botón ASOCIATE que ya no
  // corresponde. Son lecturas cacheadas bajo este tag y nada más las invalida.
  if (changed.length > 0) updateTag(CACHE_TAGS.config);

  for (const { key, from, to } of changed) {
    await audit({
      userId: actor.actorId,
      action: "config_update",
      entity: "configuration",
      entityId: key,
      // De qué a qué: el asiento tiene que alcanzar para reconstruir el estado
      // anterior sin ir a buscar otra fila. `null` en `from` es "la clave no
      // existía todavía".
      detail: { from, to },
      ip,
    });
  }

  redirect("/admin/configuracion?guardado=1");
}

// ── Pausa de correos (spec 2026-11-28 §5.5) ───────────────────────────────────
//
// Pausa o reanuda UNO de los cuatro correos pausables (`@/lib/email/kinds`). Los
// interruptores de la pestaña Avisos no son campos del formulario de 9 claves:
// son botones que llaman a esta action con un OBJETO `{ kind, paused }`, y por
// eso un "Guardar" de `updateConfigAction` nunca toca una pausa.
//
// Mismo endpoint público que las demás de este archivo: `requireSuperadmin()`
// es lo primero, y todo lo que llega se valida acá adentro. La clave de la fila
// sale del `kind` VALIDADO contra la lista del catálogo, nunca del pedido: así
// ni un campo de más ni un `kind` armado a mano pueden escribir otra clave de
// `Configuration`, y los veintidós que no se pueden pausar no se pausan tampoco
// por acá.
//
// Reanudar ESCRIBE `false` y no borra la fila: sin fila, los dos recordatorios
// vuelven a nacer pausados de fábrica (`resolvePause`).
const emailPauseSchema = z.object({ kind: z.string(), paused: z.boolean() });

export async function setEmailPauseAction(raw: unknown): Promise<ActionState> {
  const actor = await requireSuperadmin();
  if (!actor.ok) return { error: actor.error };
  // `?? {}` como en el lote de valores: un cuerpo nulo es un pedido inválido, no
  // un error de zod en inglés. El texto es fijo porque estos campos no los
  // escribe nadie: los manda el botón, y uno raro es un POST a mano.
  const parsed = emailPauseSchema.safeParse(raw ?? {});
  if (!parsed.success) return { error: "Pedido inválido." };
  const { kind, paused } = parsed.data;
  if (!isPausableEmailKind(kind)) return { error: "Ese correo no se puede pausar." };

  const key = emailPauseKey(kind);
  const previous = await prisma.configuration.findUnique({ where: { key } });
  // El estado EFECTIVO anterior, con la misma función que decide en el mailer:
  // sin fila (o con un valor que no es booleano) es el de fábrica. Así el
  // asiento del primer "reanudar" dice `from: true` —el recordatorio estaba
  // pausado— y no un `null` que se leería como "no existía".
  const from = resolvePause(kind, previous?.value);

  // Un pedido que no cambia nada no es un evento, igual que en el guardado de
  // las 9 claves: ni fila tocada ni asiento. La pantalla vuelve a Avisos igual.
  if (from !== paused) {
    await prisma.configuration.upsert({
      where: { key },
      update: { value: paused, updatedBy: actor.actorId },
      create: { key, value: paused, updatedBy: actor.actorId },
    });
    // Sin invalidar caché: nada cacheado lee estas claves. El mailer las
    // consulta en cada envío, así que el cambio rige desde el próximo correo.
    await audit({
      userId: actor.actorId,
      action: paused ? "email_pause" : "email_resume",
      entity: "configuration",
      entityId: key,
      detail: { kind, from, to: paused },
      ip: await clientIp(),
    });
  }

  // Fuera de cualquier try: `redirect` funciona tirando una excepción. Llamada
  // desde un `startTransition` del cliente, Next la convierte en una navegación
  // del router, y la pantalla abre en Avisos con el cartel que corresponde.
  redirect(`/admin/configuracion?tab=avisos&correo=${paused ? "pausado" : "reanudado"}`);
}

// ── Valor de cuota (M4, REG-34) ───────────────────────────────────────────────
//
// Registrar un valor nuevo NO edita el vigente: agrega una fila al historial con
// su vigencia. La deuda de todos se valúa al vigente (REG-16), así que el valor
// viejo deja de usarse solo, sin tocar ninguna cuota. El acta es opcional al
// registrar (la asamblea ya lo fijó y el acta puede digitalizarse después).
//
// El tope de los montos no es cosmético: las dos columnas son `Decimal(10,2)`,
// así que arriba de 99.999.999 el INSERT lo rechazaría MariaDB y el superadmin
// vería un error de Prisma en crudo en vez de una frase.
const MAX_FEE_AMOUNT = 99_999_999;

const feeValueSchema = z.object({
  activeAmount: z.coerce
    .number("Ingresá el monto de la cuota de socio activo.")
    .int("El monto tiene que ser un número entero de pesos.")
    .positive("El monto de activo tiene que ser mayor a cero.")
    .max(MAX_FEE_AMOUNT, "El monto no puede superar los $ 99.999.999."),
  sharedAmount: z.coerce
    .number("Ingresá el monto de la cuota de adherente/colaborador.")
    .int("El monto tiene que ser un número entero de pesos.")
    .positive("El monto de adherente/colaborador tiene que ser mayor a cero.")
    .max(MAX_FEE_AMOUNT, "El monto no puede superar los $ 99.999.999."),
  // El mensaje va también en `z.string(...)`, no sólo en el `.regex(...)`: sin
  // clave `validFrom` en el POST, zod ni llega al regex y devuelve su texto por
  // defecto EN INGLÉS, que es lo que termina en pantalla (ver `@/lib/forms`).
  validFrom: z
    .string("Ingresá desde cuándo rige el valor.")
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ingresá desde cuándo rige el valor."),
  // Mismo motivo que `validFrom`: el select nunca manda otra cosa que un id de
  // la lista, pero un POST a mano con "abc" o "-3" sí, y sin mensajes propios
  // el que se muestra es el texto por defecto de zod EN INGLÉS.
  minuteId: z.coerce
    .number("El acta seleccionada no es válida.")
    .int("El acta seleccionada no es válida.")
    .positive("El acta seleccionada no es válida.")
    .optional(),
});

export async function createFeeValueAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await requireSuperadmin();
  if (!actor.ok) return { error: actor.error };
  const parsed = parseForm(feeValueSchema, formData);
  if (!parsed.ok) return { error: parsed.error };
  // El regex del schema es sólo de forma: `parseCivilDate` es el que rechaza el
  // día que no existe y el año mal tipeado, y devuelve el mediodía UTC con el
  // que se guardan todas las fechas civiles del proyecto.
  const validFrom = parseCivilDate(parsed.data.validFrom, {
    minYear: 2015,
    invalidError: "La fecha de vigencia no es válida.",
  });
  if (!validFrom.ok) return { error: validFrom.error };

  if (parsed.data.minuteId !== undefined) {
    const minute = await prisma.minute.findUnique({
      where: { id: parsed.data.minuteId },
      select: { id: true },
    });
    if (!minute) return { error: "El acta seleccionada no existe." };
  }

  const row = await prisma.feeValue.create({
    data: {
      // Decimal(10,2): se manda string con dos decimales, no un float.
      activeAmount: parsed.data.activeAmount.toFixed(2),
      sharedAmount: parsed.data.sharedAmount.toFixed(2),
      validFrom: validFrom.value,
      minuteId: parsed.data.minuteId ?? null,
      createdById: actor.actorId,
    },
  });
  await audit({
    userId: actor.actorId,
    action: "fee_value_create",
    entity: "fee_value",
    entityId: row.id,
    detail: {
      activeAmount: parsed.data.activeAmount,
      sharedAmount: parsed.data.sharedAmount,
      validFrom: parsed.data.validFrom,
      minuteId: parsed.data.minuteId ?? null,
    },
    ip: await clientIp(),
  });
  // Fuera de cualquier try: `redirect` funciona tirando una excepción.
  redirect("/admin/configuracion?cuota=1");
}

// ── Feriados (M6, cartelera) ──────────────────────────────────────────────────
//
// Por qué esta tabla se edita a mano desde el panel: la notificación por
// cartelera del Art. 5° ter se cuenta en veinte días HÁBILES, y hábil es lunes a
// viernes menos feriado nacional. Un feriado que falte en la tabla se cuenta
// como día hábil y le ACORTA el plazo al vecino — de ese plazo cuelgan la
// validez de su baja y su ventana de recurso. Los trasladables cambian por
// decreto cada año y `scripts/seed-holidays.ts` sólo sembró 2026 y 2027, así
// que sin ABM la única forma de corregir una fecha sería un deploy.
//
// Va con `requireSuperadmin` como el resto de esta pantalla, y por el mismo
// motivo que el valor de cuota: es un parámetro del que dependen derechos, no
// carga de datos.
//
// EL FORMATO ES LA REGLA. La fecha se guarda SIEMPRE con `parseCivilDate` —el
// mediodía UTC del día civil argentino, el criterio con el que el proyecto
// guarda toda fecha civil—. No es estética: `businessDayEnd` EXIGE ese formato y
// falla ruidoso ante cualquier otro, porque una fila a medianoche UTC son las
// 21:00 del día anterior en Argentina y el feriado se contaría el día
// equivocado, engañando además a la guarda de cobertura del propio módulo. Y
// porque el unique de la tabla es por INSTANTE y no por día: dos filas del mismo
// día con horas distintas la base no las rechaza. Escribir canónico es lo que
// hace que ese unique sirva de algo.

/** Cuántos años para adelante se acepta cargar un feriado. */
const HOLIDAY_YEARS_AHEAD = 5;

const holidaySchema = z.object({
  // El mensaje va también en `z.string(...)`: sin la clave en el POST, zod ni
  // llega al regex y devuelve su texto por defecto EN INGLÉS.
  date: z
    .string("Ingresá la fecha del feriado.")
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ingresá la fecha del feriado."),
  label: z
    .string("Ingresá el nombre del feriado.")
    .trim()
    .min(3, "El nombre del feriado tiene que tener al menos 3 caracteres.")
    // 80 es el ancho de la columna: arriba de eso lo rechazaría MariaDB y el
    // superadmin vería un error de Prisma en crudo.
    .max(80, "El nombre del feriado no puede superar los 80 caracteres."),
});

export async function createHolidayAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await requireSuperadmin();
  if (!actor.ok) return { error: actor.error };
  const parsed = parseForm(holidaySchema, formData);
  if (!parsed.ok) return { error: parsed.error };

  // El regex es sólo de forma: `parseCivilDate` rechaza el día que no existe
  // ("2027-02-31", que `civilDateUtc` rodaría al 03/03 en silencio) y el año mal
  // tipeado, y devuelve el mediodía UTC canónico.
  //
  // Y el año se acota por ARRIBA además de por abajo, que es la mitad que
  // faltaba: sin tope, un "9999" tipeado de más entra como fila válida, no lo
  // rechaza ningún unique, y queda para siempre en una tabla de la que cuelgan
  // plazos —el borrado sólo alcanza a los feriados futuros, así que sacarlo
  // después es posible pero nadie lo va a ver—. Cinco años es holgado: el
  // calendario oficial se publica con uno o dos de anticipación.
  const maxYear = civilDayOf().getUTCFullYear() + HOLIDAY_YEARS_AHEAD;
  const date = parseCivilDate(parsed.data.date, {
    minYear: 2020,
    maxDate: civilDateUtc(maxYear, 12, 31),
    invalidError: "La fecha del feriado no existe en el calendario.",
    rangeError:
      `El año del feriado tiene que estar entre 2020 y ${maxYear}: el calendario oficial se ` +
      `publica con uno o dos años de anticipación.`,
  });
  if (!date.ok) return { error: date.error };

  try {
    const row = await prisma.holiday.create({
      data: { date: date.value, label: parsed.data.label },
    });
    await audit({
      userId: actor.actorId,
      action: "holiday_create",
      entity: "holiday",
      entityId: row.id,
      detail: { date: parsed.data.date, label: parsed.data.label },
      ip: await clientIp(),
    });
  } catch (e) {
    // El unique de `date`. Con el formato canónico garantizado, "ya está" es la
    // única lectura posible de ese choque.
    if (isUniqueViolation(e)) return { error: "Ese día ya está cargado como feriado." };
    throw e;
  }

  redirect("/admin/configuracion?feriado=1");
}

const deleteHolidaySchema = z.object({
  id: z.coerce
    .number("El feriado seleccionado no es válido.")
    .int("El feriado seleccionado no es válido.")
    .positive("El feriado seleccionado no es válido."),
});

export async function deleteHolidayAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await requireSuperadmin();
  if (!actor.ok) return { error: actor.error };
  const parsed = parseForm(deleteHolidaySchema, formData);
  if (!parsed.ok) return { error: parsed.error };

  const row = await prisma.holiday.findUnique({
    where: { id: parsed.data.id },
    select: { id: true, date: true, label: true },
  });
  if (!row) return { error: "Ese feriado ya no está cargado." };

  // Sólo se borra de HOY en adelante, y la pantalla lista sólo eso. Un feriado
  // pasado ya participó de plazos que están computados y guardados en `due_at`:
  // borrarlo no los cambia, pero sí cambiaría el resultado de asentar una
  // fijación con fecha retroactiva, que es un camino que existe (el operador
  // asienta el lunes un cartel que colgó el viernes). Ante la duda, la tabla
  // conserva el pasado y se corrige el futuro.
  if (row.date.getTime() < civilDayOf().getTime()) {
    return { error: "Un feriado que ya pasó no se borra: la tabla conserva el calendario histórico." };
  }

  await prisma.holiday.delete({ where: { id: row.id } });
  await audit({
    userId: actor.actorId,
    action: "holiday_delete",
    entity: "holiday",
    entityId: row.id,
    detail: { date: row.date.toISOString(), label: row.label },
    ip: await clientIp(),
  });

  redirect("/admin/configuracion?feriado=2");
}
