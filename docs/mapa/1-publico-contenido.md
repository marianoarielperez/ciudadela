# Mapa 1 — Sitio público y contenido

Relevado sobre `main` @ `09f8560` (solo lectura). El mapa orienta; el código manda. Todo lo de abajo se leyó en el código; lo que dice "docs/CLAUDE.md" y el código contradice está en la sección "Diferencias".

## 1. Qué cubre

- `src/app/(public)/` salvo `asociate`, `reempadronate`, `reportes`, `ingresar`, `acceso`, `verificar` (otros mapas): `layout.tsx`, `not-found.tsx`, `page.tsx` (home), `noticias/` (`page.tsx`, `[slug]/page.tsx`), `actividades/` (`page.tsx`, `activity-card.tsx`, `day-tabs.tsx`), `ubicacion/` (`page.tsx`, `map-config.ts`, `sede-map.tsx`, `sede-map-loader.tsx`).
- Raíz de `src/app/`: `layout.tsx`, `globals.css`, `robots.ts`, `sitemap.ts`, `error.tsx`, `not-found.tsx`, `redirigir/page.tsx`, `icon.png`, `apple-icon.png`, `favicon.ico`, `opengraph-image.jpg`.
- Admin de contenido: `src/app/admin/noticias/`, `src/app/admin/actividades/`, `src/app/admin/documentos/` (cada uno con `actions.ts`, form cliente, `page.tsx`, `nueva|nuevo/page.tsx`, `[id]/page.tsx`; documentos suma `documentos-tabs.tsx`).
- Dominio: `src/lib/news/`, `src/lib/activities/`, `src/lib/institutional-documents/`, `src/lib/documents/` (OJO: es el store de DNIs/anexos de solicitudes y re-empadronamiento, NO de documentos institucionales), `src/lib/{site,public-nav,cache-tags,format,dates,forms,utils}.ts`, `src/lib/ui/section-tabs.ts`. Cercanos fuera de mi lista pero que tocás con el contenido: `src/lib/admin/{status-badges,documentos-tabs,nav,dashboard-cards,field-styles}.ts`.
- `src/components/` entero: `ui/` (shadcn), `admin/` (PageHeader, FormMessage, EmptyState, tabs, synced-fields, etc.), `public/` (SiteHeader/Footer/Nav, NewsCard, Callout, TurnstileWidget), `mi/` (MemberCard, MiTabs, ReportCard, solicitudes-tabs), `map/brand-pin.ts`.
- API de contenido: `src/app/api/imagenes/noticias/[name]/route.ts` (público), `src/app/api/admin/documentos/[id]/route.ts` (admin). La hermana `src/app/api/mi/documentos/[id]/route.ts` (socio) comparte el módulo `institutional-documents`; la pantalla `/mi/documentos` es de otro mapa.
- `public/logo-header.png` (único archivo de `public/`), `assets/` (`logo.png`, `logo-negativo.png`, `hero.jpg`, `hero-2.jpg` [sin trackear], `hero-3.jpg`, `hero-nuevo.jpg`), `scripts/generate-assets.ts`. Hay además `scripts/import-estatuto.ts` (importa el estatuto como `InstitutionalDocument`).

NO existe ninguna pantalla pública de documentos institucionales: los PDF solo se ven logueado (`/mi/documentos`, `/api/mi/documentos/[id]`) o desde el admin.

## 2. Rutas y pantallas

Nav pública = `PUBLIC_NAV_LINKS` (`src/lib/public-nav.ts`): `/`, `/noticias`, `/actividades`, `/ubicacion`, `/reportes`. `tests/public-nav.test.ts` exige un `page.tsx` bajo `(public)` por cada href.

| URL | Archivo | Datos | Render | Guarda |
|---|---|---|---|---|
| `/` | `(public)/page.tsx` | `getAsociateActive`, `getActiveReregistration` (ambas `@/lib/config`, tag `config`), `getLatestNews(3)` (tag `news`); hero = `assets/hero-3.jpg` (import estático → `next/image` blur) | Sin `dynamic`: **estática/ISR**, se rehace solo cuando se invalida `news` o `config`. Build necesita DB | Pública |
| `/noticias` | `noticias/page.tsx` | `resolvePublishedNewsPage` + `getPublishedNewsPage` (tag `news`), `?pagina=` | Dinámica de hecho (espera `searchParams`); datos cacheados. **Redirige** (`redirect`) si la URL no es la canónica de la página resuelta (`?pagina=abc`, `=1`, `=999`) | Pública |
| `/noticias/[slug]` | `noticias/[slug]/page.tsx` | `getNewsBySlug` (existencia sin caché → fila cacheada). Cuerpo con `dangerouslySetInnerHTML` (ya sanitizado al guardar). `generateMetadata` repite `siteName`/`locale` y fuerza `og:image` (portada o `/opengraph-image.jpg`) | Dinámica con datos cacheados; `notFound()` si no existe o es borrador | Pública |
| `/actividades` | `actividades/page.tsx` | `getActivityYears`, `getActivitiesForYear(year)` (tag `activities`), `?anio=` | `export const dynamic = "force-dynamic"` (depende del día/año AR). Redirige a la canónica del año (`resolveActivitiesYear.isCanonical`). Escritorio: columnas por día visible; celular: `DayTabs` (client) | Pública |
| `/ubicacion` | `ubicacion/page.tsx` | `getContactInfo()` (tag `config`: teléfono/email de `configuration`), `SITE` (dirección, lat/lng, salones, fechas), `ROOM_META` (íconos). Mapa Leaflet cliente vía `sede-map-loader.tsx` (`dynamic ssr:false`), tiles IGN con fallback OSM, contorno del barrio de `@/lib/reports/boundary` | Estática (metadata const + JSON-LD `Place`); se invalida con `config` | Pública |
| `/sitemap.xml` | `sitemap.ts` | 5 URLs fijas + `newsQueries.publishedForSitemap()` (directo, SIN caché, tope 5000) | `force-dynamic` a propósito | Pública |
| `/robots.txt` | `robots.ts` | allow `/` y `/api/imagenes/`; disallow `/admin /mi /api /ingresar /verificar /acceso /asociate/retomar /reempadronate/retomar /reportes/nuevo /redirigir` | Estática | — |
| `/redirigir` | `redirigir/page.tsx` | `auth()`: sin sesión → `/ingresar`; superadmin/admin → `/admin`; socio → `/mi`; si no `/` | Dinámica | Sesión |
| 404 / error | `app/not-found.tsx` + `app/error.tsx` montan `SiteHeader`+`SiteFooter` a mano (están fuera del layout `(public)`); `(public)/not-found.tsx` NO los monta (ya los pone el layout) | | | |
| `GET /api/imagenes/noticias/[name]` | `api/imagenes/noticias/[name]/route.ts` | `isValidNewsImageName` (única defensa contra path traversal) → `readFile(UPLOADS_DIR/news/<name>)`; `Cache-Control: public, max-age=31536000, immutable` | **Público sin auth** (excepción documentada) | — |
| `GET /api/admin/documentos/[id]` | `api/admin/documentos/[id]/route.ts` | `loadInstitutionalDocFile` → `institutionalDocResponse` | `requireAdmin()` primero (403 sin sesión, antes de tocar la base); 404 opaco para id inválido / fila ausente / fileName inválido / archivo faltante; **sin auditoría por vista** | admin |
| `/admin/noticias` (lista, `nueva`, `[id]`) | `admin/noticias/*` | `newsQueries.allForAdmin()` (sin caché), edición lee `prisma.news` directo | `force-dynamic` (lista y `[id]`; `nueva` no lo declara pero no consulta) | proxy `/admin/:path*` + layout + `requireAdmin()` en cada action |
| `/admin/actividades` (lista con `?year=`, `nueva`, `[id]`) | `admin/actividades/*` | `activitiesQueries.allForAdmin(year?)` | `force-dynamic` | idem |
| `/admin/documentos` (`?tab=normas|memorias|balances|otros`, `?anio=`), `nuevo`, `[id]` | `admin/documentos/*` | `prisma.institutionalDocument.findMany` directo (include uploadedBy); franja `StatusStrip` (norma vigente, última memoria/balance, total); 4 paneles armados en el servidor, Radix `DocumentosTabs` decide cuál se ve | `force-dynamic` | idem |

Sin `proxy.ts` para lo público: el matcher es solo `["/admin/:path*", "/mi/:path*"]` (`src/proxy.ts`). Las server actions NO pasan por el proxy ni por el layout: cada action abre con `requireAdmin()`.

### Home: lógica a conservar
`showAsociate = asociateActive && reregistration === null`. Con re-empadronamiento corriendo: botón REEMPADRONATE primero, ASOCIATE reemplazado por aviso + "ASOCIATE" inerte (`<span>` con `sr-only`). La guarda real vive en `createApplicationAction` (otro mapa) y lee SIN caché; acá es display. El texto "hasta el DD/MM/AAAA" viene ya formateado desde `getActiveReregistration` (si vence el plazo sin cambiar de estado, la página cacheada sigue citando la fecha hasta la próxima invalidación del tag `config`).

## 3. Módulos de dominio

### `src/lib/news/`
- `schema.ts`: `newsFormSchema` (title ≤160, slug `^[a-z0-9-]*$` ≤180 opcional, body 1..50.000 chars Y ≤60.000 bytes UTF-8 porque la columna es `TEXT`, `removeCover:"on"`). `NEWS_BODY_MAX_BYTES`, `NEWS_BODY_TOO_LONG`, `newsBodyByteLength`.
- `sanitize.ts`: `sanitizeNewsBody` (allowlist `p br strong em u a ul ol li h2 h3`, `a[href,rel]`, esquemas `http https mailto tel`, sin protocol-relative, `rel="noopener noreferrer"` forzado), `newsBodyIsEmpty`, `newsPlainText(html, 160)` (agrega espacio en cada fin de bloque, corta por puntos de código). **El render público confía en que todo lo persistido pasó por `sanitizeNewsBody`.**
- `slug.ts`: `normalizeSlugInput` (tecla a tecla, no recorta guiones), `slugify` (fallback `"noticia"`). La unicidad es el UNIQUE de la base (P2002).
- `images.ts` (importa `node:fs`; NO desde client): `uploadsDir()` (`UPLOADS_DIR` o `./uploads`; **lo reusan** `documents/storage.ts`, `institutional-documents/storage.ts`, `reports/storage.ts`), `newsImagesDir()`, `sniffImageExt` (magic bytes jpg/png/webp), `saveNewsCover` (≤5 MB medido dos veces; guarda `uuid.ext` TAL CUAL: sin re-codificar, a diferencia de Reportes → conserva EXIF), `deleteNewsCover` (ENOENT no es error). Re-exporta `isValidNewsImageName`, `newsImageUrl`.
- `image-url.ts` (puro, client-safe): `isValidNewsImageName` (regex `uuid.(jpg|png|webp)` anclada), `newsImageUrl(name)` → `/api/imagenes/noticias/<enc>`. `tests/news-images.test.ts` fija por fuente que no importe nada de servidor.
- `query.ts`: `makeNewsQueries(db)` (DB inyectada) → `latest(count)` (clamp 1..50), `publishedMeta`, `publishedPage(page)`, `publishedSlugExists`, `bySlug`, `publishedForSitemap`, `allForAdmin`. DTOs planos con fechas ISO (por `unstable_cache`/JSON). `publishedWhere = {status:"published", publishedAt:{not:null}}` es la invariante pública. Singletons cacheados (tag `news`): `getLatestNews`, `getPublishedNewsPage`, `getNewsBySlug` (filtro de forma `^[a-z0-9-]{1,180}$` + existencia SIN caché + recién entonces la caché: acota entradas en `.next/cache`), `resolvePublishedNewsPage` (acota la página ANTES de la clave de caché). `newsQueries` = singleton sin caché (admin y sitemap).
- `labels.ts`: `NEWS_STATUS_LABELS`.
- **Único escritor de `news`**: `src/app/admin/noticias/actions.ts` (create/update/publish/unpublish/delete). `publishedAt` se fija la primera vez y no se pisa. Orden de efectos que hay que respetar: portada nueva a disco → write DB → `audit()` → (recién ahí) borrar portada vieja → `updateTag(CACHE_TAGS.news)` → `redirect`. Borrados de archivo SIEMPRE `deleteCoverBestEffort` (no tumban el flujo). `audit` va fuera del `try` que limpia la portada.

### `src/lib/activities/`
- `rules.ts` (dominio puro): `WEEKDAYS` (lunes–sábado: 1..6; **sin domingo**), `RoomKey = keyof SITE.rooms`, `ROOM_KEYS` (orden estable de desempate), `ROOM_LABELS`, `ROOM_CAPACITY` (aulas=3, resto 1), `parseWeekdays`, `timeToMinutes`/`minutesToTime`, `findScheduleConflict` (solape estricto, borde compartido válido; capacidad N por barrido; `?? 1` si el espacio no está en la tabla), `buildWeeklyGrid` (defiende contra `room`/`weekdays` corruptos con `Object.hasOwn` y rango 1..6), `buildDailyAgenda` (día primero), `initialAgendaDay` (legacy, queda con sus tests).
- `presentation.ts` (solo página pública): `visibleAgendaDays` (un día sin actividades no se dibuja), `initialVisibleDay` (hoy o el próximo visible, cíclico), `weekSpanLabel`, `agendaSummary` (cuenta por id; delega espacios en `visibleRooms`), `visibleRooms`.
- `year-param.ts`: `resolveActivitiesYear(param, years, current)` → `{year, fallback, canonicalHref, isCanonical}`, `activitiesYearHref`. Re-exporta `currentYearAR`, `currentWeekdayAR`, `fallbackYear` de `@/lib/dates`.
- `room-meta.ts` (TSX-ish, importa lucide; NO es puro): `ROOM_META[room] = {icon, cardBorder, cardBg, timeText, roomText}`. **Los íconos los reusa `/ubicacion`** ("La sede por dentro"); los colores solo `ActivityCard` y la leyenda. Contrastes medidos en el comentario del archivo (el par Vidriado 4,52:1 es el más justo).
- `query.ts`: `makeActivityQueries(db)` → `forYear` (activas), `years` (distinct, desc, solo activas), `allForAdmin(year?)`. `toSlot` tolera `weekdays` no-array. Cacheadas (tag `activities`): `getActivitiesForYear`, `getActivityYears`.
- **Único escritor de `activities`**: `admin/actividades/actions.ts`. `validateActivity` hace: zod → `parseWeekdays` → `start < end` (ANTES del chequeo de solape, es la guarda) → si `active`, `findScheduleConflict` contra `allForAdmin(year)`. **Una actividad oculta (`active=false`) no ocupa el espacio y no se valida contra nadie.** El check de solape + insert NO es atómico (sin mutex ni transacción): dos altas simultáneas pueden pisarse. El mensaje "Las N aulas…" tiene "aulas" escrito a mano (ver nota en `rules.ts`). Cada action termina en `updateTag(CACHE_TAGS.activities)` + `redirect("/admin/actividades")`.

### `src/lib/institutional-documents/`
- `doc-name.ts` (puro): `isValidInstitutionalDocFileName` (`uuid.pdf`).
- `rules.ts` (puro): `DOCUMENT_TYPE_LABELS`, `requiresYear` (memoria y balance), `prepareDocumentInput` (título derivado "Memoria 2025"; `yearKey = "tipo:año"` solo para memoria/balance; `featured` solo si `norm`), `duplicateYearMessage`, `pdfDownloadName` (usa `slugify`).
- `schema.ts`: `documentFormSchema` (type enum, title ≤160, description ≤200, year 1900..2100, featured `"on"`).
- `storage.ts` (`node:fs`): `institutionalDocsDir()` = `UPLOADS_DIR/institucional`, `sniffPdf` (`%PDF-`), `saveInstitutionalDocument` (≤10 MB doble medición; devuelve `{fileName,size}`), `deleteInstitutionalDocument`.
- `file-load.ts` (Prisma + fs): `loadInstitutionalDocFile(id)` → `{bytes,title}|null`. UNA función para `/api/admin/documentos/[id]` y `/api/mi/documentos/[id]`: parseo de id con `isSafeInteger`, `findUnique`, revalida fileName, `readFile`; si la fila está y el archivo no, `console.error` con id y código (no ruta).
- `response.ts` (**debe quedar sin un solo import**; `tests/institutional-documents-routes.test.ts` lo fija por fuente): `institutionalDocResponse`, `INSTITUTIONAL_DOC_NOT_FOUND`, `INSTITUTIONAL_DOC_CSP` (`default-src 'none'; sandbox; frame-ancestors 'none'`), cabeceras `inline`, `no-store, private`, `nosniff`.
- **Único escritor de `institutional_documents`**: `admin/documentos/actions.ts` (create/update/delete) + `scripts/import-estatuto.ts` (alta puntual). Invariantes: tipo inmutable al editar (manda la fila); unicidad anual por `yearKey` UNIQUE (P2002 vía `isUniqueViolation` de `@/lib/treasury/unique-violation`, no por `meta.target`); "una sola norma vigente" (`featured`) por `$transaction` que apaga la anterior — NO es un unique, la carrera de dos altas simultáneas queda documentada como inalcanzable; archivo nuevo → write DB → audit → borrar el viejo; delete: fila → audit → archivo. Acciones auditadas `institutional_document_create|update|delete`. **No llaman `updateTag`/`revalidatePath`**: `/mi/documentos` es `force-dynamic`.
- **Cruce de CSP**: la CSP de las dos rutas debe estar repetida en `next.config.ts` (entradas `/api/mi/documentos/:id` y `/api/admin/documentos/:id`) porque la cabecera global pisa a la del handler; el test compara ambas.

### `src/lib/documents/storage.ts` (otra cosa)
Store de documentos PERSONALES (DNI/anexos de solicitudes y presentaciones de re-empadronamiento): `sniffDocument`, `makeDocumentStore(db)` (`saveApplicationDocument`, `savePresentationDocument`, `readDocumentFile`), singleton `documentStore`. Guarda tal cual (sin sharp; deuda anotada en docs/08). Reemplaza el doc previo del mismo tipo (best-effort) salvo `annex`. Lo usan los mapas de ASOCIATE/Re-empadronamiento.

### Utilidades transversales
- `site.ts`: `SITE` (nombre, dirección, lat/lng, fundación, personería, `rooms`, `social`) — **`SITE.rooms` es la fuente de `RoomKey`**; `siteBaseUrl()` (lee `AUTH_URL`; en `NODE_ENV=production` **rompe el build** si falta o es localhost, salvo `ALLOW_LOCALHOST_BASE_URL=1`).
- `public-nav.ts`: tuplas `[href,label]`, puro, client-safe (header, footer, test).
- `cache-tags.ts`: `CACHE_TAGS = {news, activities, config}`.
- `format.ts`: `formatDateAR`, `formatDateTimeAR`, `formatRelativeAgo(from, now)`, `formatBytes`, `formatARS` (normaliza NBSP/U+202F a espacio). `dates.ts`: `civilDateUtc` (mediodía UTC), `excelDateToCivilUtc`, `parseCivilDate`, `currentYearAR`, `currentWeekdayAR`, `fallbackYear`. `forms.ts`: `parseForm(schema, formData)` → `{ok,data}|{ok:false,error,field?}`: trimea, `""`→`undefined` solo si el campo es opcional (si es requerido deja `""` para que salte el mensaje del schema), **ignora los `File`**. `utils.ts`: `cn`.
- `ui/section-tabs.ts`: ver §5.

## 4. Tablas de Prisma que toca

| Tabla | Lee | Escribe |
|---|---|---|
| `news` | sitio público (vía caché), sitemap, admin | solo `admin/noticias/actions.ts` |
| `activities` | sitio público (vía caché), admin | solo `admin/actividades/actions.ts` (enum `Room`; `weekdays` JSON; `year` SmallInt) |
| `institutional_documents` | admin, `/mi/documentos`, rutas PDF | solo `admin/documentos/actions.ts` + `scripts/import-estatuto.ts` |
| tabla de auditoría (vía `audit()`, `@/lib/audit`) | — | las tres actions: `news_*`, `activity_*`, `institutional_document_*` |
| `configuration` (vía `@/lib/config`) | home y ubicación (display) | — (escribe `/admin/configuracion`) |
| `users` (FK `authorId`/`uploadedById`, `onDelete: SetNull`) | nombre del autor/subidor | — |

Filesystem: `UPLOADS_DIR/news/` (portadas, públicas), `UPLOADS_DIR/institucional/` (PDF, autenticados). Ambos cubiertos por el backup nocturno (`/etc/sigev/backup.sh`, copia de `deploy/backup/sigev-backup.sh`) (UPLOADS_DIR entero).

## 5. Componentes compartidos

**`components/admin/`** (los usa todo el panel y varios públicos):
- `PageHeader({title, breadcrumb?: {label,href?}[], actions?, children?})`: h1 + miga (nav `ol`, última sin href con `aria-current`, `print:hidden`). 44 archivos lo usan.
- `FormMessage({kind: error|success|warning|neutral|info, box?, as?: p|span|div, role?: status|alert|none, className?})`: rol derivado del kind (error/warning → `alert`, success → `status`, resto ninguno). `info` existe en el código (no en CLAUDE.md).
- `EmptyState({description, action?, size?: "list"|"card"})`.
- `PanelHeader({icon, title, description?, titleId?})`, `PaginationNav({page, pageCount, href(n), label})`, `FilterChips({label, chips:{key,label,href,count?}[], active: string|null})`, `PrintButton`, `SignOutButton`.
- Formularios: `useSyncedForm(initial, {idPrefix?})` → `{values,setValue,formRef,field(name, transform?)}`; `TextField`, `TextareaField`, `SelectField` (props `label, field, hint, maxLength, …`); `useFormResetSync` (parche contra el reset de React 19 en select/radio/checkbox). `SELECT_CLASS` en `@/lib/admin/field-styles`. `StreetAutocomplete`, `MinutePicker` (12 consumidores, ver CLAUDE.md sobre su default), `NewsEditor({name, initialHtml})` (Tiptap, hidden input; el prompt de URL acepta cualquier esquema: lo recorta el sanitizador).
- Tarjetas "¿qué es?" (`path-choice.tsx`, servidor): `PathChoiceCard({href, icon, title, description, foot, children?})` (el bloque entero es el `Link`, `min-h-11`), `PathChoiceCardDisabled({icon, title, description, foot})` (borde punteado, sin enlace, nunca `opacity` sobre texto) y `PathChosenLine({lead, icon, label, changeHref})` (`<h2>` con la salida elegida y "Cambiar" afuera). Las usan la bandeja (`sin-conciliar/[id]/resolve-chooser.tsx`, cuyo HTML tiene que quedar byte-idéntico) y Efectivo (`efectivo/cash-chooser.tsx`); mapa 5.
- Concepto de un ingreso no societario (`income-concept-field.tsx`, cliente): `IncomeConceptField({field, onPick, inputClassName?, placeholder?})` con `field("concept")` y `setValue` de `useSyncedForm`; los siete botones de `INCOME_CONCEPT_SUGGESTIONS` (`aria-pressed` sólo si el texto es exacto), campo libre e `INCOME_CONCEPT_HINT`. Lo usan `RegisterIncomeForm` (Otros ingresos y Efectivo) y `OtherIncomeForm` de la bandeja; mapa 5.
- Shell: `AdminSidebar`, `AdminMobileNav`, `AdminNavList`, `nav-icons.ts` (mapa nombre→ícono; la lista de secciones vive en `src/lib/admin/nav.ts`).
- Pestañas: `TreasuryTabs`, `SociosTabs`, `SolicitudesTabs` (por URL), `MemberTabs` (Radix + `?tab=`), `app/admin/documentos/documentos-tabs.tsx` (Radix).
- Vistas de dominio de otros mapas que viven acá: `AccountSection`, `PeriodStrip`, `ReportFilterForm`, `ReportKindIcon`, `RequestTypeIcon`, `PresentationChannelIcon`, `SendVerificationForm`, `health-panels.tsx` (758 líneas).

**`components/public/`**: `SiteHeader`, `SiteFooter` (client-safe, sin Prisma; consumen tokens `--sidebar-*` → tocar esos valores repinta el footer), `SiteNav` (client, menú móvil, `aria-current`), `NewsCard({news, titleAs?: h2|h3})`, `Callout({tone: info|warning|success, icon, inset?, role?, id?, className?})`, `TurnstileWidget({siteKey, resetKey?, unavailable?})` (carga `api.js` a mano; degrada con texto explicable si falta clave o no carga).

**`components/ui/`** (shadcn sobre `radix-ui`): `Button` (variantes default/outline/secondary/ghost/destructive/link; `asChild`), `Badge` (… + `success`), `Card*` (`CardTitle` acepta `as: div|h2|h3|h4`), `Tabs` (variante `section` para la solapa), `Table*`, `Dialog`, `Select`, `Input`, `Textarea`, `Label`, `Checkbox`, `sonner.tsx` (no se monta en ningún lado).
**`components/mi/`**: `MemberCard`, `MiTabs` (NO usa `section-tabs`), `MiSolicitudesTabs`, `ReportCard`. **`components/map/brand-pin.ts`**: `pinSvg`, `PIN_SVG/SIZE/ANCHOR` (puro; lo usan /ubicacion, picker de Reportes y mapa admin).

**`lib/ui/section-tabs.ts`**: constantes de la solapa "Carpeta" (`SECTION_TAB`, `_ACTIVE`, `_INACTIVE`, `SECTION_TABS_LIST`, `SECTION_TABS_NAV[_ADMIN]`, `SECTION_TAB_COUNT[_ACTIVE]`, `SECTION_TAB_ICON`, `SECTION_TABS_RADIX_LIST`, `SECTION_TAB_RADIX_TRIGGER`, `withPrefix`). Usan el módulo 7 archivos: las 4 barras por URL (treasury, socios, solicitudes admin, mi/solicitudes) y las 4 Radix (member, configuracion, salud, documentos). `tests/section-tabs.test.ts` lo verifica POR FUENTE (ver §7).

**Tokens/estilos** (`app/globals.css`): `--primary #0079BC`, `--success #15803D`, `--warning #B45309`, `--sidebar*` (panel y footer público), `.prose-news` (cuerpo de noticia, también usado por el editor), reglas de zoom 44 px de Leaflet. Fuentes Geist/Geist Mono (`next/font/google`, variables en `<html>`).

## 6. Caché y revalidación

Tags: `CACHE_TAGS.news`, `.activities`, `.config`. **Se invalidan con `updateTag(...)`** (no `revalidateTag`: en Next 16.3.1 pide segundo argumento y no se puede desde una server action). `unstable_cache` sin `revalidate`: viven hasta que se invalide el tag.

| Cachea | Tag | Lo invalida |
|---|---|---|
| `getLatestNews`, `getPublishedNewsPage`, `getNewsBySlug` (+ `news-meta`) | `news` | las 5 actions de `admin/noticias/actions.ts` |
| `getActivitiesForYear`, `getActivityYears` | `activities` | las 3 actions de `admin/actividades/actions.ts` |
| `getAsociateActive`, `getCollaboratorEnabled`, `getActiveReregistration`, `getContactInfo`, `getLegalTexts` (`@/lib/config`) | `config` | `/admin/configuracion` (si cambió algo), actions de fase de `/admin/reempadronamiento` (convocar, 2ª instancia) y cierre de libro |

- Agregar un texto fijo o una imagen estática del sitio (hero, logo): se hornea en el build → hay deploy. Un texto nuevo editable desde el panel: nuevo `getX` con `unstable_cache(..., {tags:[CACHE_TAGS.config]})` y `updateTag(CACHE_TAGS.config)` en su action.
- Una pantalla pública nueva que dependa de DB debería usar un tag existente (o sumarlo a `cache-tags.ts`) y su ABM llamar `updateTag`. Sin eso queda congelada hasta el próximo `updateTag` de ese tag.
- La clave de `unstable_cache` incluye los argumentos: **nunca pasarle un valor controlado por el visitante sin acotarlo antes** (por eso `resolvePublishedNewsPage`, `resolveActivitiesYear`, el chequeo de existencia de `getNewsBySlug`).
- DTOs cacheados: sin `Date` (vuelven string en un acierto de caché). Fechas como ISO string o ya formateadas.
- `/actividades` es `force-dynamic` (chip "Hoy"); `sitemap.ts` es `force-dynamic`. Nadie usa `revalidatePath` en esta área. El admin no usa las versiones cacheadas.
- `/ubicacion`, `/` y `/noticias/[slug]` dependen del orden build → DB: `next build` consulta la base.

## 7. Pruebas

Config: `vitest.config.mts` (`tests/**/*.test.ts`, `TZ=UTC`, alias `@`). Integración (MariaDB real) aparte: `tests/integration/` — nada de esta área.

**Dominio puro (sin mocks):** `activities-rules`, `activities-presentation`, `activities-year-param`, `dates-weekday`, `news-sanitize`, `news-schema`, `news-slug`, `institutional-documents-rules`, `documentos-tabs`, `format`, `forms`, `site`, `ubicacion-map-config`, `brand-pin`, `public-nav`, `public-callout`, `form-message-info`, `filter-chips`, `status-badges`, `form-reset-sync`, `pagination`, `period-strip`.
**Con DB inyectada/mockeada:** `news-query`, `activities-query` (pasan un fake a `makeXQueries`), `seo` (mockea `@/lib/prisma`, revisa `robots()`/`sitemap()` y el `where` del sitemap).
**Actions (mockean `@/lib/prisma`, `@/lib/auth/require-admin`, `@/lib/audit`, `next/headers`, `next/cache`, `next/navigation`):** `news-actions`, `news-actions-auth`, `activities-actions`, `activities-actions-auth`, `documentos-actions-auth`, `documentos-actions-featured`. Los `*-auth` verifican que cada action responda sin tocar la base si `requireAdmin` falla. `news-actions` además mockea `@/lib/news/images` solo con `saveNewsCover`/`deleteNewsCover`: si una action importa otro export de ese módulo, el mock lo deja `undefined`.
**Pantallas/rutas:** `documentos-screen` (renderToStaticMarkup de la página con `DocumentosTabs` doblado), `documentos-tabs-component`, `institutional-documents-routes` (rutas admin/mi + cabeceras + CSP vs `next.config.ts`), `institutional-documents-storage`, `document-storage` (store de DNIs).

**Pruebas de "fuente" (leen código como texto) que pueden romperse al editar:**
- `tests/section-tabs.test.ts`: lista fija de 8 archivos que deben contener `from "@/lib/ui/section-tabs"` y `SECTION_TAB_ACTIVE` (o `SECTION_TAB_RADIX_TRIGGER` en member/config/salud/documentos), y NO contener `border-b-2`, `after:bg-primary`, `variant="line"`, `min-h-12`; `mi-tabs.tsx` NO debe importar el módulo y SÍ conservar `border-b-2`. Editar a mano una barra de pestañas la rompe.
- `tests/news-images.test.ts` (línea ~115): `news/image-url.ts` sin imports de servidor.
- `tests/institutional-documents-routes.test.ts`: `response.ts` sin `import`/`export from`/`import()`/`require`; y que las CSP de `next.config.ts` coincidan con la constante.
- `tests/institutional-documents-storage.test.ts`, `document-storage.test.ts`: leen fuente para fijar patrones de storage.
- `tests/public-nav.test.ts`: toca el disco (`existsSync` de cada `page.tsx`).
- `tests/admin-nav.test.ts`, `treasury-tabs.test.ts`: leen fuente de nav/tabs (de otros mapas, pero comparten `components/admin/*-tabs.tsx`).

No hay test de `home`, `/noticias`, `/actividades` (página), `/ubicacion`, `SiteHeader/Footer/Nav`, `NewsCard`, `DayTabs`, `ActivityCard`, `error.tsx`, `not-found.tsx` ni `redirigir`.

## 8. Cruces con otras áreas y zonas de choque

Casi cualquier feature toca:
- `src/components/admin/{form-message,page-header,empty-state,synced-fields}.tsx` (131/44/50/27 importadores) y `components/ui/button.tsx` (121). Cambio de props = refactor global.
- `src/lib/format.ts` (96 importadores), `src/lib/forms.ts` (36), `src/lib/dates.ts` (25), `src/lib/site.ts` (23), `src/lib/utils.ts` (67).
- `src/app/globals.css`: los tokens `--sidebar-*` pintan panel Y footer público; `.prose-news` lo comparten editor y página.
- `src/lib/public-nav.ts`: sumar una sección pública exige también `page.tsx` (test), `sitemap.ts` (lista fija a mano; `seo.test.ts` compara la lista exacta), y decidir `robots.ts`.
- `src/app/robots.ts`: lista a mano de rutas con token; toda ruta nueva con token/secreto en la URL se agrega ahí (otros mapas).
- `src/lib/admin/nav.ts` + `dashboard-cards.ts` (un test verifica sincronía) + `status-badges.ts` para cualquier ABM nuevo.
- `next.config.ts` (CSP global y entradas por ruta): cualquier ruta que sirva archivos con CSP propia necesita su entrada DESPUÉS de la global. Entradas actuales para las rutas de esta área: `/api/admin/documentos/:id` y `/api/mi/documentos/:id`. La CSP global (`img-src`) solo permite `'self' data: blob:` + `wms.ign.gob.ar` y `tile.openstreetmap.org`; un nuevo origen de imágenes/mapas/scripts va ahí.
- `@/lib/news/images` exporta `uploadsDir()`, usado por documentos, documentos institucionales y reportes: cambiar su default mueve todos los uploads.
- `@/lib/config` (`getContactInfo`, `getAsociateActive`, `getActiveReregistration`) alimenta home/ubicación; es de otro mapa.
- `@/lib/reports/boundary` (contorno del barrio) lo importa `sede-map.tsx`; `@/lib/treasury/unique-violation` lo importa `admin/documentos/actions.ts`.
- `components/public/turnstile-widget.tsx`: lo usan ASOCIATE, ingresar/recuperar y reportes (8 archivos).

## 9. Trampas

1. **Las server actions son endpoints públicos**: ni el proxy ni el layout las cubren. Cada action nueva abre con `requireAdmin()` y devuelve `{error}` en castellano (zod con mensajes propios, incluso para "campo ausente").
2. **`unstable_cache` + valores del visitante = fuga de disco.** Acotá (clamp/allowlist/existencia) antes de llamar a la versión cacheada.
3. **No persistas `body` crudo**: siempre `sanitizeNewsBody` y re-medir bytes sobre el sanitizado (puede crecer: `&`→`&amp;`).
4. **Orden efectos en actions con archivo**: archivo nuevo antes del write, `audit()` FUERA del `try` que limpia, borrado del viejo recién después de auditar, y `redirect()` fuera de `try`. `updateTag` antes de `redirect`.
5. **Sin `Date` dentro de lo cacheado.** Idem arrays con tipos que JSON no preserva.
6. **`/actividades` y `sitemap` son `force-dynamic` a propósito**; `/` y `/ubicacion` NO: su "frescura" depende de `updateTag(config)`. El texto "hasta el …" del re-empadronamiento puede quedar viejo si el plazo vence sin que nadie dispare el tag.
7. **`room` vive en cuatro lugares**: enum Prisma `Room`, `SITE.rooms` (de ahí `RoomKey/ROOM_KEYS`), `z.enum([...])` hardcodeado en `admin/actividades/actions.ts`, `ROOM_CAPACITY`, y `ROOM_META`. Un espacio nuevo exige migración + los cuatro + texto "aulas" del mensaje de solape.
8. **Semana lunes–sábado**: el domingo (7) se descarta en `buildWeeklyGrid` y `parseWeekdays` lo rechaza. `GRID_COLS` de `/actividades/page.tsx` está escrito para exactamente 6 días.
9. **Tailwind no compila clases interpoladas** (por eso `GRID_COLS`, `STAGGER` son mapas estáticos). Los colores de `ROOM_META` son clases literales.
10. **Dark mode está muerto**: no hay `ThemeProvider` ni nadie pone la clase `dark` (solo comentarios que dicen que "vive en el panel"; `components/ui/sonner.tsx` usa `useTheme` y no se monta). Los `dark:` y el bloque `.dark` de `globals.css` no se activan. Comentarios que justifican "light-only" del sitio público asumen un provider que no existe.
11. **Portadas de noticias**: públicas, `immutable` a un año, nombre `uuid.ext`. Cambiar la regex de `isValidNewsImageName` es tocar la única defensa contra traversal. Se guardan tal cual (EXIF incluido), distinto de las fotos de Reportes (pasan por sharp).
12. **`image/alt`**: las portadas llevan `alt=""` a propósito (el título las nombra); no hay campo de texto alternativo.
13. **Home y `SiteHeader/Footer` deben seguir client-safe** (los monta `error.tsx`, client component): sin Prisma, sin `auth()`, sin `async`.
14. **`siteBaseUrl()` rompe `next build`** con `AUTH_URL` vacía/localhost; el valor se hornea en sitemap, robots, canonicals y JSON-LD. En dev local para buildear: `ALLOW_LOCALHOST_BASE_URL=1`.
15. **`parseForm` ignora archivos**: el `File` se lee con `formData.get("cover"|"file")` directo. `serverActions.bodySizeLimit` = 12 MB (`next.config.ts`).
16. **Documentos institucionales**: tipo inmutable al editar; un `featured` solo para `norm`; memoria/balance exigen año y su título es derivado (el campo título del form no existe para ellos). `featured` sin unique: no confiar en "a lo sumo una" bajo concurrencia.
17. **Cualquier ruta que sirva PDF/imagen privada** tiene que repetir su CSP en `next.config.ts` (la del handler no llega) y el test debe comparar contra la constante.
18. **Leaflet**: `dynamic(..., {ssr:false})` solo funciona desde un componente cliente (`sede-map-loader.tsx`); el CSS de Leaflet se inyecta después de `globals.css` (por eso la regla de 44 px nombra la clase del botón).
19. **`FormMessage kind="warning|error"` tiene `role="alert"`**: usar `role="none"` para ayuda estática (si no, interrumpe en cada tecla).
20. **`ActivityCard` y `NewsCard`**: `[overflow-wrap:anywhere]` en textos libres (verificado a 375 px); mantenerlo en tarjetas nuevas.

## 10. Diferencias entre docs/CLAUDE.md y el código

- **Hero**: CLAUDE.md y `docs/05` dicen que `assets/hero-nuevo.jpg` (foto aérea) es el hero de la home. El código: la home importa `assets/hero-3.jpg` (acuarela de la sede, `src/app/(public)/page.tsx:6`); `hero-nuevo.jpg` lo usa `components/mi/member-card.tsx`; `hero.jpg` solo alimenta el Open Graph vía `scripts/generate-assets.ts`; `hero-2.jpg` no se importa en ningún lado y está sin trackear.
- **`FormMessage`**: CLAUDE.md lista `kind: error|success|warning|neutral`; el componente tiene además `info`.
- **Documentos institucionales públicos**: el encargo del mapa los daba como parte del sitio público; no hay ninguna ruta pública. Solo `/mi/documentos` (socio), `/admin/documentos` y las dos rutas PDF autenticadas.
- **Dark mode / `ThemeProvider`**: comentarios (`turnstile-widget.tsx`, `room-meta.ts`) y CLAUDE.md ("se ven planos en modo oscuro") suponen un modo oscuro del panel; no existe provider ni activación de la clase `dark` en `src/`.
- **`unstable_cache` "revalidate de un año"** (comentario en `news/query.ts`): ninguna llamada pasa `revalidate`; se invalidan solo por tag.
- **`getActiveReregistration`** está documentada como invalidada en convocar/2ª instancia/cierre; coincide con las actions del repo (`admin/reempadronamiento/actions.ts`, `cierre/confirmar/actions.ts`).
- **`seo.test.ts`** fija solo un subconjunto de `disallow` (`PRIVATE`); `robots.ts` tiene además `/reempadronate/retomar` y `/reportes/nuevo`, sin cobertura en ese test.
- CLAUDE.md: "las imágenes de portada … se sirven por route handler público SIN autenticación … con caché inmutable": coincide con el código.

## 11. Deuda y pendientes vistos

- `admin/documentos/page.tsx` define su propio `formatSize` (KB/MB) en lugar de `formatBytes` de `@/lib/format` que usan los visores de solicitudes; los formatos difieren (`kB` vs `KB`).
- `admin/actividades/page.tsx` no usa `FilterChips` ni pestañas: filtro por año con un `<input>` crudo y estilos manuales; `admin/noticias/news-form.tsx` usa `<input type="file">` y `<label>` crudos (la deuda de `synced-fields` en CLAUDE.md).
- Alta/edición de actividades: validación de solape + insert sin atomicidad (ver §3).
- `featured` de documentos sin garantía bajo concurrencia (documentado en `schema.prisma` y `actions.ts`).
- No hay campo de texto alternativo en portadas de noticias (comentario "si algún día…" en `noticias/[slug]/page.tsx`).
- Portadas de noticias no pasan por sharp (EXIF); DNIs/anexos tampoco (deuda en docs/08).
- `components/ui/sonner.tsx` sin uso; `next-themes` en dependencias sin provider.
- `src/app/error.tsx` registra `console.error(error)` en el cliente; sin reporte de errores del lado servidor visible en esta área.
- `activities/rules.ts` mantiene `initialAgendaDay` solo por sus tests (la página usa `initialVisibleDay`).
- Sin TODO/FIXME explícitos en esta área (el único "TODO" del grep es la palabra en un comentario de `sede-map.tsx`).
- Sin pruebas de render de las pantallas públicas ni de `SiteNav`/`NewsCard`/`DayTabs`.
