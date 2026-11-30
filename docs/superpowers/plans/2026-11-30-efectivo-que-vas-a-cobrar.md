# Efectivo "¿Qué vas a cobrar?" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La pestaña `/admin/tesoreria/efectivo` pregunta "¿Qué vas a cobrar?" con dos tarjetas ("De un socio" / "Ingreso no societario") antes de mostrar el buscador de socio o el formulario de ingreso no societario.

**Architecture:** Una función pura (`cashDeskView`) decide la vista con `?socio=`, `?es=` y `?q=`. Las tarjetas y la línea "ya elegido" salen de la bandeja a un componente compartido (`path-choice.tsx`) que usan las dos pantallas; el bloque del concepto con botones rápidos sale a `income-concept-field.tsx` y lo usan la bandeja y `RegisterIncomeForm`, que pasa a vivir también en Efectivo. Actions, núcleo y base no se tocan.

**Tech Stack:** Next.js 16 (App Router, `searchParams` como Promise), React 19, TypeScript, Tailwind, shadcn, lucide-react, vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-efectivo-que-vas-a-cobrar-design.md` · Maqueta: `docs/mockups/2026-11-30-efectivo-que-vas-a-cobrar.html` · Precedente: `docs/superpowers/plans/2026-11-29-bandeja-de-que-es.md`.

**Avance:** `C:\git\ciudadela\.superpowers\sdd\2026-11-30-efectivo-que-vas-a-cobrar\progress.md` (fuera de git).

## Global Constraints

- Rediseño de PRESENTACIÓN: `git diff --stat origin/main` vacío en `src/lib/treasury`, `src/lib/mp`, `prisma`, y en `efectivo/actions.ts`, `efectivo/cash-form.tsx`, `otros-ingresos/actions.ts`, `sin-conciliar/[id]/actions.ts`, `sin-conciliar/[id]/split-form.tsx`, `sin-conciliar/[id]/page.tsx`.
- Los `name` de los formularios no cambian (`amount`, `receivedAt`, `concept`, `note`, `rowId`).
- La suite existente pasa sin tocar una aserción. Las pruebas de fuente (mapa 9) no se aflojan.
- La bandeja queda **byte-idéntica** por fuera (Tasks 2 y 3 lo comparan, no lo suponen).
- UI en es-AR con "vos"; código, nombres y commits en inglés.
- Shell: `FormMessage`, `EmptyState`, targets `min-h-11`, todo control con `outline-hidden focus-visible:ring-2 focus-visible:ring-ring`; nunca `opacity` sobre texto.
- Leer `node_modules/next/dist/docs/` si hace falta algo de Next que no esté en el código existente (`AGENTS.md`).
- Datos de prueba inventados; nunca producción.
- Commit y push de la rama después de cada tarea.

## Modelos (docs/proceso-de-trabajo.md; pantallas de tesorería → Extra)

| Task | Código | Revisión |
|------|--------|----------|
| 1 | Sonnet `xhigh` | Opus `xhigh` |
| 2, 3, 4 | Opus `xhigh` | Opus `xhigh` |
| 5 | Sonnet `xhigh` | Opus `xhigh` |
| Rama entera | — | Fable `high` (si no tiene cupo: avisar a la coordinadora antes de reemplazarlo) |

## Review Focus

1. Buscar con el campo vacío deja la pantalla en el buscador, no en la pregunta → Task 1 (`?es=socio` sin `q` da `socio`) y Task 4 (prueba de fuente del `<input type="hidden" name="es" value="socio">`).
2. Un `?socio=` manda sobre `?es=ingreso` (los enlaces de la ficha nunca caen en otra vista) → Task 1.
3. La bandeja no cambia ni un byte de marcado → Tasks 2 y 3 (comparación antes/después anotada en el registro).
4. Un rechazo de la action de ingreso no le borra al operador lo que escribió (campos controlados) → Task 3 y verificación en vivo.
5. `?es=` basura (`foo`, `SOCIO`, ` socio`) cae en la pregunta → Task 1.

---

### Task 1: Módulo puro de la vista y el "hoy" civil

**Files:**
- Create: `src/lib/admin/cash-desk.ts`, `src/lib/admin/iso-civil-day.ts`
- Modify: `src/app/admin/tesoreria/otros-ingresos/page.tsx` (sólo: borrar el `isoCivilDay` local e importarlo)
- Test: `tests/cash-desk.test.ts`

**Interfaces (Produces):**
```ts
// cash-desk.ts — PURO: no importa @/lib/prisma
export type CashPath = "socio" | "ingreso";
export type CashDeskView = "ask" | "member" | CashPath;
export const CASH_BASE = "/admin/tesoreria/efectivo";
export const CASH_PATH_LABELS: Record<CashPath, string>; // socio "De un socio", ingreso "Ingreso no societario"
export function parseCashPath(raw: string | undefined): CashPath | null;
export function cashDeskView(input: { es: string | undefined; socio: number | null; q: string }): CashDeskView;
export function cashHref(opts?: { es?: CashPath; q?: string }): string;

// iso-civil-day.ts
/** "AAAA-MM-DD" del día civil argentino (de `civilDayOf`, que devuelve el mediodía UTC). */
export function isoCivilDay(at?: Date): string;
```

- [ ] **Step 1: Failing tests.** `parseCashPath`: `"socio"|"ingreso"` → igual; `undefined`, `""`, `"foo"`, `"SOCIO"`, `" socio"`, `"socios"` → `null`. `cashDeskView` con `it.each`: `socio: 5` con `es` `undefined`/`"ingreso"`/`"socio"`/`"foo"` y `q` `""`/`"ana"` → `"member"`; `socio: null` + `es: "socio"` + `q: ""` → `"socio"`; `+ es: "ingreso"` + `q: "ana"` → `"ingreso"` (es manda sobre q); `es: undefined` + `q: "ana"` → `"socio"`; `q: "   "` → `"ask"`; `es: "foo"` + `q: ""` → `"ask"`; todo vacío → `"ask"`. `cashHref()` → `"/admin/tesoreria/efectivo"`; `{es:"socio"}` → `"…/efectivo?es=socio"`; `{es:"socio", q:"Pérez Ana"}` → `"…?es=socio&q=P%C3%A9rez+Ana"` (URLSearchParams); `{q:""}` → base pelada. `isoCivilDay(new Date("2026-12-01T02:30:00Z"))` → `"2026-11-30"` (23:30 AR); `isoCivilDay(new Date("2026-12-01T03:30:00Z"))` → `"2026-12-01"`.
- [ ] **Step 2:** Run `npx vitest run tests/cash-desk.test.ts` → FAIL (módulo no existe).
- [ ] **Step 3: Implement.** Reglas en el orden de la spec §6.1. Cabecera con el porqué (como `unmatched-resolve.ts`). `isoCivilDay` = `civilDayOf(at).toISOString().slice(0, 10)` importando `civilDayOf` de `@/lib/treasury/periods` (importar no modifica). `otros-ingresos/page.tsx` importa `isoCivilDay` de `@/lib/admin/iso-civil-day` y borra la función local con su comentario (el comentario se muda al módulo).
- [ ] **Step 4:** Run the test → PASS; `npx tsc --noEmit` limpio.
- [ ] **Step 5:** Commit `feat(cash): pure cash-desk view module and shared civil-day helper`, push.

### Task 2: Tarjetas compartidas (`path-choice.tsx`)

**Files:**
- Create: `src/components/admin/path-choice.tsx`
- Modify: `src/app/admin/tesoreria/sin-conciliar/[id]/resolve-chooser.tsx`
- Test: `tests/path-choice.test.ts`

**Interfaces (Produces), server components, sin `"use client"`:**
```ts
export function PathChoiceCard(props: {
  href: string; icon: LucideIcon; title: string; description: React.ReactNode;
  foot: React.ReactNode; children?: React.ReactNode; // children: extra entre descripción y pie (la pista del email)
}): JSX.Element;
export function PathChoiceCardDisabled(props: {
  icon: LucideIcon; title: string; description: React.ReactNode; foot: React.ReactNode;
}): JSX.Element;
export function PathChosenLine(props: {
  lead: string; icon: LucideIcon; label: string; changeHref: string;
}): JSX.Element;
```
La API exacta queda al constructor (spec §9) mientras el marcado de la bandeja no cambie.

- [ ] **Step 1: Golden antes de tocar nada.** Script temporal en el scratchpad (no se commitea) que con `renderToStaticMarkup` guarda el HTML de `ResolveChooser` en los cuatro casos de `tests/unmatched-resolve-chooser.test.ts` (base, `payerMatches: 1` y `2`, `unlinkedSubscription`, `voidedIncomeId: 41`) y de `ResolveChosenLine` con las tres salidas. Correrlo con `npx tsx` y guardar la salida.
- [ ] **Step 2: Failing test** `tests/path-choice.test.ts`: `PathChoiceCard` renderiza un `<a href>` con el `<h3>` del título, la descripción, el pie y "Elegir", sin `aria-label`; con `children` los pone entre descripción y pie; `PathChoiceCardDisabled` no tiene `<a>` y no dice "Elegir"; `PathChosenLine` tiene un `<h2>` con `lead` y `label` y sin "Cambiar", y el enlace "Cambiar" a `changeHref`. De fuente: `path-choice.tsx` no contiene `opacity-`.
- [ ] **Step 3:** Mover `FOCUS`, `CARD`, `CARD_LINK`, `CARD_DISABLED`, `ICON_BOX`, `CardFoot` y el cuerpo de la tarjeta y de la línea a `path-choice.tsx`; `ResolveChooser` y `ResolveChosenLine` conservan exports y props y pasan a componer las piezas. El enlace "Ver ese ingreso" de la tarjeta deshabilitada va en su `foot`.
- [ ] **Step 4:** Repetir el script del Step 1 y comparar: **byte-idéntico** en los siete casos (anotar el resultado en el registro). `npx vitest run tests/path-choice.test.ts tests/unmatched-resolve-chooser.test.ts tests/unmatched-resolve.test.ts` → PASS sin tocar las dos últimas.
- [ ] **Step 5:** Commit `refactor(admin): shared path-choice cards for the inbox and the cash desk`, push.

### Task 3: Campo de concepto compartido y el formulario de ingreso

**Files:**
- Create: `src/components/admin/income-concept-field.tsx` (`"use client"`)
- Modify: `src/app/admin/tesoreria/sin-conciliar/[id]/resolve-form.tsx`, `src/app/admin/tesoreria/otros-ingresos/income-forms.tsx`
- Test: `tests/income-concept-field.test.ts`

**Interfaces (Produces):**
```ts
export function IncomeConceptField(props: {
  field: FieldBinding;                  // field("concept") de useSyncedForm
  onPick: (concept: string) => void;    // setValue("concept", s)
  inputClassName?: string;              // "max-w-md" en los dos usos
  placeholder?: string;
}): JSX.Element;
```
Marcado: el mismo bloque de hoy de `resolve-form.tsx` (`div.space-y-2` > `Label htmlFor` "Concepto" > `div role="group" aria-label="Conceptos frecuentes"` con los botones de `INCOME_CONCEPT_SUGGESTIONS` > `Input` > `p` con `INCOME_CONCEPT_HINT`). `aria-pressed` = `field.value === s`; el clic llama `onPick(s)` y enfoca `field.id`.

- [ ] **Step 1: Golden de la bandeja.** Como en Task 2: HTML de `OtherIncomeForm` (`rowId: 7, amount: 20000, paidAt: "07/10/2026", voidedIncomeId: null`) antes del cambio. Si `useActionState` no renderiza con `renderToStaticMarkup`, comparar en el navegador el `outerHTML` del panel (`/admin/tesoreria/sin-conciliar/{id}?es=ingreso`) antes y después; anotar cuál se usó.
- [ ] **Step 2: Failing test** `tests/income-concept-field.test.ts` (render con un `field` fijo): siete botones `type="button"` en el orden de la constante; grupo con `aria-label="Conceptos frecuentes"`; el `<label for>` apunta al `id` del input; con `value: "Donación"` sólo ese botón tiene `aria-pressed="true"`; con `"Donación extra"` ninguno; el hint está.
- [ ] **Step 3:** Extraer el bloque a `IncomeConceptField`; `IncomeFormPanel` lo usa con el mismo `placeholder` ("Alquiler del salón, rifa, evento…") y `inputClassName="max-w-md"`. Comparar contra el golden del Step 1: byte-idéntico.
- [ ] **Step 4:** `RegisterIncomeForm`: toma `setValue` de `useSyncedForm`; disposición nueva (spec §6.4): fila 1 `grid gap-4 sm:grid-cols-[11rem_12rem]` con Monto y Fecha (los mismos `TextField`, hint de la fecha incluido); fila 2 `IncomeConceptField` (placeholder "Alquiler del salón", `inputClassName="max-w-md"`); fila 3 Nota (`TextField`, `className="max-w-md"`); después la línea del total, el error y el botón, sin cambios. Se va el `TextField` del concepto con `options`. Reescribir el comentario de "Los cuatro campos en una fila" con el porqué nuevo.
- [ ] **Step 5:** `npx vitest run tests/income-concept-field.test.ts tests/other-income-actions-auth.test.ts tests/unmatched-resolve-chooser.test.ts tests/treasury-other-income*.test.ts` → PASS; `npx tsc --noEmit`; `npm run lint`.
- [ ] **Step 6:** Commit `feat(income): shared quick-concept field in the inbox and in the income form`, push.

### Task 4: La pantalla de Efectivo

**Files:**
- Create: `src/app/admin/tesoreria/efectivo/cash-chooser.tsx` (server component)
- Modify: `src/app/admin/tesoreria/efectivo/page.tsx`, `src/app/admin/tesoreria/recibos/page.tsx` (sólo el `href` de "Registrar efectivo"), `src/app/admin/tesoreria/otros-ingresos/page.tsx` (sólo el `href` de "cobrale en Efectivo")
- Test: `tests/cash-chooser.test.ts`

**Interfaces (Produces):**
```ts
export function CashChooser(): JSX.Element;                 // la pregunta y las dos tarjetas
export function CashChosenLine(props: { path: CashPath }): JSX.Element; // "Estás cobrando: … · Cambiar"
```

- [ ] **Step 1: Failing tests** `tests/cash-chooser.test.ts`:
  - `CashChooser`: `<h2>` "¿Qué vas a cobrar?"; "Hasta que confirmes, no se registra nada."; `href="/admin/tesoreria/efectivo?es=socio"` y `?es=ingreso`; títulos "De un socio" e "Ingreso no societario" (de `CASH_PATH_LABELS`); descripciones y pies de la spec §6.5 ("Emite recibo", "Va a Otros ingresos, sin recibo"); exactamente dos "Elegir"; sin `aria-pressed` ni "Descartar".
  - `CashChosenLine`: `<h2>` con "Estás cobrando:" y el rótulo, sin "Cambiar"; "Cambiar" con `href="/admin/tesoreria/efectivo"`.
  - De fuente: `cash-chooser.tsx` sin `opacity-`; `efectivo/page.tsx` contiene `name="es"` con `value="socio"` en el formulario GET, usa `cashDeskView`, y "Elegir otro socio" apunta a `cashHref({ es: "socio" })` (o el literal `?es=socio`); ya no contiene "¿Cobraste algo que no es de un socio"; `recibos/page.tsx` y `otros-ingresos/page.tsx` enlazan a Efectivo con `?es=socio`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** `cash-chooser.tsx` con `PathChoiceCard`/`PathChosenLine` (íconos `User` y `Building2`), grilla `grid gap-3 sm:grid-cols-2`, cabecera como `ResolveChooser`.
- [ ] **Step 4:** `page.tsx`: leer `es`, `q`, `socio`; `view = cashDeskView(...)`; `member` sólo se busca si `view === "member"`, `searchMembers` sólo si `view === "socio"`. Si `view === "member"` y no hay fila → renderizar la vista `socio` con el `FormMessage` de error de hoy. Vistas según spec §6.5: `ask` → `<CashChooser />`; `socio` → `CashChosenLine` + buscador de hoy con el hidden `es` (autoFocus se mantiene), sin la línea del pie; `member` → sin cambios salvo "Elegir otro socio"; `ingreso` → `CashChosenLine` + `Card` "Registrar un ingreso no societario" con `<RegisterIncomeForm today={isoCivilDay()} autoFocus />` y la línea "Al registrarlo vas a Otros ingresos, donde queda en el ejercicio de la fecha que cargaste." (`text-sm text-muted-foreground`). Actualizar el comentario de cabecera (cuatro vistas). `RegisterIncomeForm` se importa de `../otros-ingresos/income-forms`.
- [ ] **Step 5:** Cambiar los dos `href` de recibos y otros-ingresos a `/admin/tesoreria/efectivo?es=socio`.
- [ ] **Step 6:** Tests del archivo + `tests/cash-actions-auth.test.ts tests/exemption-blocks.test.ts` → PASS; `npx tsc --noEmit`; `npm run lint`.
- [ ] **Step 7:** Verificación rápida en el navegador local (dev server con `npm --prefix`): pregunta, cada tarjeta, Cambiar, buscar vacío, `?socio=` de un socio de prueba, `?socio=999999`. Capturas a la carpeta del registro.
- [ ] **Step 8:** Commit `feat(cash): cash desk asks what you are collecting before the member search or the income form`, push.

### Task 5: Manual, mapa y CLAUDE.md

**Files:**
- Modify: `docs/manuales/usuario/M1-manual-del-operador.md`, `scripts/docs/capture-plan.ts`, `docs/manuales/img/m1/*` (capturas), `docs/manuales/word/*` (regenerado), `docs/mapa/5-tesoreria.md`, `CLAUDE.md`

- [ ] **Step 1:** `capture-plan.ts`: `18-tesoreria-efectivo` pasa a la pregunta (`/admin/tesoreria/efectivo`); nueva `18b-tesoreria-efectivo-socio` con la URL de hoy (`?socio=678`); nueva `18c-tesoreria-efectivo-ingreso` (`?es=ingreso`, `prepare` que toca "Alquiler del salón" y escribe un monto inventado); `23-tesoreria-otros-ingresos` se re-captura. Mismo formato que las entradas vecinas.
- [ ] **Step 2:** Capturas con `npm run docs:capture` contra la base local con la siembra de `docs/manuales/img/SIEMBRA.md` (datos inventados). Mirar cada imagen antes de seguir.
- [ ] **Step 3:** M1 "Efectivo" reescrita alrededor de la pregunta (las dos tarjetas y qué hace cada una, "Cambiar", que los enlaces desde un socio entran directo, el ingreso cargado desde acá va a Otros ingresos); los pasos del cobro a un socio quedan como hoy, bajo su propia captura. "Otros ingresos": botones rápidos y que también se carga desde Efectivo.
- [ ] **Step 4:** `npm run docs:build` y revisar que el Word de M1 se regeneró.
- [ ] **Step 5:** `docs/mapa/5-tesoreria.md`: fila de `efectivo` (vistas `?es=`, `cash-desk.ts`), `otros-ingresos` (formulario compartido), y los componentes compartidos nuevos; `CLAUDE.md` "Prioridad actual": párrafo de esta feature (rama, spec, "rediseño de presentación, sin migración"), redactado como "lista para unir" hasta el despliegue.
- [ ] **Step 6:** Commit `docs: operator manual, map and CLAUDE.md for the cash desk chooser`, push.

### Task 6: Verificación completa

- [ ] Revisión de toda la rama con Fable `high` (sin hallazgos abiertos).
- [ ] `npm run lint`, `npx tsc --noEmit`, `npm test` (conteo contra `main`: el de `main` se mide en esta misma carpeta antes de unir), `npm run test:integration`, `npm run build`, con la salida a la vista.
- [ ] `git diff --stat origin/main`: contra la lista de archivos de este plan, y vacío en `src/lib/treasury`, `src/lib/mp`, `prisma` y los archivos de Global Constraints.
- [ ] Navegador local, con datos inventados: todo lo de la spec §7 (pregunta; cada tarjeta; Cambiar; atrás; buscar vacío; `?socio=`; `?socio=` inexistente; Elegir otro socio; los dos enlaces de §6.6; registrar un ingreso llega a Otros ingresos con el aviso; un rechazo no borra lo escrito; botones en Otros ingresos; bandeja igual; 375 px; modo oscuro).
- [ ] Informe en `C:\git\ciudadela\.superpowers\sdd\2026-11-30-efectivo-que-vas-a-cobrar\verificacion.md` con cada punto y su resultado real, incluidos los que fallaron.
