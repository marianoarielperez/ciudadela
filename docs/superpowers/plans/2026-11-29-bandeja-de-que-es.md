# "¿De qué es este cobro?" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La pantalla `/admin/tesoreria/sin-conciliar/[id]` pregunta "¿De qué es este cobro?" antes de mostrar el reparto, el ingreso no societario o el descarte.

**Architecture:** Una función pura (`resolveView`) decide qué vista va según el estado de la fila y `?es=`; la página (server component) la usa para mostrar la pregunta, la línea "Este cobro es: … · Cambiar" o el formulario elegido. Las tarjetas son `<Link>`. Los formularios de ingreso y descarte salen de sus `<details>` y pasan a campos controlados con `useSyncedForm`. Actions, núcleo y base no se tocan.

**Tech Stack:** Next.js 16 (App Router, `searchParams` como Promise), React 19, TypeScript, Tailwind, shadcn, lucide-react, vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-bandeja-de-que-es-design.md` · Maqueta: `docs/mockups/2026-11-29-bandeja-de-que-es.html`

## Global Constraints

- Rediseño de PRESENTACIÓN: `git diff --stat origin/main` vacío en `src/lib/treasury` (salvo la constante `INCOME_CONCEPT_SUGGESTIONS` de `labels.ts`, Task 3), `src/lib/mp`, `prisma` y en `src/app/admin/tesoreria/sin-conciliar/[id]/actions.ts`, `split-form.tsx` y `sin-conciliar/page.tsx`.
- Los `name` de los formularios no cambian: `rowId`, `concept`, `note`, `reason` (y todos los del reparto).
- La suite existente pasa sin tocar una aserción.
- UI en es-AR con "vos"; código, nombres y commits en inglés.
- Shell: `FormMessage` (nunca verde/ámbar crudo de Tailwind: tokens `text-success`/`text-warning`), `EmptyState`, targets `min-h-11`, todo control con `outline-hidden focus-visible:ring-2 focus-visible:ring-ring`.
- Una tarjeta deshabilitada se atenúa por superficie y control (`border-dashed bg-muted/40`, ícono al 50 %), nunca con `opacity` sobre el texto.
- Leer `node_modules/next/dist/docs/` si hace falta algo de Next que no esté en el código existente (`AGENTS.md`).
- Datos de prueba inventados; nunca producción.

## Review Focus

1. Quitar al ÚLTIMO socio del reparto deja la pantalla en el reparto, no en la pregunta → Task 1 (`resolveHref` con lista vacía) y Task 4 (prueba de fuente del `<input type="hidden" name="es">` del buscador).
2. Un rechazo de la action de ingreso (concepto de 2 letras) no le borra al operador lo que escribió → Task 3 (campos controlados, render con `value`), y verificación en vivo en Task 6.
3. Una URL vieja `?es=ingreso` abierta sobre una fila que ya pasó a Parcial, Aplicada o Reembolsada muestra la vista de ese estado, no el formulario → Task 1 (tabla de `resolveView`).
4. Un `?es=` basura (`?es=foo`, `?es=SOCIOS`) cae en la pregunta → Task 1.
5. `?es=ingreso` escrito a mano con un ingreso anulado muestra el aviso, no los campos → Task 3.

---

### Task 1: El módulo puro de la vista

**Files:**
- Create: `src/lib/admin/unmatched-resolve.ts`
- Test: `tests/unmatched-resolve.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ResolvePath = "socios" | "ingreso" | "descartar";
  export type ResolveView = "resolved" | "refunded" | "rest" | "ask" | ResolvePath;
  export const RESOLVE_BASE = "/admin/tesoreria/sin-conciliar";
  export const RESOLVE_PATH_LABELS: Record<ResolvePath, string>;
    // socios "De uno o más socios", ingreso "Ingreso no societario", descartar "No es plata de la vecinal"
  export const VOIDED_INCOME_NOTICE: string;
    // "Este cobro ya se registró como ingreso no societario y ese registro se anuló: no se puede registrar de nuevo."
  export function parseResolvePath(raw: string | undefined): ResolvePath | null;
  export function resolveView(input: { status: UnmatchedStatus; refunded: boolean; es: string | undefined; socios: number[]; q: string }): ResolveView;
  export function resolveHref(rowId: number, opts?: { es?: ResolvePath; socios?: number[]; q?: string }): string;
  ```
  `UnmatchedStatus` es `import type` de `@/generated/prisma/client`. Sin importar `@/lib/prisma` (módulo puro).

- [ ] **Step 1: Write the failing tests** (`describe` por función):
  - `parseResolvePath`: `"socios"|"ingreso"|"descartar"` → igual; `undefined`, `""`, `"foo"`, `"SOCIOS"`, `" socios"` → `null`.
  - `resolveView`, tabla con `it.each`:
    - `matched`/`dismissed`/`other_income` con cualquier `es`, socios y `refunded` → `"resolved"`.
    - `open` + `refunded: true` + `es: "ingreso"` → `"refunded"`; `open` + refunded + `socios: [3]` → `"refunded"`.
    - `partial` + `es: "ingreso"` → `"rest"`; `partial` + nada → `"rest"`.
    - `open` + `es: "ingreso"` → `"ingreso"`; `"descartar"` → `"descartar"`; `"socios"` → `"socios"`.
    - `open` + `es: undefined` + `socios: [3]` → `"socios"`; + `q: "Gomez"` → `"socios"`.
    - `open` + `es: "ingreso"` + `socios: [3]` → `"ingreso"` (el `es` explícito manda).
    - `open` + nada → `"ask"`; `open` + `es: "foo"` → `"ask"`.
  - `resolveHref`: `(7)` → `"/admin/tesoreria/sin-conciliar/7"`; `(7, { es: "socios" })` → `"…/7?es=socios"`; `(7, { es: "socios", socios: [] })` → `"…/7?es=socios"`; `(7, { es: "socios", socios: [192, 193], q: "Pérez" })` → `"…/7?es=socios&socios=192%2C193&q=P%C3%A9rez"` (orden `es`, `socios`, `q`; `URLSearchParams`).

- [ ] **Step 2: Run** `npx vitest run tests/unmatched-resolve.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** el módulo. Reglas de `resolveView` en este orden: estado ∉ {open, partial} → resolved; refunded → refunded; partial → rest; `parseResolvePath(es)` no nulo → ese; socios no vacío o `q.trim()` no vacío → socios; si no → ask. Encabezado de comentario en castellano como el resto de `src/lib/admin/*`.
- [ ] **Step 4: Run** el test — Expected: PASS.
- [ ] **Step 5: Commit** `feat(unmatched): pure resolve-view module for the inbox chooser` y push.

---

### Task 2: Las tarjetas y la línea de la salida elegida

**Files:**
- Create: `src/app/admin/tesoreria/sin-conciliar/[id]/resolve-chooser.tsx` (server component: sin `"use client"`)
- Test: `tests/unmatched-resolve-chooser.test.ts`

**Interfaces:**
- Consumes: `RESOLVE_PATH_LABELS`, `resolveHref`, `VOIDED_INCOME_NOTICE` (Task 1); `MAX_SPLIT_PARTS` de `@/lib/treasury/split-group`.
- Produces:
  ```tsx
  export function ResolveChooser(props: {
    rowId: number;
    payerMatches: number;           // cuántos socios tienen el email del pagador
    unlinkedSubscription: boolean;  // row.reason === "no_subscription"
    voidedIncomeId: number | null;  // id del ingreso anulado de este cobro, si hay
  }): JSX.Element;
  export function ResolveChosenLine(props: { rowId: number; path: ResolvePath }): JSX.Element;
  ```

Copy exacto (spec §6.3 y §6.4):
- `<h2>` "¿De qué es este cobro?" + "Elegí una opción para seguir. Hasta que confirmes, no se registra nada."
- Aviso sólo con `unlinkedSubscription`: `FormMessage kind="neutral" box as="div"`: "Viene de una suscripción de débito que no está vinculada a ningún socio. Lo habitual es " + enlace "vincularla en Suscripciones" (`/admin/tesoreria/suscripciones`) + ": esta fila se aplica sola."
- Tarjeta socios (enlace a `resolveHref(rowId, { es: "socios" })`, ícono `Users`): título `RESOLVE_PATH_LABELS.socios`; "Cuotas sociales, un aporte voluntario o extraordinario. Se puede repartir entre hasta {MAX_SPLIT_PARTS} socios."; pista sólo si `payerMatches > 0`: "1 socio tiene cargado el email del pagador." / "{n} socios tienen cargado el email del pagador."; pie "Emite un recibo por socio" + "Elegir".
- Tarjeta ingreso (ícono a elección: `Building2`, `House` o `Landmark`), título `RESOLVE_PATH_LABELS.ingreso`; "Alquiler del salón, un evento, una rifa, una donación: plata de la asociación que no es de ningún socio."; pie "Va a Otros ingresos, sin recibo" + "Elegir". Con `voidedIncomeId`: NO es enlace (un `<div>` atenuado por superficie), texto `VOIDED_INCOME_NOTICE` y enlace "Ver ese ingreso" a `/admin/tesoreria/otros-ingresos?ingreso={id}`; sin "Elegir".
- Debajo: "¿No es plata de la vecinal, como un cobro de prueba o un error de Mercado Pago?" + enlace "Descartar este cobro" (`es: "descartar"`, `min-h-11`).
- Tarjetas: `grid gap-3 sm:grid-cols-2`, `rounded-xl border bg-card p-4`, hover `border-primary bg-primary/5`, `min-h-11`, foco con anillo. El `<Link>` envuelve la tarjeta entera, sin `aria-label`.
- `ResolveChosenLine`: `bg-muted rounded-lg border`, "Este cobro es:" + ícono de la salida + `<strong>` rótulo + enlace "Cambiar" a `resolveHref(rowId)` (`ml-auto min-h-11`).

- [ ] **Step 1: Write the failing tests** con `renderToStaticMarkup(createElement(ResolveChooser, …))` (patrón de `tests/section-tabs.test.ts`):
  - sin pista, sin aviso, sin anulado: contiene "¿De qué es este cobro?", `href="/admin/tesoreria/sin-conciliar/7?es=socios"`, `href="/admin/tesoreria/sin-conciliar/7?es=ingreso"`, `…?es=descartar`; NO contiene "email del pagador" ni "Suscripciones".
  - `payerMatches: 1` → "1 socio tiene cargado el email del pagador."; `payerMatches: 2` → "2 socios tienen cargado el email del pagador."
  - `unlinkedSubscription: true` → contiene `href="/admin/tesoreria/suscripciones"`.
  - `voidedIncomeId: 41` → NO contiene `?es=ingreso`; contiene `VOIDED_INCOME_NOTICE` y `href="/admin/tesoreria/otros-ingresos?ingreso=41"`.
  - "hasta 5 socios" (con `MAX_SPLIT_PARTS`).
  - `ResolveChosenLine({ rowId: 7, path: "ingreso" })` → contiene "Ingreso no societario" y `href="/admin/tesoreria/sin-conciliar/7"` y "Cambiar".
  - Fuente: el archivo no contiene `opacity-` (regla de atenuación).
- [ ] **Step 2: Run** `npx vitest run tests/unmatched-resolve-chooser.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `resolve-chooser.tsx`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(unmatched): "what is this payment for?" chooser cards` y push.

---

### Task 3: Los formularios de ingreso y de descarte como paneles

**Files:**
- Modify: `src/app/admin/tesoreria/sin-conciliar/[id]/resolve-form.tsx`
- Modify: `src/lib/treasury/labels.ts:43` (sólo `INCOME_CONCEPT_SUGGESTIONS`; su comentario de arriba ya dice que la comparten los dos formularios)
- Test: `tests/unmatched-resolve-forms.test.ts`

**Interfaces:**
- Consumes: `resolveHref`, `VOIDED_INCOME_NOTICE` (Task 1); `useSyncedForm`, `TextField` (`@/components/admin/synced-fields`); `INCOME_CONCEPT_SUGGESTIONS`, `INCOME_CONCEPT_HINT` (`@/lib/treasury/labels`, sin modificarlo); las dos actions sin cambios.
- Produces:
  ```tsx
  export function OtherIncomeForm(props: { rowId: number; amount: number; paidAt: string; voidedIncomeId: number | null }): JSX.Element;
  export function DismissForm(props: { rowId: number; offerIncome: boolean }): JSX.Element;
  ```
  `offerIncome` es `false` en la vista Reembolsado (ahí no hay ingreso que ofrecer).

- [ ] **Step 1: Write the failing tests.** Primero, la lista: `expect(INCOME_CONCEPT_SUGGESTIONS).toEqual(["Alquiler del salón", "Alquiler de stand", "Taller, evento o actividad", "Rifa o bono contribución", "Buffet o cantina", "Donación", "Subsidio o aporte"])`. Después, los formularios (`renderToStaticMarkup`; mockear `./actions` con `vi.mock` devolviendo funciones vacías, como hacen los tests de forms existentes si los hay; si no, `vi.mock("@/app/admin/tesoreria/sin-conciliar/[id]/actions", () => ({ dismissUnmatchedAction: vi.fn(), registerAsOtherIncomeAction: vi.fn() }))`):
  - `OtherIncomeForm` sin anulado: contiene "Registrar como ingreso no societario", un botón `type="button"` por cada `INCOME_CONCEPT_SUGGESTIONS` con `aria-pressed="false"`, `name="concept"`, `name="note"`, `name="rowId"`, "$ 20.000,00", "Registrar el ingreso"; NO contiene `<details` ni `<datalist`.
  - `OtherIncomeForm` con `voidedIncomeId: 41`: contiene `VOIDED_INCOME_NOTICE` y `?ingreso=41`; NO contiene `name="concept"`.
  - `DismissForm({ rowId: 7, offerIncome: true })`: contiene "Descartar este cobro", `name="reason"`, enlace `href="/admin/tesoreria/sin-conciliar/7?es=ingreso"` con texto "registrala como ingreso no societario"; NO contiene `<details` ni "arriba".
  - `DismissForm({ rowId: 7, offerIncome: false })`: NO contiene `?es=ingreso`.
- [ ] **Step 2: Run** `npx vitest run tests/unmatched-resolve-forms.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Cada formulario es un panel (`rounded-xl border bg-card p-4 space-y-4`) con su `<h3>`: "Registrar como ingreso no societario" / "Descartar este cobro".
  - Campos con `useSyncedForm({ concept: "", note: "" })` / `useSyncedForm({ reason: "" })` y `TextField` (mismos `maxLength={200}`, placeholders y hints de hoy; Concepto con hint `INCOME_CONCEPT_HINT` y SIN `options`).
  - Botones rápidos arriba del campo Concepto: `type="button"`, `min-h-11 rounded-full border px-4 text-sm`, `aria-pressed={values.concept === s}`, presionado con `border-primary bg-primary/10 text-primary`; `onClick` hace `setValue("concept", s)` y enfoca el input (`document.getElementById(field("concept").id)?.focus()`). Grupo con `role="group"` y `aria-label="Conceptos frecuentes"`.
  - Con `voidedIncomeId`, `OtherIncomeForm` renderiza el panel con `FormMessage kind="warning" box as="div"`: `VOIDED_INCOME_NOTICE` + enlace "Ver ese ingreso", y nada más (no llama a la action).
  - Hint del descarte: "Queda escrito en la fila. Descartar es para lo que **no** es plata de la vecinal: un cobro de prueba, un error de Mercado Pago." + con `offerIncome`: " Si la plata entró y es de la asociación, " + `<Link href={resolveHref(rowId, { es: "ingreso" })}>registrala como ingreso no societario</Link>` + ".".
  - Botones: ingreso `variant` por defecto, `min-h-11 px-4`; descarte `variant="destructive"`, `min-h-11 px-4`. Textos de "pending" iguales a hoy.
  - Reescribir el comentario de cabecera del archivo: ya no son dos `<details>` al pie, son las dos salidas no societarias que la pregunta abre.
- [ ] **Step 4: Run** — Expected: PASS. Correr también `npx vitest run tests/unmatched-actions-auth.test.ts tests/other-income-actions-auth.test.ts` — Expected: PASS sin cambios.
- [ ] **Step 5: Commit** `feat(unmatched): income and dismiss forms as chosen-path panels with quick concepts` y push.

---

### Task 4: La página arma las vistas

**Files:**
- Modify: `src/app/admin/tesoreria/sin-conciliar/[id]/page.tsx`
- Test: `tests/unmatched-resolve-page-source.test.ts`

**Interfaces:**
- Consumes: Task 1 (`resolveView`, `resolveHref`, `RESOLVE_BASE`), Task 2 (`ResolveChooser`, `ResolveChosenLine`), Task 3 (`OtherIncomeForm`, `DismissForm`).

- [ ] **Step 1: Write the failing source test** (`readFileSync` del `page.tsx`):
  - contiene `resolveView(` y `resolveHref(`; NO contiene `function hrefWith`;
  - contiene `<input type="hidden" name="es" value="socios"`;
  - contiene `"Cobro de Mercado Pago"` y NO `"Pago de Mercado Pago"`;
  - contiene `no sabe de quién es ni a qué corresponde` y NO `no hay forma de saber de qué socio es`;
  - NO contiene `Si no es de un socio`;
  - contiene `lg:grid-cols-[20rem_minmax(0,1fr)]`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Leer `es` de `searchParams`; `const view = resolveView({ status: row.status, refunded: group.refunded, es, socios: chosen, q })`.
  - `REASON_HELP.no_reference` = "Llegó sin referencia ni suscripción conocida: el sistema no sabe de quién es ni a qué corresponde."
  - Ingreso anulado: si `row.status === "open"`, leer `prisma.otherIncome.findUnique({ where: { mpPaymentId: row.mpPaymentId }, select: { id: true, voidedAt: true } })`; `voidedIncomeId = r?.voidedAt ? r.id : null`. (Hoy sólo se lee con `other_income`: unificar en una lectura que sirva a las dos.)
  - Consultas sólo donde se usan: `searchMembers` sólo en `view === "socios" || view === "rest"`; `membersByEmail` en `ask`, `socios` y `rest` (en `ask` sólo se usa la cantidad); `feeValueReader` y `loadPartMember` sólo en `socios`/`rest` con socios elegidos.
  - Reemplazar `hrefWith` por `resolveHref(row.id, { es: "socios", socios, q })` en `addHref`, `removeHref` (dentro de `loadPartMember`) y donde haga falta; el formulario GET del buscador agrega `<input type="hidden" name="es" value="socios" />`.
  - Grilla: `grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start`; tarjeta de evidencia con `lg:sticky lg:top-4`, título "Cobro de Mercado Pago", contenido igual al de hoy.
  - Columna derecha por `view`:
    - `resolved`: la tarjeta de estado resuelto de hoy, sin cambios de contenido.
    - `refunded`: la tarjeta "Reembolsado por Mercado Pago" de hoy y, si `row.status === "open"`, `<DismissForm rowId offerIncome={false} />`.
    - `ask`: `<ResolveChooser rowId payerMatches={suggestions.length} unlinkedSubscription={row.reason === "no_subscription"} voidedIncomeId />`.
    - `ingreso`: `<ResolveChosenLine path="ingreso" />` + `<OtherIncomeForm … voidedIncomeId />`.
    - `descartar`: `<ResolveChosenLine path="descartar" />` + `<DismissForm rowId offerIncome={voidedIncomeId === null} />`.
    - `socios`: `<ResolveChosenLine path="socios" />` + la tarjeta de reparto de hoy, titulada "Reparto entre socios".
    - `rest`: `<h2>` "Asignar el resto a socios" + "Una parte de este cobro ya se aplicó a un socio, así que el resto también es de socios. Para registrarlo como ingreso no societario, primero anulá ese recibo." + la tarjeta de reparto de hoy (con su aviso de lo que queda sin asignar, título "Asignar el resto").
  - Borrar la sección "Si no es de un socio" y el párrafo de la fila parcial del pie.
  - Actualizar el comentario de cabecera (izquierda evidencia, derecha la decisión según `resolveView`).
- [ ] **Step 4: Run** `npx vitest run tests/unmatched-resolve-page-source.test.ts` y `npx tsc --noEmit` — Expected: PASS, sin errores.
- [ ] **Step 5: Commit** `feat(unmatched): resolve page asks what the payment is for before showing a form` y push.

---

### Task 5: Manual del operador, mapa y capturas

**Files:**
- Modify: `docs/manuales/usuario/M1-manual-del-operador.md` (sección "Sin conciliar", ~líneas 638-675, y la pregunta frecuente "Hay un pago en la bandeja…", ~1193)
- Modify: `scripts/docs/capture-plan.ts` (líneas 205-206)
- Modify: `docs/mapa/5-tesoreria.md` (fila `sin-conciliar/[id]`, ~línea 328)
- Create/replace: `docs/manuales/img/m1/21-tesoreria-resolver.png`, `docs/manuales/img/m1/21b-tesoreria-ingreso.png` (o el nombre que admita el prefijo de `--only`), borrar `21-tesoreria-reparto.png` si queda sin referencia
- Regenerate: `docs/manuales/word/*.docx` con `npm run docs:build`

- [ ] **Step 1:** Reescribir "Sin conciliar" del M1: intro "Acá caen los cobros que entraron por Mercado Pago y el sistema **no pudo atribuir solo**"; corregir la fila "Rechazado por tesorería" de la tabla ("Mercado Pago cobró y tesorería rechazó el asiento por una regla; el motivo exacto está en la auditoría"); explicar la pregunta, las dos tarjetas, la pista del email, el aviso de suscripción, "Cambiar", los botones rápidos del concepto, el descarte como link y la vista Parcial; actualizar la FAQ. Sin HTML ni sintaxis fuera de `docs/manuales/README.md`.
- [ ] **Step 2:** `capture-plan.ts`: `21-tesoreria-resolver` → `/admin/tesoreria/sin-conciliar/{fila}` y una segunda con `?es=ingreso` (si el plan de capturas permite un clic previo, marcar "Alquiler del salón"; si no, la captura del panel vacío alcanza). La fila es la sembrada en local con `scripts/dev/seed-unmatched.ts` y email de un socio de prueba (`SIEMBRA.md` §4); actualizar el id en `SIEMBRA.md` si cambia.
- [ ] **Step 3:** Con el dev server local y los usuarios de prueba: `npm run docs:capture m1 -- --only 21`. Revisar a ojo que ninguna captura muestre datos reales.
- [ ] **Step 4:** `npm run docs:build docs/manuales/usuario/M1-manual-del-operador.md` — Expected: termina sin error.
- [ ] **Step 5:** Mapa 5: la fila de `sin-conciliar/[id]` nombra `resolveView` / `?es=` y los tres componentes.
- [ ] **Step 6: Commit** `docs: operator manual and map for the inbox chooser` y push.

---

### Task 6: Verificación completa (proceso, paso 6)

- [ ] **Step 1:** `npm run lint`, `npx tsc --noEmit`, `npm test` (conteo comparado contra `main` en `C:\git\ciudadela`: debe ser el de main + los nuevos, ninguno menos), `npm run test:integration`, `npm run build`. Salida a la vista.
- [ ] **Step 2:** `git diff --stat origin/main` contra la lista de archivos de este plan; vacío en `src/lib/treasury`, `src/lib/mp`, `prisma`, `actions.ts`, `split-form.tsx` y `sin-conciliar/page.tsx`.
- [ ] **Step 3:** Navegador local (`preview_start`, admin de prueba), sembrando filas con `scripts/dev/seed-unmatched.ts` y, para el resto de los estados, con un script en el scratchpad contra la base LOCAL (`reason = no_subscription`; ingreso registrado y anulado desde la pantalla; reparto parcial anulando una parte; reembolso por SQL local): `ask` con y sin pista, aviso de suscripción, ingreso anulado (tarjeta apagada), cada salida y "Cambiar", agregar dos socios y quitar los dos (queda en el reparto), registrar un ingreso con un botón rápido (va a Otros ingresos), rechazo por concepto corto (el texto queda), descartar, Parcial, Reembolsado, Resuelta, 375 px y modo oscuro; foco por teclado visible en las tarjetas. Capturas de cada uno.
- [ ] **Step 4:** Informe en `.superpowers/sdd/2026-11-29-bandeja-de-que-es/verificacion.md` con cada punto y su resultado real, incluidos los que fallaron.
- [ ] **Step 5:** Revisión de toda la rama (Fable, Alto: la pantalla es de plata aunque no toque el núcleo) y correcciones hasta que quede limpia. Commit y push.
