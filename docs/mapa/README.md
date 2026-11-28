# Mapa del código

Relevado el 27/11/2026 sobre `main` en el commit `09f8560` (el que corría en producción ese día; desde el 28/11/2026 corre `d449b24`), por nueve agentes que leyeron el código por áreas. Sirve para que una sesión nueva no tenga que escanear todo de cero.

**Cómo usarlo.** Leé este archivo y los mapas de las áreas que toca tu feature. Después escaneá a fondo esa zona y todo lo que cambió desde el commit de la tabla (`git log <commit>..origin/main --stat`): el mapa orienta, el código manda. Al terminar tu feature, actualizá los mapas que tocaste y la tabla con el commit nuevo.

**Qué tan confiable es.** Cada mapa dice al final qué leyó entero y qué solo hojeó. Nadie corrió pruebas ni midió nada contra producción. Los "posibles bugs" son lecturas de código: los que alguien comprobó después lo dicen.

| Mapa | Cubre | Al día hasta |
|---|---|---|
| [1-publico-contenido.md](1-publico-contenido.md) | Home, noticias, actividades, ubicación, sus pantallas de admin, `src/lib/news`, `activities`, `institutional-documents`, `documents`, `src/components`, `globals.css`, caché por tags, SEO | `09f8560` |
| [2-ingreso-shell-seguridad.md](2-ingreso-shell-seguridad.md) | Auth.js, `proxy.ts`, `src/lib/auth`, `users`, `tokens.ts`, limitadores, Turnstile, auditoría, el shell del panel (`src/lib/admin`), usuarios, configuración (con la grilla de pausa de correos), salud, cabeceras y CSP de `next.config.ts` | `09f8560` + la rama `claude/pausa-correos-02010c` |
| [3-asociate-altas.md](3-asociate-altas.md) | El wizard ASOCIATE, `src/lib/applications`, calles, la pestaña Altas de `/admin/solicitudes`, documentos personales de las altas | `09f8560` |
| [4-socios-actas-padron.md](4-socios-actas-padron.md) | `src/lib/members`, `/admin/socios` (Padrón, Libros, Histórico, ficha), actas y `MinutePicker`, padrón electoral, solicitudes de socios vistas por el admin, scripts de importación | `09f8560` |
| [5-tesoreria.md](5-tesoreria.md) | `src/lib/treasury` entero: cuotas, el único escritor de cobros, recibos, exenciones, reparto de la bandeja, `/admin/tesoreria`, rutas de recibos | `09f8560` |
| [6-mercadopago-crons-correo.md](6-mercadopago-crons-correo.md) | `src/lib/mp` (gateway, webhook, procesador, `resolve.ts`, conciliación, suscripciones), los cinco crons, `src/lib/email` (con la pausa por tipo: `kinds.ts`, `pauses.ts`) | `d449b24` + la rama `claude/pausa-correos-02010c` |
| [7-panel-socio.md](7-panel-socio.md) | `src/app/mi`, `src/lib/mi`, `/api/mi`, pago desde `/mi`, débito autogestionado, solicitudes del socio, datos y email | `09f8560` |
| [8-reempadronamiento-reportes.md](8-reempadronamiento-reportes.md) | Parte A: re-empadronamiento, cartelera, días hábiles, cierre del libro. Parte B: Reportes (wizards, bandeja, archivos, PDF, mapa, purga) | `09f8560` |
| [9-datos-infra-pruebas.md](9-datos-infra-pruebas.md) | `prisma` (37 modelos, 24 migraciones, seed), variables de entorno, scripts, Docker local, cómo están armadas las pruebas, `deploy/` y la receta de despliegue, manuales Word | `d449b24` + la rama `claude/pausa-correos-02010c` |
| [10-estado-pendientes.md](10-estado-pendientes.md) | Qué está cerrado y desplegado, pendientes operativos, ramas viejas, y dónde los docs se contradicen con el log | `d449b24` |

## Lo que hay que saber antes de tocar cualquier cosa

- **Ni el proxy ni el layout protegen nada que escriba.** `proxy.ts` solo mira `/admin` y `/mi`, y no cubre server actions ni `/api`. Cada action y cada route handler abre con su guarda: `requireAdmin` / `requireSuperadmin` (`src/lib/auth/require-admin.ts`), `requireMember` (`require-member.ts`) o `checkCronAuth`. Las guardas resuelven contra la fila viva de `User`; la nav y las tarjetas, contra el token.
- **Un solo proceso de PM2**, el del usuario `sigev` (`deploy/ecosystem.config.cjs`). Los mutex (`keyed-mutex.ts`) y todos los limitadores (`rate-limiter.ts`) viven en memoria. No tocar `instances`. Los comandos del servidor están en `docs/infra/runbook.md`, y root no ejecuta nada de `/srv/sigev`.
- **La plata tiene un único escritor**: `src/lib/treasury/service.ts` (`registerPayment` y `registerSplitPayment`). El pago se inserta primero, el número de recibo se pide al final, y el PDF y el correo van después del commit. Nada de red dentro de una `$transaction`.
- **El P2002 se lee con `src/lib/treasury/unique-violation.ts`**, nunca de `meta.target`: con el adapter de MariaDB ese campo no existe.
- **Las cuotas no llevan monto.** El monto sale de `fee_values` al momento del pago. `coverageFloor`, `allocate`, `activeExemption` y `checkEligibility` son funciones compartidas por varios caminos: se comparten, no se copian.
- **El webhook de Mercado Pago nunca falla por una regla de negocio**: lo que no puede aplicar va a la bandeja con su motivo. `resolve.ts` es una tabla pura y la suscripción con `memberId` manda. En todo `catch` de MP se usa `describeMpError` o `mpErrorLog`: el SDK no lanza `Error`.
- **Un cron que decide no actuar no escribe `CronRun`** (accrual, reminder y digest deciden adentro).
- **El correo pasa por un transporte con `EMAIL_ALLOWLIST`**; un bloqueo no es un fallo y no deja `Notification`. Ningún log lleva una dirección completa. **Antes del transporte está la pausa por tipo** (28/11/2026): cuatro correos se pueden pausar desde Configuración → Avisos (`src/lib/email/kinds.ts`), el mailer tira `EMAIL_PAUSED` sin dejar fila, y los crons lo cuentan en `paused`; un llamador nuevo tiene que reconocerlo con `isEmailPaused(e)`. En producción la allowlist no bloquea nada desde al menos el 30/09/2026 (deducido de los contadores; el `.env` no se leyó).
- **La caché pública va por tags** (`news`, `activities`, `config`) y se invalida con `updateTag`. Quien escribe `Configuration` tiene que invalidar `CACHE_TAGS.config`. `next build` consulta la base y falla si `AUTH_URL` falta o es localhost.
- **La CSP de un route handler no llega al navegador** si no tiene su entrada en `next.config.ts`, declarada después de la global. Tras cambiar `next.config.ts`, reiniciar el dev server antes de medir.
- **Toda acción societaria lleva acta, `Movement` y asiento de auditoría.** Un acta se nombra por tipo y número (`minuteName`). `discardUnusedMinute` borra el acta si el servicio falla.
- **Ninguna superficie dice "aceptada" ni "sos socio" antes del acta**, y el copy de Reportes se revisa en los dos tipos (reclamo e iniciativa).
- **Ninguna action del wizard ASOCIATE llama `revalidatePath` ni `revalidateTag`**: remontaría el wizard. Es una regla que hoy solo vive en un comentario.
- **Las pruebas de fuente leen el código como texto** y se rompen al mover cosas: `section-tabs.test.ts`, `asociate-wizard-client.test.ts`, `applications-query.test.ts`, `institutional-documents-routes.test.ts`, `news-images.test.ts`, `seo.test.ts`. La lista completa está en el mapa 9.
- **Las pruebas de integración escriben en la base de desarrollo** (`sigev-db`) y no se pueden correr desde dos carpetas de trabajo a la vez.

## Zonas de choque

Archivos que casi cualquier feature toca. Si dos features abiertas los necesitan, la coordinadora las ordena.

- **Todas las áreas:** `next.config.ts` (cabeceras y CSP), `src/lib/rate-limiter.ts`, `prisma/schema.prisma`, `src/lib/email/templates.ts` (un solo archivo con las plantillas de todos los módulos), `src/lib/config.ts` y `config-keys.ts`, `src/lib/format.ts`, `src/app/globals.css`.
- **Panel de administración:** `src/lib/admin/nav.ts`, `dashboard-cards.ts`, `status-badges.ts`, los `*-tabs.ts`, y los componentes `form-message`, `page-header`, `empty-state`, `synced-fields`.
- **Wizards públicos:** `src/app/(public)/asociate/wizard-ui.tsx`, `wizard-shared.ts`, `street-picker.tsx`, `process-rail.tsx`, `tramite-timeline.tsx`. Los usan ASOCIATE, REEMPADRONATE, REPORTES y `/mi/solicitudes`.
- **Socios:** `src/lib/members/write.ts`, `service.ts`, `access.ts`, `withdraw-with-debits.ts`, `minute-form.ts`, `books.ts`. `Member` tiene varios escritores: una regla de alta o reingreso que cambie se replica en `src/lib/applications/record.ts`.
- **Plata:** `src/lib/treasury/rules.ts`, `service.ts`, `split-group.ts`; `src/lib/mp/webhook-processor.ts`, `resolve.ts`, `reconcile.ts`, `subscription-status.ts`. Un `WebhookResult` nuevo obliga a tocar la unión, `WEBHOOK_RESULTS` y `OUTCOME_OF`.
- **Actas:** `src/lib/minutes/references.ts`. Una relación nueva a `minutes` se suma ahí y en el export.
- **Re-empadronamiento:** `openWizardProcess` y `currentDeadline` los leen ASOCIATE, la portada, `/mi` y `config.ts`.
- **Crons:** `src/app/api/cron/digest/route.ts` corre la purga de Reportes antes de decidir si hay novedades.

## Hallazgos del relevamiento, sin corregir

Ninguno se tocó. Cada uno tiene su detalle, con archivo y línea, en el mapa que se indica.

**Comprobados contra el código después del relevamiento (por `grep`, sin medir en el navegador):**

- **Páginas del panel sin guarda propia** (mapa 2). `admin/page.tsx` y las páginas de actas, actividades, documentos y noticias no llaman a `requireAdmin`: dependen de `admin/layout.tsx`. Las de socios, solicitudes y tesorería tienen layout propio con guarda. Las acciones de escritura sí están protegidas.
- **Recibos y PDF de avisos sin entrada de CSP en `next.config.ts`** (mapas 2, 5 y 8). `treasury/receipt-response.ts` y `avisos/[id]/pdf/route.ts` emiten su CSP, pero `next.config.ts` no tiene `source` para `/api/admin/recibos/:id`, `/api/mi/recibos/:id` ni la ruta de avisos.

**Leídos por un agente, sin comprobar:**

- Un admin común puede dejar sin acceso al único superadmin si le da la baja a su ficha de socio (mapa 2).
- `ingresar/actions.ts` guarda en la auditoría el email tipeado, aunque sea de un tercero sin cuenta (mapa 2).
- Un reingreso no crea `Membership` en el libro abierto: un ex-socio que quedó solo en un libro cerrado reingresaría sin número (mapa 4).
- No existe el job mensual de pase a vitalicio que pide REG-06 (mapa 4).
- Anular un cobro del mes en curso deja una cuota `pending` del mes corriente, que Deudores y la cesantía cuentan antes de tiempo (mapa 5).
- El PDF regenerado de un recibo toma el nombre, el número de socio y el medio de hoy, no los del día de la emisión (mapa 5).
- Un reembolso o contracargo cuyo webhook se pierde no lo recupera la conciliación (mapa 6).
- Si se pierde el webhook del pago de ingreso y pasan más de 72 horas, la solicitud expira aunque el vecino pagó (mapa 6).
- Un reenvío de MP podría asentar una fila de la bandeja ya descartada a mano (mapa 6, confianza baja).
- `memberDebit.start` permite dos preapprovals `pending` simultáneos (mapa 7).
- El wizard REEMPADRONATE no vence solo: acepta presentaciones hasta que el proceso pasa a `closed` (mapa 8).
- `MinutePicker` abre en "acta existente" con la más reciente en `convocar` y en el lote de bajas (mapas 4 y 8).
- Las portadas de noticias y los DNIs se guardan sin pasar por sharp, con su EXIF (mapas 1 y 3; lo de los DNIs ya está en `docs/08`).

**Docs que quedaron viejos.** `README.md`, `docs/03`, `docs/04`, `docs/05` §2 y §7, `docs/06` §2 y §4, `docs/07` y `docs/08`. El detalle está en el mapa 10 y en la última sección de cada mapa. "Prioridad actual" de `CLAUDE.md` se corrigió el 27/11/2026 (daba por sin mergear la exención, la fase 4D y la llave de colaborador).
