# Resolver un cobro sin conciliar: "¿De qué es este cobro?"

Fecha: 29/11/2026 · Rama: `claude/inbox-resolve-chooser` · Maqueta:
`docs/mockups/2026-11-29-bandeja-de-que-es.html`

## 1. Por qué

Mariano (operador, superadmin), sobre `/admin/tesoreria/sin-conciliar/[id]`: al apretar
"Resolver", la pantalla "me dice directamente como que es un cobro societario, pero bien
podría ser de otra cosa (como generalmente es, hasta el momento todos los que hay son de
alquileres o demás)".

Hoy la columna derecha es entera del **Reparto** entre socios, y las otras dos salidas
—ingreso no societario y descarte— viven cerradas al pie bajo "Si no es de un socio". El
motivo "Sin referencia" también lo da por hecho: "no hay forma de saber de qué socio es".
La pantalla empuja hacia la salida menos frecuente.

## 2. Objetivo, no-objetivos, anti-objetivos

- **Objetivo:** en un cobro Pendiente, la pantalla pregunta primero "¿De qué es este
  cobro?" sin elegir nada, y recién después muestra el formulario de la salida elegida.
- **No-objetivos:** cambiar cómo se reparte, cómo se registra un ingreso o cómo se
  descarta. La lista de la bandeja (`sin-conciliar/page.tsx`) no cambia.
- **Anti-objetivos:** que la pregunta elija por el operador (la pista del email es un
  dato, no una preselección); que descartar quede tan a mano como las salidas que
  conservan la plata; que una navegación del reparto (agregar o quitar un socio) devuelva
  la pantalla a la pregunta.

## 3. Restricciones

- **Rediseño de presentación.** No cambian `actions.ts` (las tres actions reciben los
  mismos campos con los mismos `name`), `registerSplitPayment`, `recordOtherIncome`, el
  descarte ni nada de `src/lib/treasury`, `src/lib/mp` o `prisma`. La verificación final
  lo audita con `git diff --stat`. La suite existente pasa sin tocar una aserción.
  **Única excepción en `src/lib/treasury`:** la constante de texto
  `INCOME_CONCEPT_SUGGESTIONS` de `labels.ts` (ver §5, punto 4). Es copy de pantalla, no
  lógica, y la comparte el formulario de Otros ingresos, que recibe la lista nueva.
- Shell del panel: `FormMessage`, `EmptyState`, tokens `--success`/`--warning`, targets
  ≥44 px, `outline-hidden` + `focus-visible:ring-2 focus-visible:ring-ring`.
- UI en es-AR; código en inglés.

## 4. Enfoques considerados

1. **La salida en la URL (`?es=socios|ingreso|descartar`) y tarjetas que son `<Link>`
   — ELEGIDO** (decisión de Claude; Mariano habló de resultados, no del cómo). Es el
   mismo mecanismo que ya usa la pantalla para `?socios=` y `?q=`: todo se resuelve en el
   servidor, se puede recargar y compartir, "atrás" vuelve a la pregunta, y funciona sin
   JavaScript.
2. Estado del cliente (`useState`). Descartado: se pierde al recargar, y agregar un socio
   es una navegación que lo borraría.
3. Tres rutas hijas (`[id]/socios`, `[id]/ingreso`, `[id]/descartar`). Descartado:
   rompe los enlaces y redirecciones existentes (`[id]?emitidos=…`, `?socios=`) y
   triplica archivos para una sola pantalla.

## 5. Lo que acordó Mariano (AskUserQuestion, 29/11/2026)

1. **Arranque:** pregunta primero. Tarjetas grandes, ninguna elegida; al elegir, se
   achican a una línea "Este cobro es: … · Cambiar" y aparece sólo ese formulario.
2. **Descartar:** dos tarjetas del mismo peso (socios / ingreso no societario) y, debajo,
   un link chico para descartar.
3. **Pista:** si el email del pagador es el de algún socio, la tarjeta de socios lo dice
   como dato ("1 socio tiene cargado el email del pagador."), sin elegir nada.
4. **Concepto del ingreso:** botones rápidos que completan un campo que sigue siendo
   texto libre. La lista pasa de cuatro a siete (Mariano, al aprobar la spec):
   "Alquiler del salón", "Alquiler de stand", "Taller, evento o actividad", "Rifa o bono
   contribución", "Buffet o cantina", "Donación", "Subsidio", en ese orden (sin la palabra "aporte": "Aporte voluntario" es un concepto de socio, con recibo).
   Reemplaza a `INCOME_CONCEPT_SUGGESTIONS` y llega también al desplegable de Otros
   ingresos.
5. **Suscripción sin vincular:** la misma pregunta, con un aviso arriba que manda a
   vincularla (después de la revisión de la spec).
6. **Disposición:** en pantalla ancha, los datos del cobro en una columna angosta a la
   izquierda y la decisión a la derecha, más ancha; en el celular, uno debajo del otro.

## 6. Diseño

### 6.1 Qué vista corresponde: una función pura

`src/lib/admin/unmatched-resolve.ts` (nuevo, puro, sin Prisma):

```ts
export type ResolvePath = "socios" | "ingreso" | "descartar";
export type ResolveView =
  | "resolved"    // matched | dismissed | other_income: sólo se mira (como hoy)
  | "refunded"    // reembolsado: sólo descartar (como hoy)
  | "rest"        // partial: asignar el resto a socios, sin pregunta
  | "ask"         // open sin salida elegida
  | ResolvePath;  // open con salida elegida

export function resolveView(input: {
  status: UnmatchedStatus; refunded: boolean;
  es?: string; socios: number[]; q: string;
}): ResolveView;

export function parseResolvePath(raw: string | undefined): ResolvePath | null;
export const RESOLVE_PATH_LABELS: Record<ResolvePath, string>;
export function resolveHref(rowId: number, opts: { es?: ResolvePath; socios?: number[]; q?: string }): string;
```

Reglas de `resolveView`, en orden:

1. Estado que no es `open` ni `partial` → `resolved`.
2. `refunded` → `refunded` (hoy, una fila reembolsada siempre vuelve a `open`; la vista
   respeta lo que ya hace la página: tarjeta de reembolso y, si la fila es `open`, el
   descarte).
3. `partial` → `rest`.
4. `open` con `es` válido → esa salida.
5. `open` sin `es` pero con socios elegidos o una búsqueda (`?socios=` o `?q=` no vacíos)
   → `socios`. Cubre enlaces viejos y la vuelta de un rechazo.
6. Si no → `ask`. Un `es` inválido cuenta como ausente.

`resolveHref` reemplaza al `hrefWith` local de la página y **siempre** lleva `es=socios`
en el camino del reparto (agregar, quitar, el formulario GET del buscador lleva un
`<input type="hidden" name="es" value="socios">`). Sin eso, quitar al último socio
dejaría la URL sin parámetros y la pantalla volvería a la pregunta (anti-objetivo).

Los rótulos (`RESOLVE_PATH_LABELS`): `socios` → "De uno o más socios", `ingreso` →
"Ingreso no societario", `descartar` → "No es plata de la vecinal". Una sola constante
para la tarjeta, la línea "Este cobro es:" y el manual. "Ingreso no societario" y no
"Ingreso de la asociación" (decisión de Claude): es el término de la insignia, de Otros
ingresos y del manual; un cuarto nombre para lo mismo confunde.

### 6.2 Disposición (`[id]/page.tsx`)

- Grilla `lg:grid-cols-[20rem_minmax(0,1fr)]` (una columna debajo de `lg`). Izquierda: la
  tarjeta de evidencia de hoy, con el título "Cobro de Mercado Pago" y lo mismo de
  siempre (importe, cobrado, pagador, referencia, descripción, id, suscripción, estado,
  motivo, partes del grupo). `lg:sticky lg:top-4` para que el importe quede a la vista
  mientras se completa el formulario.
- Derecha: la decisión, según `resolveView`.
- El aviso de recibos emitidos (`?emitidos=`) queda donde está, arriba de la grilla.
- Se elimina la sección "Si no es de un socio" del pie y la nota de la fila parcial del
  pie (pasa a la cabecera de `rest`).

### 6.3 Vista `ask`

- `<h2>` "¿De qué es este cobro?" y una línea: "Elegí una opción para seguir. Hasta que
  confirmes, no se registra nada."
- Dos tarjetas-enlace del mismo peso, en grilla `sm:grid-cols-2`, componente
  `ResolveChoiceCard` (archivo nuevo `[id]/resolve-chooser.tsx`, server component):
  ícono (`Users` / `Building2` de lucide), título, una línea de qué es, la consecuencia
  al pie ("Emite un recibo por socio" / "Va a Otros ingresos, sin recibo") y "Elegir".
  Todo el bloque es el `<Link>`, `min-h-11`, foco visible con anillo, hover con borde
  `--primary`. El nombre accesible es el título (el resto va en el contenido del enlace;
  sin `aria-label` que lo pise).
  - Socios: "Cuotas sociales, un aporte voluntario o extraordinario. Se puede repartir
    entre hasta 5 socios." (el 5 sale de `MAX_SPLIT_PARTS`).
  - Ingreso: "Alquiler del salón, un evento, una rifa, una donación: plata de la
    asociación que no es de ningún socio."
  - **Pista** en la tarjeta de socios, sólo si `membersByEmail` devuelve algo: "1 socio
    tiene cargado el email del pagador." / "N socios tienen cargado…". Sin nombres ni
    números en la tarjeta: el detalle está adentro.
  - **Reembolsado** no llega acá (es otra vista).
  - **Ingreso ya registrado y anulado** (decisión de Claude, tras la revisión de la
    spec): anular un ingreso devuelve la fila a Pendiente, pero volver a registrarlo
    falla siempre (`voided_previous`: el unique de `mpPaymentId` no se libera). Para no
    llevar al operador a un rechazo seguro después de escribir el concepto, la página
    busca `otherIncome` por `mpPaymentId` también en `ask`, y si existe con `voidedAt`
    la tarjeta de ingreso **no es un enlace**: se ve atenuada por superficie y control
    (borde punteado, ícono al 50 %, nunca `opacity` sobre el texto, mismo criterio que
    la tarjeta de colaborador) y dice "Este cobro ya se registró como ingreso no
    societario y ese registro se anuló: no se puede registrar de nuevo." con el enlace
    "Ver ese ingreso" a `/admin/tesoreria/otros-ingresos?ingreso={id}`. Si alguien
    llega igual a `?es=ingreso`, el formulario muestra el mismo texto en vez de los
    campos.
- **Aviso de suscripción sin vincular** (acordado con Mariano): si `row.reason` es
  `no_subscription`, entre la pregunta y las tarjetas va un `FormMessage kind="neutral"
  box`: "Viene de una suscripción de débito que no está vinculada a ningún socio. Lo
  habitual es [vincularla en Suscripciones]: esta fila se aplica sola." (enlace a
  `/admin/tesoreria/suscripciones`). Los demás motivos no llevan aviso: el motivo ya
  está explicado en la columna de la evidencia. `resolveView` no cambia: el aviso
  depende sólo del motivo y se decide en la vista.
- Debajo, texto chico: "¿No es plata de la vecinal, como un cobro de prueba o un error de
  Mercado Pago?" + enlace "Descartar este cobro" (`?es=descartar`, `min-h-11`).

### 6.4 Vistas con salida elegida

Arriba, `ResolveChosenLine`: fondo `muted`, "Este cobro es:" + ícono + rótulo + enlace
"Cambiar" (al `[id]` pelado: descarta socios elegidos y búsqueda, a propósito: cambiar
de salida es empezar de nuevo).

- **`socios`:** el panel de Reparto de hoy, sin cambios de contenido (recomendados,
  buscador, `SplitForm`, tope de 5, socio que ya no está), titulado "Reparto entre
  socios". Todos sus enlaces con `resolveHref(..., { es: "socios" })`.
- **`ingreso`:** `OtherIncomeForm` sale del `<details>` y pasa a ser un panel con título
  "Registrar como ingreso no societario". Encima del campo Concepto, una fila de botones
  `type="button"` desde `INCOME_CONCEPT_SUGGESTIONS` (`aria-pressed` cuando el campo es
  exactamente ese texto; un toque escribe el texto en el campo y le da foco). El campo
  sigue siendo texto libre con su hint (`INCOME_CONCEPT_HINT`); el `<datalist>` se va
  (los botones lo reemplazan). Botón principal "Registrar el ingreso" (variante por
  defecto, `min-h-11`).
- **`descartar`:** `DismissForm` sale del `<details>` y pasa a panel "Descartar este
  cobro". El hint ya no dice "registrala arriba": "Si la plata entró y es de la
  asociación, [registrala como ingreso no societario]" con enlace a `?es=ingreso`.
  Botón destructivo, `min-h-11`.

Los dos formularios pasan a **campos controlados con `useSyncedForm`/`TextField`**: sin
el `<details>` que se cerraba, el reset de React 19 tras un rechazo le borraría al
operador el concepto que escribió. Los `name` (`rowId`, `concept`, `note`, `reason`) no
cambian. Esto además baja en dos la deuda anotada de formularios sin migrar.

### 6.5 Vista `rest` (Parcial)

Sin pregunta. `<h2>` "Asignar el resto a socios" y una línea: "Una parte de este cobro ya
se aplicó a un socio, así que el resto también es de socios. Para registrarlo como
ingreso no societario, primero anulá ese recibo." Debajo, el panel de reparto de hoy
(con su aviso de cuánto queda sin asignar).

Verificado en el código: anular la única parte aplicada deja la fila `open`
(`stillApplied.length === 0`), y ahí vuelven a estar las tres salidas.

### 6.6 Vistas `refunded` y `resolved`

Sin cambios de contenido: la tarjeta "Reembolsado por Mercado Pago" con el descarte
debajo, y la tarjeta del estado resuelto. Sólo cambian de lugar por la grilla nueva.

### 6.7 Textos que dejan de suponer

- `REASON_HELP.no_reference`: "Llegó sin referencia ni suscripción conocida: el sistema
  no sabe de quién es ni a qué corresponde."
- Manual M1, "Sin conciliar": "Acá caen los cobros que entraron por Mercado Pago y el
  sistema **no pudo atribuir solo**…", la sección se reescribe alrededor de la pregunta y
  se corrige la fila "Rechazado por tesorería" de la tabla (hoy dice "Alguien lo descartó
  antes", que es falso: es que tesorería rechazó el asiento por una regla).

## 7. Pruebas

- `tests/unmatched-resolve.test.ts` (puro): la tabla entera de `resolveView` (cada estado
  × refunded × es válido/inválido/ausente × socios/q), `parseResolvePath` y
  `resolveHref` (lleva `es=socios` también con la lista vacía; orden y codificación de
  los parámetros).
- Prueba de fuente del `[id]/page.tsx` y de `resolve-form.tsx` sólo si hace falta fijar
  algo que la función pura no cubre (por ejemplo, que el buscador lleve el `es` oculto).
- La suite existente (`unmatched-actions-auth`, `treasury-split*`,
  `treasury-other-income`, `mp-unmatched`) pasa sin tocar una aserción.
- Verificación en el navegador local con la fila sembrada (`scripts/dev/seed-unmatched.ts`):
  `ask` con y sin pista de email, con el aviso de suscripción sin vincular, con un
  ingreso anulado (tarjeta deshabilitada), cada salida, "Cambiar", agregar y quitar al último
  socio (no vuelve a la pregunta), rechazo del ingreso sin concepto (el texto no se
  borra), Parcial, Reembolsado, Resuelta, celular (375 px) y modo oscuro.

## 8. Manual

M1 "Sin conciliar" reescrito; capturas: `21-tesoreria-reparto` pasa a mostrar la pregunta
(se renombra a `21-tesoreria-resolver`) y se agrega una del ingreso no societario elegido
con un botón rápido marcado; `npm run docs:build` en el mismo commit.

## 9. Lo que queda al constructor

- El ícono exacto del ingreso (`Building2`, `House` o `Landmark`): el que lea mejor a 22 px.
- Si `ResolveChoiceCard` vive en el mismo archivo que `ResolveChosenLine` o separado.
- Los nombres de los archivos de captura nuevos, respetando la numeración de
  `scripts/docs/capture-plan.ts`.
