# Efectivo: "¿Qué vas a cobrar?"

Fecha: 30/11/2026 · Rama: `claude/cash-chooser-57bf2c` · Maqueta:
`docs/mockups/2026-11-30-efectivo-que-vas-a-cobrar.html` · Precedente:
`2026-11-29-bandeja-de-que-es-design.md` (desplegado el 29/11, `2809079`).

## 1. Por qué

Mariano (operador, superadmin), 30/11/2026, sobre `/admin/tesoreria/efectivo`: "solamente
puedo poner el tema del dinero de los asociados, pero me gustaría ver si podemos hacer dos
botones grandes como hicimos con 'Resolver' en /admin/tesoreria/sin-conciliar, es decir, un
paso previo. Donde podamos poner lo de las cuotas de socios y lo de los ingresos no
societarios."

Hoy la pestaña abre directo en el buscador de socio. Lo que no es de un socio —el alquiler
del salón, una rifa— tiene una sola salida: una línea chica al pie que manda a otra pestaña.
El mostrador cobra las dos cosas; la pantalla atiende una.

## 2. Objetivo, no-objetivos, anti-objetivos

- **Objetivo:** la pestaña Efectivo pregunta primero "¿Qué vas a cobrar?" con dos tarjetas
  grandes del mismo peso, sin elegir nada, y recién después muestra el buscador de socio o
  el formulario de ingreso no societario. Las dos tarjetas se ven y se comportan igual que
  las de la bandeja, porque son el mismo componente.
- **No-objetivos:** cambiar cómo se cobra a un socio (formulario, conceptos, recibo, avisos
  del cesante y del eximido) o cómo se registra un ingreso no societario (campos, reglas,
  auditoría, a dónde lleva al terminar).
- **Anti-objetivos:** que un enlace que ya sabe que es un socio (la ficha, la cuenta
  corriente, Exenciones, el link de pago, Recibos vacío, Otros ingresos) tenga que pasar por
  la pregunta; que buscar con el campo vacío devuelva la pantalla a la pregunta; que la
  bandeja cambie de aspecto.

## 3. Restricciones

- **Rediseño de presentación.** No cambian `efectivo/actions.ts`, `otros-ingresos/actions.ts`
  ni `sin-conciliar/[id]/actions.ts` (reciben los mismos campos con los mismos `name`), ni
  nada de `src/lib/treasury`, `src/lib/mp` o `prisma`. Sin migración. La verificación final
  lo audita con `git diff --stat`, y la suite existente pasa sin tocar una aserción.
- La bandeja cambia **sólo por dentro** (§6.2 y §6.3): su marcado renderizado queda igual.
- Shell del panel: `FormMessage`, `EmptyState`, targets ≥44 px, `outline-hidden` +
  `focus-visible:ring-2 focus-visible:ring-ring`, nada atenuado con `opacity` sobre texto.
- UI en es-AR; código en inglés.

## 4. Enfoques considerados

1. **La salida en la URL (`?es=socio|ingreso`) y tarjetas que son `<Link>` — ELEGIDO**
   (acordado con Mariano). El mismo mecanismo que la bandeja: todo se resuelve en el
   servidor, "atrás" vuelve a la pregunta, un enlace directo funciona, sin JavaScript.
2. Estado del cliente. Descartado por lo mismo que en la bandeja: se pierde al recargar y al
   buscar (el buscador es un GET).
3. Que la tarjeta de ingreso lleve a la pestaña Otros ingresos. Descartado por Mariano: el
   ingreso se carga en Efectivo.

## 5. Lo que acordó Mariano (AskUserQuestion, 30/11/2026)

1. **Ingreso no societario:** se carga ahí mismo, en Efectivo, con los siete botones rápidos
   de concepto como en la bandeja. Al registrar lleva a Otros ingresos con el aviso verde de
   siempre ("Ingreso registrado en el ejercicio 2026."): la action no se toca.
2. **Textos:** la pregunta es "¿Qué vas a cobrar?"; las tarjetas, "De un socio" (cubre cuotas
   y aportes, no sólo cuotas) e "Ingreso no societario".
3. **URL y enlaces:** la elección viaja en `?es=`. Los enlaces con `?socio=` siguen yendo
   directo a la ficha corta. Los que hoy llegan sin socio desde un contexto que ya dice que
   es un socio ("Registrar efectivo" de Recibos vacío, "cobrale en Efectivo" de Otros
   ingresos) van directo al buscador (`?es=socio`). Sólo la pestaña abre la pregunta.
4. **Celular:** las dos tarjetas a lo ancho, una debajo de la otra, como la bandeja.
5. **Botones rápidos también en Otros ingresos:** un solo formulario de ingreso para las dos
   pestañas; en Otros ingresos los botones reemplazan al desplegable de sugerencias.
6. **Componente compartido:** las tarjetas y la línea "ya elegido" pasan a un componente que
   usan la bandeja y Efectivo, para que no puedan divergir.

## 6. Diseño

### 6.1 Qué vista corresponde: una función pura

`src/lib/admin/cash-desk.ts` (nuevo, puro, sin Prisma):

```ts
export type CashPath = "socio" | "ingreso";
export type CashDeskView = "ask" | "member" | CashPath;

export const CASH_BASE = "/admin/tesoreria/efectivo";
export const CASH_PATH_LABELS: Record<CashPath, string>; // "De un socio", "Ingreso no societario"

export function parseCashPath(raw: string | undefined): CashPath | null; // estricto, como parseResolvePath
export function cashDeskView(input: { es: string | undefined; socio: number | null; q: string }): CashDeskView;
export function cashHref(opts?: { es?: CashPath; q?: string }): string;
```

Reglas de `cashDeskView`, en orden:

1. `socio` (id entero positivo de `?socio=`) → `member`. Manda sobre todo: es lo que traen
   la ficha, la cuenta corriente, Exenciones y el link de pago.
2. `es` válido → esa salida.
3. `q` no vacío (después de `trim`) → `socio`. Cubre una búsqueda compartida sin `es`.
4. Si no → `ask`. Un `es` inválido cuenta como ausente.

La página resuelve aparte el `?socio=` que no existe: con `member` y sin fila, muestra la
vista `socio` con el aviso de error de hoy ("No encontramos a ese socio…").

`cashHref` arma `CASH_BASE` con `es` y `q` en ese orden; sin opciones devuelve `CASH_BASE`
pelado, que es la pregunta.

### 6.2 Tarjetas compartidas

`src/components/admin/path-choice.tsx` (nuevo, server component) se lleva de
`sin-conciliar/[id]/resolve-chooser.tsx` las piezas de presentación, sin cambiar una clase:

- `PathChoiceCard` — la tarjeta-enlace: ícono, `<h3>` con el título, una línea de qué es,
  contenido extra opcional (la pista del email en la bandeja) y el pie con la consecuencia y
  "Elegir". Todo el bloque es el `<Link>`, `min-h-11`, hover con borde `--primary`, anillo de
  foco. El nombre accesible sale del contenido (sin `aria-label`).
- `PathChoiceCardDisabled` — la tarjeta no elegible de la bandeja (borde punteado, fondo
  apagado, ícono a medias; nunca `opacity` sobre texto), con su texto y su pie.
- `PathChosenLine` — la línea "ya elegido": `<h2>` con el rótulo de entrada ("Este cobro
  es:" / "Estás cobrando:"), el ícono y el nombre de la salida; "Cambiar" afuera del `<h2>`.

`resolve-chooser.tsx` pasa a usarlas y conserva sus exports (`ResolveChooser`,
`ResolveChosenLine`) con las mismas props. Garantía: el HTML que renderizan las dos
funciones de la bandeja es **byte-idéntico** antes y después (se compara en la tarea, no se
supone), y `tests/unmatched-resolve-chooser.test.ts` pasa sin tocarlo. La prueba de fuente de
"nada de `opacity-`" se extiende al archivo compartido.

### 6.3 Campo de concepto compartido

`src/components/admin/income-concept-field.tsx` (nuevo, cliente) se lleva del panel de
ingreso de la bandeja el bloque del concepto: la etiqueta "Concepto" arriba, el grupo de
botones rápidos (`role="group"`, `aria-label="Conceptos frecuentes"`, `aria-pressed` cuando el
campo es exactamente ese texto, relleno `bg-primary` al estar pulsado, un toque escribe el
texto y le da foco al campo), el `Input` de texto libre y el hint `INCOME_CONCEPT_HINT`. Los
botones salen de `INCOME_CONCEPT_SUGGESTIONS`, que no cambia. Recibe el `field("concept")` y
el `setValue` de `useSyncedForm`.

Lo usan:

- el panel de ingreso de la bandeja (`resolve-form.tsx`), que queda igual por fuera;
- `RegisterIncomeForm` (`otros-ingresos/income-forms.tsx`), que deja el `TextField` con
  `<datalist>` del concepto.

### 6.4 El formulario de ingreso, en sus dos pestañas

`RegisterIncomeForm` sigue siendo uno solo, con los mismos `name` (`amount`, `receivedAt`,
`concept`, `note`) y la misma action. Con los botones rápidos, los cuatro campos ya no entran
en una fila; la disposición nueva, de arriba a abajo:

1. **Monto ($)** y **Fecha del ingreso** lado a lado (anchos fijos, se apilan en el celular).
2. **Concepto**: etiqueta, los siete botones, el campo y el hint.
3. **Nota (opcional)**.
4. La línea de siempre ("Se registra un ingreso de $ … No emite recibo ni toca la cuenta de
   ningún socio…"), el error si lo hay y "Registrar el ingreso".

Igual en Efectivo y en Otros ingresos.

### 6.5 La pantalla de Efectivo

Server component nuevo `efectivo/cash-chooser.tsx` con `CashChooser` (la pregunta) y
`CashChosenLine` (la línea), sobre las piezas de §6.2. `page.tsx` decide la vista con
`cashDeskView`:

- **`ask`** — `<h2>` "¿Qué vas a cobrar?" y la línea "Elegí una opción para seguir. Hasta que
  confirmes, no se registra nada." Dos tarjetas en `sm:grid-cols-2` (apiladas debajo de
  `sm`):
  - **De un socio** (ícono `User`): "Cuotas sociales, un aporte voluntario o extraordinario."
    Pie: "Emite recibo". Enlace: `?es=socio`.
  - **Ingreso no societario** (ícono `Building2`, el de la bandeja): "Alquiler del salón, un
    evento, una rifa, una donación: plata de la asociación que no es de ningún socio." Pie:
    "Va a Otros ingresos, sin recibo". Enlace: `?es=ingreso`.
  Sin tercer camino: el mostrador no tiene "descartar".
- **`socio`** — `CashChosenLine` ("Estás cobrando: De un socio · Cambiar"; "Cambiar" lleva a la
  pregunta) y debajo el buscador de hoy, sin cambios de contenido. El formulario GET lleva
  `<input type="hidden" name="es" value="socio">`: buscar con el campo vacío se queda en el
  buscador. Se va la línea del pie "¿Cobraste algo que no es de un socio…? Registralo en Otros
  ingresos.": la pregunta y "Cambiar" la reemplazan.
- **`member`** — la ficha corta y el formulario de cobro, **sin cambios**. Sólo "Elegir otro
  socio" pasa a `?es=socio` (vuelve al buscador, no a la pregunta). Sin línea "Estás
  cobrando": la ficha ya dice a quién.
- **`ingreso`** — `CashChosenLine` ("Estás cobrando: Ingreso no societario · Cambiar") y una
  tarjeta "Registrar un ingreso no societario" con `RegisterIncomeForm` (fecha de hoy en el
  calendario argentino, foco en el monto) y debajo: "Al registrarlo vas a Otros ingresos,
  donde queda en el ejercicio de la fecha que cargaste."

El cálculo de "hoy" en formato `AAAA-MM-DD` (`isoCivilDay`, hoy local de
`otros-ingresos/page.tsx`) se muda a un módulo compartido fuera de `src/lib/treasury` para
que lo usen las dos páginas.

### 6.6 Enlaces que cambian

- `recibos/page.tsx`, "Registrar efectivo" (recibos vacíos) → `?es=socio`.
- `otros-ingresos/page.tsx`, "cobrale en Efectivo" → `?es=socio`.
- `efectivo/page.tsx`, "Elegir otro socio" → `?es=socio`.

Siguen igual: la pestaña (`treasury-tabs.ts`, pelada: abre la pregunta) y los cinco enlaces
con `?socio=` (ficha, acción del socio, cuenta corriente, Exenciones, link de pago).

## 7. Pruebas

- `tests/cash-desk.test.ts` (puro): la tabla entera de `cashDeskView` (socio presente con
  cualquier `es` y `q`; `es` válido, inválido, ausente, con mayúsculas o espacios; `q` vacío,
  con espacios, con texto), `parseCashPath` y `cashHref`.
- `tests/cash-chooser.test.ts`: el marcado de `CashChooser` (pregunta, los dos `href`, títulos,
  pies, ninguna tarjeta pulsada, sin descartar) y de `CashChosenLine` (`<h2>` sin "Cambiar",
  "Cambiar" a `CASH_BASE`); de fuente, que `path-choice.tsx` y `cash-chooser.tsx` no usan
  `opacity-`, y que el buscador de `efectivo/page.tsx` lleva el `es` oculto.
- `tests/income-concept-field.test.ts`: los siete botones en orden, el grupo con nombre, la
  etiqueta apunta al input, `aria-pressed` verdadero sólo en el que coincide exacto.
- Sin tocar una aserción: `unmatched-resolve-chooser`, `unmatched-resolve`,
  `other-income-actions-auth`, `cash-actions-auth`, `exemption-blocks`, `treasury-other-income`.
- Navegador local, con datos inventados: la pregunta; cada tarjeta; "Cambiar"; "atrás" desde
  cada salida; buscar vacío (sigue en el buscador); `?socio=` directo; `?socio=` inexistente;
  "Elegir otro socio"; los dos enlaces de §6.6; registrar un ingreso (llega a Otros ingresos
  con el aviso) y un rechazo (el texto no se borra); los botones rápidos en Otros ingresos;
  la bandeja (pregunta e ingreso) igual que antes; 375 px y modo oscuro.

## 8. Manual y documentación

- M1, "Efectivo": reescrita alrededor de la pregunta (las dos tarjetas, qué hace cada una,
  "Cambiar", que los enlaces desde un socio entran directo). "Otros ingresos": los botones
  rápidos y que también se carga desde Efectivo.
- Capturas (datos inventados): la pregunta; la ficha corta de hoy (`?socio=`); el ingreso
  elegido en Efectivo; Otros ingresos re-capturada con los botones. `npm run docs:build` en el
  mismo commit.
- `docs/mapa/5-tesoreria.md` (fila de `efectivo` y el formulario compartido) y "Prioridad
  actual" de `CLAUDE.md`.

## 9. Lo que queda al constructor

- La API exacta de `PathChoiceCard` (props o `children`), siempre que la bandeja quede
  byte-idéntica.
- El módulo donde vive `isoCivilDay` (fuera de `src/lib/treasury`).
- Los nombres de los archivos de captura, respetando la numeración de
  `scripts/docs/capture-plan.ts`.
