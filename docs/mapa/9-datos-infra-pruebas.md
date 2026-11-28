# Mapa 9 — Datos, infraestructura y pruebas

Relevado sobre `main` = `origin/main` = `09f8560` (12/09/2026); hoy es 27/11/2026. El mapa orienta, el código manda.
Todo lo de acá se leyó en el repo; lo que no se pudo verificar (producción, corridas de tests) está marcado.

## 1. Modelo de datos (`prisma/schema.prisma`, 1375 líneas, 37 modelos, 34 enums)

Generador `prisma-client` -> `src/generated/prisma` (**gitignored**, `.gitignore:62`; lo regenera `postinstall` = `prisma generate`).
Provider `mysql`; URLs en `prisma.config.ts` (no en el schema). Cliente: `src/lib/prisma.ts` (`PrismaMariaDb` de `@prisma/adapter-mariadb`,
singleton en `globalThis` fuera de producción, **lanza al evaluarse si falta `DATABASE_URL`** — por eso los módulos puros reciben el cliente inyectado).
Convención: tablas snake_case por `@@map`, columnas por `@map`, ids `Int autoincrement` (BigInt en `audit_log`, `notifications`, `webhook_events`, `cron_runs`), plata `Decimal(10,2)`, períodos `Char(7)` "YYYY-MM".
Los enums MariaDB se guardan como ÍNDICE: **todo valor nuevo va AL FINAL** del enum (lo advierten las migraciones de exención y reportes).

### Núcleo, auth, auditoría
- `User` (`users`): `email` unique, `passwordHash` (bcrypt, 60), `passwordChangedAt` (invalida sesiones anteriores, lo lee `require-admin`/`require-member`), `active`. `Role` (`roles`, `name` unique: superadmin/admin/socio) y `UserRole` (PK compuesta, cascade desde user).
- `Configuration` (`configuration`): `key` PK varchar(64), `value` Json. Claves en `src/lib/config-keys.ts`: `asociate_activo`, `contact_phone`, `contact_email`, `terms_text`, `privacy_consent_text`, `mp_plan_active_id`, `mp_plan_shared_id`, `digest_recipients`, `elecciones_en_curso`, `reempadronamiento_proceso_id`, `colaborador_habilitado`. **Más cuatro claves que NO están ahí** (pausa de correos, 28/11/2026; sin migración): `correo_pausado:fee_reminder`, `correo_pausado:application_payment_reminder`, `correo_pausado:board_digest` y `correo_pausado:report_board_alert` (`emailPauseKey()` en `src/lib/email/kinds.ts`; todas entran en los 64 caracteres de `key`, y un test lo verifica). Valor booleano JSON. **Fila ausente o valor que no es booleano = el valor de fábrica del catálogo**: pausado para `fee_reminder` y `application_payment_reminder`, activo para los otros dos. Reanudar **escribe `false`**, nunca borra. No las siembra el seed. Asientos de `audit_log`: `email_pause` / `email_resume`.
- `AuditLog` (`audit_log`): action/entity/entityId/detail Json/ip; índices por `userId`, `(entity,entityId)`, `action`. Escribe `src/lib/audit.ts` (`audit` best-effort, `auditStrict`).
- `ActionToken` (`action_tokens`): `tokenHash` unique (sha256); `purpose` enum; FK opcional a member/application/user. Tokens de un solo uso (verificación, invitación, restablecer).

### Padrón (Módulo 1, 6)
- `Member` (`members`): `dni` unique nullable, `userId` unique nullable (1 cuenta por socio), `category`/`status`/`withdrawalReason`, `joinedAt`/`leftAt`, `autoDebit`, `reentryBlocked`, `rejectedUntil`, `suspendedFrom/To`, `addressPendingReview`; índices `fullName`, `(status,category)`.
- `Book` (`books`, `number` unique): libros del padrón; `Membership` (`memberships`): socio en un libro con `memberNumber`; unique `(bookId,memberNumber)` y `(memberId,bookId)`; `statusAtClose`/`categoryAtClose` = foto del cierre (M6).
- `Minute` (`minutes`): actas, unique `(type,number)`; FK desde casi todo lo asentable (movements, applications, fee_values, exenciones, reportes, procesos, libros). `Movement` (`movements`): historial de la ficha (`MovementType`).
- `MemberRequest` (`member_requests`): solicitudes del socio (baja / cambio de categoría); índices `(memberId,status)`, `(status,type)`; "una pendiente por tipo" la sostiene mutex `request:{memberId}`.
- `Street` (`streets`, id = id catastral, sin autoincrement): catálogo de 40 calles; `normalizedName` indexado.
- `Notification` (`notifications`): bitácora de avisos (email/cartelera); FK opcionales a member/application/boardNotice/report; `period Char(7)`; `failed`+`error` (código, nunca la dirección); índices `memberId`, `status`, `(type,period)` (deliberadamente NO unique).

### Sitio público
- `News` (`news`, `slug` unique, índice `(status,publishedAt)`); `Activity` (`activities`, `weekdays` Json 1-6, horas "HH:MM" de pared, `year`; índice `(year,room)`); `InstitutionalDocument` (`institutional_documents`, `yearKey` unique, índice `(type,year)`; el archivo vive en `UPLOADS_DIR`).

### ASOCIATE y Mercado Pago (Módulo 3-4B)
- `Application` (`applications`): alta web; `resumeTokenHash` unique, `preapprovalId` unique; índices `status`, `dni`; guarda IP/UA y `acceptedTermsAt`.
- `Document` (`documents`): archivos de DNI/anexo con dueño polimórfico `(ownerType,ownerId)` (application/member/presentation); no hay FK al dueño.
- `MpSubscription` (`mp_subscriptions`): espejo local del preapproval; `preapprovalId` unique; `memberId` es índice, NO unique (puede haber dos vivos); `planId` hoy siempre null (HALLAZGOS 4.2).
- `WebhookEvent` (`webhook_events`): idempotencia de la ruta del webhook; unique `(origin,externalEventId)`; índice `(origin,receivedAt)`.
- `MpUnmatchedPayment` (`mp_unmatched_payments`): bandeja "Sin conciliar"; `mpPaymentId` unique; índices `status`, `paymentId`, `preapprovalId`; `reason` string; `UnmatchedStatus` incluye `partial` (4D).

### Tesorería (Módulo 4)
- `FeeValue` (`fee_values`): ÚNICA fuente de montos (`activeAmount`, `sharedAmount`, `validFrom` al mediodía UTC); nunca se edita, se apila otro; índice `validFrom`.
- `Fee` (`fees`): una cuota por socio y período; unique `(memberId,period)`; índices `status`, `(memberId,status)`, `(period,status)`; `origin` accrual/import/exemption; sin monto (se valúa a valor vigente).
- `Payment` (`payments`): `mpPaymentId` unique (barrera de idempotencia del dinero de MP; anular NO lo borra); `splitOfPaymentId` self-FK RESTRICT (portador + partes, 4D); índices `(memberId,paidAt)`, `paidAt`, `preapprovalId`, `splitOfPaymentId`.
- `Receipt` (`receipts`): `number` Char(10) unique, unique `(year,seq)`, `paymentId` unique (RESTRICT); `concept` congelado al emitir; `pdfPath` regenerable.
- `ReceiptSequence` (`receipt_sequences`, PK `year`, `last`): serie sin huecos vía `INSERT ... ON DUPLICATE KEY UPDATE`; `ReportSequence` (`report_sequences`, id=1): igual para el N° público de reportes.
- `CronRun` (`cron_runs`): corridas efectivas de los crons; índice `(job,startedAt)`; un día `skipped` NO escribe fila.
- `OtherIncome` (`other_incomes`): ingresos no societarios, sin FK al núcleo de plata; `mpPaymentId` unique; anulable.
- `FeeExemption` (`fee_exemptions`): exención Art. 7 a.4 con DOS actas (asiento y anulación), FKs RESTRICT; sin unique "una vigente por socio" (MySQL no tiene unique parcial: lo valida el dominio).

### Re-empadronamiento (Módulo 6)
- `ReregistrationProcess` (`reregistration_processes`): proceso (el vivo está en `Configuration.reempadronamiento_proceso_id`); `callMinuteId`/`closeMinuteId`.
- `Presentation` (`presentations`): una por adherente convocado (cohorte congelada); unique `(processId,memberId)`, `resumeTokenHash` unique; índice `(processId,status)`.
- `Holiday` (`holidays`, `date` unique): feriados para días hábiles. `BoardNotice` (`board_notices`): lote de cartelera (`postedAt`, `dueAt` = +20 días hábiles).

### Reportes (Módulo 7)
- `Report` (`reports`): `number` unique nullable (N° público, asignado al ENVIAR; borradores en NULL), `claimTokenHash` unique (llave del borrador), `filedMinuteId` RESTRICT; índices `(status,kind)`, `(memberId,status)`, `submittedAt`. `ReportFile` (`report_files`): fotos/DNI, cascade desde el reporte; el store siempre re-codifica con sharp.

### Enums completos
MemberCategory: active adherent collaborator cadet honorary lifetime · MemberStatus: active suspended withdrawn · EmailStatus: none declared verified bounced ·
WithdrawalReason: death resignation arrears moved_away not_reregistered expulsion duplicate_annulment other · MovementType: admission withdrawal category_change readmission suspension suspension_end book_migration fee_exemption fee_exemption_revoked ·
MemberRequestType: withdrawal category_change · MemberRequestStatus: pending accepted rejected cancelled superseded · MinuteType: board assembly · BookStatus: open closed ·
TokenPurpose: email_verification password_invitation password_reset admin_invitation ·
NotificationType: email_verification password_invitation application_result reregistration_first reregistration_second withdrawal_declared fee_reminder arrears_alert receipt payment_rejected request_accepted request_rejected board_digest presentation_received presentation_observed presentation_rejected generic report_received report_filed report_board_alert ·
NotificationVia: email board · NotificationStatus: sent delivered bounced posted_board completed_board failed · NewsStatus: draft published · Room: historic glass kitchen classroom ·
ApplicationStatus: started pending_payment approved_pending_minute pending_board completed rejected expired · DocumentOwner: application member presentation · DocumentType: dni_front dni_back annex ·
WebhookOrigin: mp brevo · FeeStatus: pending paid exempt voided · FeeOrigin: accrual import exemption · PaymentType: debit link cash voluntary entry extraordinary · PaymentStatus: applied refunded voided ·
UnmatchedStatus: open matched dismissed other_income partial · IncomeMethod: cash mp · ReregistrationStatus: preparing first_instance second_instance closing closed ·
PresentationStatus: pending submitted observed validated rejected withdrawn · PresentationChannel: web in_person · BoardNoticeKind: first_instance second_instance withdrawal other ·
InstitutionalDocumentType: norm annual_report balance other · ReportKind: claim initiative · ReportStatus: draft received filed dismissed · ReportFileKind: photo dni_front dni_back · ReportAgency: mcr scpl council province camuzzi other.

## 2. Migraciones (`prisma/migrations`, 24 carpetas + `migration_lock.toml`, en orden)
Nunca `db push`; solo `migrate dev` (local) / `migrate deploy` (VPS). Ninguna lleva CHECK. SQL a mano (backfill) hay en UNA sola: `20260903203910`.
1. `20260817200230_init_module_0` — users, roles, user_roles, configuration, audit_log.
2. `20260818221209_add_module_1_padron` — members, books, memberships, minutes, movements, streets, notifications, action_tokens.
3. `20260818222238_add_module_1_foreign_keys` — FKs que faltaban.
4. `20260819133654_add_password_changed_at`.
5. `20260819185852_add_module_2_news_activities`.
6. `20260820174523_add_module_3_applications_mp` — applications, documents, mp_subscriptions, webhook_events (+ 2 AlterTable).
7. `20260822125844_add_module_4_treasury` — fee_values, fees, payments, receipts, receipt_sequences, mp_unmatched_payments, cron_runs.
8. `20260822230724_add_module_4b_mercadopago` — `plan_id`/`payer_email` nullables, `reason` y `preapproval_id` en la bandeja. (Warning de `reason` NOT NULL sin default: asume tabla vacía.)
9. `20260823132536_add_other_income`.
10. `20260824101648_add_module_4c_notifications` — `notifications.period` + 4 índices.
11. `20260824222555_member_address_pending_review`.
12. `20260825000751_member_requests`.
13. `20260825224322_add_kitchen_and_classroom_rooms` — enum Room (ojo rollback: docs/10 §4.1).
14. `20260826105006_membership_close_snapshot`.
15. `20260826122632_member_request_superseded_status`.
16. `20260826130029_reregistration_process` — processes, presentations, holidays, board_notices.
17. `20260826160000_presentation_rejected_notification` — enum.
18. `20260827120038_fee_exemptions` — tabla + 2 enums extendidos al final (comentario largo sobre el índice del ENUM).
19. `20260829180223_add_admin_invitation_token_purpose`.
20. `20260830130453_add_institutional_documents`.
21. `20260901212840_add_reports` — reports, report_files, `notifications.report_id`, 3 tipos al final de NotificationType.
22. `20260902112958_report_minute_restrict` — FK `filed_minute_id` a RESTRICT.
23. `20260903203910_report_public_number` — **backfill**: `SET @n := 0; UPDATE reports SET number = (@n := @n+1) WHERE status <> 'draft' ORDER BY submitted_at, id;` + siembra `report_sequences`. Renumera lo ya enviado (el "N° 16" de prod pasa a N° 1). Verificación: `docs/10` §4.9.
24. `20260910202715_payment_split` — `payments.split_of_payment_id` + FK + índice; `partial` en `mp_unmatched_payments.status`.
Local: `prisma migrate dev` NO siempre regenera el cliente (medido 10/09, `docs/10` §4.10): correr `npx prisma generate`.

## 3. Seed (`prisma/seed.ts`, `prisma/seed-guard.ts`)
- Corre en CADA deploy (`deploy/scripts/deploy.sh`), idempotente: todos los `upsert` con `update: {}`. Roles `superadmin/admin/socio`; superadmin `marianoaperez@yahoo.com.ar` (exige `SEED_SUPERADMIN_PASSWORD` solo si no existe; no pisa clave ni re-otorga roles); config iniciales `asociate_activo=false`, `elecciones_en_curso=false`, `terms_text`, `privacy_consent_text` (borradores); un `fee_values` inicial ($6000 activo / $3000 compartido, vigente 01/08/2026) solo si la tabla está vacía.
- Cuentas de prueba (`admin.prueba@sigev.local` admin, `socio.prueba@sigev.local`; + 1 `mp_subscription` y 1 fila de bandeja sembradas, preapproval `5eed…0001`): SOLO con `SEED_ALLOW_TEST_USERS="true"` (`seed-guard.ts`: falla cerrado; `SEED_TEST_USERS="false"` apaga; con `NODE_ENV=production` LANZA). `deploy/scripts/deploy.sh` corre el seed con `NODE_ENV=production`. Necesita `SEED_TEST_PASSWORD`.
- `seed-guard.ts` está aparte porque `seed.ts` ejecuta `main()` al importarse. Prisma 7 ignora `package.json#prisma.seed` si hay `prisma.config.ts` (la semilla es `tsx prisma/seed.ts` ahí).

## 4. Configuración del proyecto
- `package.json`: scripts `dev` (`next dev --turbopack`, puerto 3000), `build`, `start` (`next start -p 3006 -H 127.0.0.1` — el puerto y el host de prod viven ACÁ y en `deploy/ecosystem.config.cjs`, no en `.env`; `tests/deploy-files.test.ts` exige que coincidan), `lint`, `test`, `test:watch`, `test:integration`, `docs:build|capture|mermaid`, `postinstall` (prisma generate). Next 16.3.1, React 19.2.8, next-auth 5.0.0-beta.32, Prisma 7.9.1 + adapter-mariadb + mariadb, mercadopago 2.13, nodemailer 8, zod 4, sharp, pdf-lib, exceljs, docx, sanitize-html, tiptap 3, leaflet, radix-ui, shadcn, tailwind 4, vitest 4, tsx, playwright-core, marked. `prisma`, `tsx`, `dotenv` son devDependencies y el VPS las necesita (por eso `npm ci` sin `--omit=dev`).
- `next.config.ts`: CSP global + cabeceras de seguridad (`securityHeaders`), entradas específicas por ruta para pisar la CSP en descargas (detalle en mapa 2); `allowedDevOrigins` = host de túnel cloudflared **hardcodeado** (`DEV_TUNNEL_ORIGINS`, cambia por corrida); `experimental.serverActions.bodySizeLimit: "12mb"`; guardas de BUILD: `assertTurnstileKeys` (faltan claves => `npm run build` falla) usa `PHASE_PRODUCTION_BUILD`. La guarda de `AUTH_URL` (falla el build si falta o es localhost, salvo `ALLOW_LOCALHOST_BASE_URL=1`) vive en `src/lib/site.ts`, no en `next.config.ts`. `datos/` también trae `estatuto.pdf`, `estatuto.docx` y `limites-barrio.kml` (lo compara `reports-boundary.test.ts`).
- `tsconfig.json`: strict, alias `@/*` -> `./src/*`, incluye `**/*.ts` (scripts y tests entran en `tsc --noEmit`). `eslint.config.mjs`: `eslint-config-next` core-web-vitals + typescript. `components.json`: shadcn `radix-nova`, base neutral, iconos lucide, alias `@/components`, `@/lib/utils`, `@/components/ui`. `next-env.d.ts` y `*.tsbuildinfo` ignorados. `AGENTS.md`: bloque autogenerado por `next dev` (leer `node_modules/next/dist/docs/`).
- `.claude/launch.json` (gitignored): `sigev-dev` (`npm run dev`, 3000) y `sigev-attach`.
- `.gitignore` clave: `.env*` (salvo `.env.example`), `/uploads/`, `/recibos/`, `/src/generated/prisma`, `.superpowers/`, `padron-import-report.txt`, `.claude/launch.json`, `.claude/settings.local.json`.

## 5. Variables de entorno (de `.env.example`; no se leyó `.env`)
`DATABASE_URL`; `SHADOW_DATABASE_URL` (solo dev, root, la crea `docker/mariadb-init/01-shadow-db.sql`); `DATABASE_URL_TEST` (solo integración, comentada); `AUTH_SECRET`; `AUTH_URL` (se HORNEA en el build: SEO, canonicals); `ALLOW_LOCALHOST_BASE_URL` (solo dev, NUNCA en VPS); `SEED_SUPERADMIN_PASSWORD`, `SEED_ALLOW_TEST_USERS`, `SEED_TEST_PASSWORD`, `SEED_TEST_USERS`; `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` (productivas desde 22/08/2026); `BREVO_SMTP_HOST/PORT/USER/KEY`, `MAIL_FROM` (sin ellas el transporte cae a consola); `EMAIL_ALLOWLIST` (si está definida nada sale fuera de la lista; en prod se borra al lanzar); `MAIL_BATCH_CAP` (vacío/basura => 50); `UPLOADS_DIR` (prod `/var/sigev/uploads`, dev `./uploads`), `RECEIPTS_DIR` (`/var/sigev/recibos`); `BACKUP_DIR` (`/var/sigev/backups`, sello `LAST_OK`); `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (se hornea), `TURNSTILE_SECRET_KEY` (dev: claves dummy `1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`); `CRON_SECRET` (503 si falta, 401 si no coincide).
Otras leídas en código pero no en `.env.example`: `DOCS_SKIP_TOC`, `DOCS_CAPTURE_BASE_URL` (pipeline de manuales). Ojo: si falta `UPLOADS_DIR`/`RECEIPTS_DIR` la app cae EN SILENCIO a `./uploads`/`./recibos` (`docs/10` §3).

## 6. Infra local
`docker-compose.yml`: servicio `db`, imagen `mariadb:10.11`, contenedor **`sigev-db`**, puerto `127.0.0.1:3306:3306` (solo loopback), root `devroot`, base `sigev`, usuario `sigev`/`sigev_dev`, volumen `sigev_db`, monta `docker/mariadb-init` (crea `sigev_shadow` utf8mb4_unicode_ci en volumen NUEVO).
Arranque local (T3 §1.3-1.4, `docs/manuales/tecnica/T3-instalacion-despliegue-operacion.md`): `docker compose up -d` -> `.env` -> `npm ci` -> `npx prisma migrate dev` -> `npx prisma generate` -> `npx prisma db seed` -> `npm run dev`. Cargas fundacionales (T3 §1.5): `import-calles`, `import-padron`, `import-deuda`, `seed-holidays`, `import-estatuto`, `generate-assets`. Restaurar la base local a una línea base: T3 §1.7.
El sandbox de MP en local usa túnel cloudflared (`docs/11` Parte J); el login falla en silencio si el host del túnel no está en `DEV_TUNNEL_ORIGINS`.

## 7. Scripts (`scripts/`)
Todos los que tocan la base arrancan con el import de dotenv (tsx no carga `.env`). Corren con `npx tsx scripts/<x>.ts`.
- **Operativos/fundacionales**: `import-calles.ts` (idempotente, 40 calles), `import-padron.ts` (`datos/padron_socios.xlsx`, 278 filas al Libro 1; por defecto SOLO crea lo que falta; `--update-existing` pisa fichas; `--prune --yes` destructivo), `import-deuda.ts` (`datos/deuda.xlsx` -> 3076 cuotas `origin=import`, anclado a `DEBT_SNAPSHOT_DATE` 21/08/2026), `seed-holidays.ts` (feriados Ley 27.399; falla ruidoso si falta un año), `import-estatuto.ts` (one-shot idempotente: `datos/estatuto.pdf` -> documento institucional destacado; en prod va en la misma sesión que el deploy del módulo, `docs/10` §4.7), `generate-assets.ts` (logo/íconos/OG; resultados se commitean; no es del build).
- **Una sola vez / correctivo**: `fix-withdrawal-reasons.ts [--apply]` (reconcilia motivos de baja con el Excel; dry-run por defecto; pendiente en el VPS según docs, ver mapa 10).
- **Operativo en el VPS** (ya no en `scripts/`: viven en `deploy/`, y en el servidor corren desde copias de root en `/etc/sigev`): `deploy/backup/sigev-backup.sh` (crontab de root, 04:00: `mysqldump --single-transaction --routines` de `sigev`, `cbinfra`, `sir_database` + `tar` de `/var/sigev/{uploads,recibos}`, cifrado GPG AES256 con `/root/.sigev_backup_pass`, `rclone copy` a `gdrive:sigev-backups`, retención 30 días, escribe `LAST_OK` (644) en `/var/sigev/backups`; los volcados en claro viven en una carpeta privada `.trabajo-*`; las bases van primero; no crea carpetas; cuatro variables `SIGEV_BACKUP_*` solo para las pruebas) y `deploy/backup/sigev-backup-predeploy.sh` (antes de cada despliegue: solo la base `sigev`, verifica `-- Dump completed`, guarda 10 en `/var/backups/sigev-predeploy`).
- **Solo dev**: `dev/seed-unmatched.ts <monto> <email>` (fila de bandeja local para probar el reparto).
- **Pipeline de manuales (`scripts/docs/`)**: `build-docx.ts` (Markdown->Word con `docx`+`marked`), `update-toc.ps1` (actualiza el índice vía Word COM; sin Word queda sin calcular, `DOCS_SKIP_TOC`), `capture.ts` + `capture-plan.ts` (capturas con playwright-core sobre el Chrome instalado; exige dev server en `DOCS_CAPTURE_BASE_URL` y `SEED_TEST_PASSWORD`), `render-mermaid.ts` (PNG de los `.mmd` de `img/r1`, Mermaid desde cdnjs, necesita internet), `reset-test-passwords.ts` y `seed-docs-member.ts` (solo localhost; ficha ficticia 678 "Prueba Manuales, Socia").

## 8. Pruebas (`tests/`: 293 `*.test.ts` planos a `09f8560` + `helpers/` (2) + `integration/` (4); la rama de la pausa de correos suma cinco archivos nuevos: `email-kinds`, `email-pauses`, `email-pause-action`, `email-pause-grid`, `email-pause-view`, y extiende `email`, `admin-health`, `admin-health-screen`, `admin-digest`, `treasury-reminder`, `applications-cron`, `reports-notify`, `config-actions`, `status-badges` y `treasury-manual-collection`)
- **Suite principal**: `npm test` (= `vitest run`; `vitest.config.mts`: entorno node, `include: tests/**/*.test.ts`, **`TZ=UTC`** forzado, alias `@`). **No necesita `.env`, ni Docker, ni base**. Corrida de referencia 11/09/2026 (T7 §11): 297 archivos, 4183 casos, 14 casos / 4 archivos saltados (los de integración); sin skips en los 293. No medí duración (no corrí nada). `npm run test:watch` para iterar. No hay CI (ni `.github/`): `deploy/scripts/deploy.sh` no corre tests; las verificaciones manuales son `npx tsc --noEmit`, `npm run lint`, `npm run build`.
- **Integración**: `npm run test:integration` (`vitest.integration.config.mts`: `include: tests/integration/**`, `fileParallelism: false`). Necesita `sigev-db` arriba y migrada y `DATABASE_URL_TEST` (p. ej. la misma `mysql://sigev:sigev_dev@localhost:3306/sigev`); sin la variable los 4 archivos se saltean (`describe.skipIf`). Archivos: `receipt-sequence` (20 tx concurrentes, año 1999), `mp-apply-concurrency` (año 1999 también: por eso no corren en paralelo entre archivos), `unique-violation` (forma real del P2002 con el adapter: `meta.driverAdapterError.cause.constraint.index`), `unmatched-split` (año 1997; 5 partes vs timeout 5 s). **Escriben en la base real de desarrollo** (series de recibos de años 1997-1999): no correr dos carpetas de trabajo/ramas contra la misma `sigev-db` a la vez, ni integración en paralelo con otra corrida. No hay mock global de Prisma: los archivos mockean `@/lib/prisma` o inyectan el cliente.
- **Convenciones**: nombre `<area>-<tema>.test.ts` en kebab-case (prefijos mayores: treasury 28, reports 23, mp 20, application 15, reregistration 14, member 14, mi 11); se lanzan mocks con `vi.mock("@/lib/prisma", ...)` (146 archivos) y `vi.mock("next/cache")`; módulos puros reciben el cliente inyectado (por eso pasan sin `.env`).
- **Dobles compartidos** (`tests/helpers/`): `fake-users-db.ts` (`makeFakeUsersDb`: users/roles/userRoles/members/actionTokens en memoria; HONRA los `where` y emula ROLLBACK de `$transaction`; solo implementa las formas usadas y **tira ante una forma desconocida**), `split-fake-db.ts` (`splitFakeDb`, `p2002(index)` con la forma real del adapter: fees/payments/bandeja/exenciones para el reparto 4D). El resto de los fakes (~33 archivos) están definidos inline en cada test; el criterio del repo: un fake debe honrar el `where`, y una guarda se prueba por MUTACIÓN (borrarla y ver el test en rojo).
- **Tests de "fuente"** (leen código como texto/disco): T7 §11.1 lista 13: `admin-nav`, `public-nav`, `treasury-tabs`, `reports-headers`, `report-file-routes`, `institutional-documents-routes`, `news-images`, `section-tabs`, `dashboard-cards`, `applications-query`, `asociate-wizard-client`, `mp-subscription-status`, `reports-boundary` (KML del barrio vs constante). Además importan `node:fs` otros (document-storage, reports-storage, treasury-receipts-dir...). Los dos de pureza (`report-file-routes`, `institutional-documents-routes`) garantizan que la suite corra sin `.env`; los de CSP comparan `next.config.ts` con las constantes de las rutas. Tras cambiar `next.config.ts` hay que reiniciar el dev server antes de medir cabeceras.
- Pre-merge habitual (CLAUDE.md/docs/07): suite verde + `tsc` + lint + build; docs/07 registra 3232 tests (210 archivos) en el M7, T3 dice "unos 4169 casos" — cifras históricas, volver a medir.

## 9. Receta de despliegue (VPS compartido; Claude entra con `ssh vps-ciudadela`)
Los comandos se copian de **`docs/infra/runbook.md`**, nunca de memoria. `tests/deploy-files.test.ts` vigila ese archivo y todo `deploy/`.
- **Cómo corre**: usuario `sigev` (sin contraseña ni SSH), app en `/srv/sigev/app`, PM2 propio `pm2-sigev`, una instancia, solo `127.0.0.1:3006` (`deploy/ecosystem.config.cjs`). Root no ejecuta nada de `/srv/sigev`; todo lo de la app va con `sudo -u sigev -H …` (runbook 1.2).
- **`deploy/`**: `ecosystem.config.cjs`, `scripts/deploy.sh` (se niega si no es `sigev`; revisa `UPLOADS_DIR`/`RECEIPTS_DIR`/`BACKUP_DIR` del `.env` sin ejecutarlo; `git pull --ff-only`, `npm ci`, `migrate deploy`, seed con `NODE_ENV=production`, borra `.next/cache/fetch-cache`, build, `pm2 startOrReload`, `pm2 save`, verificación con la sonda `?force=no`), `cron/sigev.crontab` (las cinco tareas por `127.0.0.1:3006`, secreto en `/srv/sigev/.cron-header`), `backup/` (los dos scripts, ver §scripts) y `nginx/vecinalciudadela.ar.conf` (copia del archivo del servidor; `/api/cron/` devuelve 404).
- **Desplegar** (runbook 4.1): foto del estado, `/etc/sigev/backup-predeploy.sh` **siempre**, `deploy.sh` con `nohup` y log en `/root/sigev-deploy-*.log`, comprobación en solo lectura, bitácora del kit. Volver atrás: runbook 4.2. Restaurar la base: runbook 4.8.
- **Lo que no se aplica con el despliegue**: crontab de `sigev` (runbook 4.7), copias de `/etc/sigev` (4.8) y Nginx (4.9). El crontab de root tiene una sola línea, la del backup.
- **Reglas duras** (runbook 1.2 y 4.11; `docs/10` §4.3): nunca `db push`, nunca tocar `instances`, nunca PM2 como root, nunca reiniciar Nginx, no probar cobros en prod, backups verificados.
- **La mudanza** (del PM2 de root al usuario `sigev`): runbook sección 3, fases 0 y A a H; spec `docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md`.
- **Historia y lo propio de cada fase**: `docs/10` (§4.2 rearmado, §4.4 a §4.11 verificaciones por fase, §4.6 verificación post-deploy genérica, §4.8 Cloudflare 403 en subidas). Qué responde cada tarea programada y las escotillas `?force=1`: `docs/11` Parte H. Sandbox de MP: `docs/11` Parte J.
- Dominio/Nginx/Cloudflare: `docs/10` §1-2; relevamiento viejo del VPS: `docs/09`. Antes de tocar el VPS compartido leer `C:\git\vps-contabo\VPS.md` y su bitácora (regla global de Mariano).
- Volver atrás el código (runbook 4.2) no deshace migraciones: ojo con volver a antes de los cuatro espacios de actividades (`docs/10` §4.1) y a antes de `report_public_number`, que renumera los reportes (`docs/10` §4.9).

## 10. Documentación
- `docs/01` visión y alcance · `02` marco estatutario (REG-xx; crítico, prevalece sobre diseño propio) · `03` arquitectura/infra (parcialmente vieja: HALLAZGOS 5.1-5.4) · `04` modelo de datos · `05` flujos pantalla por pantalla · `06` integración MP (gateway, webhooks, conciliación) · `07` plan de etapas con CA (1443 líneas, fuente de estado) · `08` seguridad y privacidad (Ley 25.326) · `09` relevamiento del VPS (17/08/2026, parte `[PENDIENTE]` sin re-verificar) · `10` runbook producción · `11` MP sandbox, Turnstile, crontab, hechos medidos contra la API.
- `docs/manuales/`: `tecnica/T1..T7` (visión, arquitectura y código, instalación/deploy/operación, modelo de datos, tesorería+MP, módulos de dominio, seguridad/privacidad/calidad), `usuario/M1` operador, `M2` socio, `M3` vecino, `resumen/R1` tablas (con ER Mermaid en `img/r1/*.mmd|png`), `R2` resumen técnico, `word/*.docx` (12 generados y commiteados), `img/m1|m2|m3` (capturas, 35 en m1), `img/SIEMBRA.md`, `README.md` (sintaxis Markdown admitida: tablas hasta 8 columnas, sin HTML ni `#####`), `HALLAZGOS-2026-09-11.md` (118 líneas, 6 secciones: doc vs código; 20 filas "deuda", 44 "doc", 10 "duda" por mis `grep`). **Regla**: se edita el Markdown y se regenera con `npm run docs:build` (todos, o un archivo); al cerrar un módulo que cambie pantalla/regla/cron se actualiza el MD, se re-captura (`npm run docs:capture [m1] [-- --only NN]`, necesita dev server + usuarios de prueba) y se commitean MD+PNG+docx juntos, subiendo `version`/`date`.
- `docs/superpowers/specs` (31 archivos) / `plans` (34) / `verification` (1: `2026-09-02-colaborador-llave-verificacion.md`). Specs (fecha tema): 08-18 módulo 1 padrón; 08-19 módulo 2 sitio público; 08-20 módulo 3 ASOCIATE+MP y shell del panel; 08-21 módulo 4 tesorería; 08-22 4B MP; 08-23 4C notificaciones/salud; 08-24 módulo 5 panel socio; 08-25 actividades-mejora y módulo 6 re-empadronamiento; 08-27 paso DNI de ASOCIATE, exención de cuota, padrón electoral, visual home/admin; 08-28 actividades-visual, configuración-visual, salud-visual, ubicación; 08-29 actas-visual, documentos institucionales, invitación perdida (diagnóstico), usuarios-roles; 09-01 admisión ASOCIATE y reportes; 09-02 llave colaborador, nav móvil de /mi, pestañas de sección; 09-10 reparto de bandeja (4D); 09-11 documentación-manuales y pagos ajenos; 09-12 IPN legacy 200. Los plans espejan cada spec (más 5A/5B separados y los 3 de reportes). `.superpowers/` (informes sdd, siembra) está gitignored: no existe en el repo clonado.
- Otros: `README.md` (muy desactualizado, ver mapa 10), `AGENTS.md` (regla autogenerada de Next).
- Datos: `datos/padron_socios.xlsx` (278 filas), `deuda.xlsx`, `calles_inicial.csv`, `estatuto.pdf`; NO se abrieron.
