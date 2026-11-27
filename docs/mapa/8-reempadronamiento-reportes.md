# Mapa 8 — Re-empadronamiento, cartelera, cierre de libro y Reportes

Estado del código: `main` en `09f8560`. Orienta; el código manda. Lo que dice "leído" se leyó en el
fuente; lo que dice "hojeado" se miró por encima (pantallas de presentación pura). Las rutas son
relativas a `C:\git\ciudadela`.

---------------------------------------------------------------------------------------------------
# PARTE A — Re-empadronamiento (Art. 9° bis), cartelera (Art. 5° ter) y cierre del Libro (Art. 40)

## A.1 Qué cubre

El superadmin **convoca** (con acta) un proceso que congela la cohorte de adherentes vigentes; los
socios se presentan por el wizard público `/reempadronate` (o en el mostrador); la Comisión valida,
observa o rechaza; vencida la 2ª instancia se declaran **bajas en lote** con acta; los que no tienen
casilla de correo se notifican por **cartelera** (lote, 20 días hábiles); al final el **cierre
transaccional del libro** migra a los vigentes al Libro N+1 renumerados 1..N por antigüedad.

Archivos:
- Dominio: `src/lib/reregistration/` (`rules.ts`, `service.ts`, `current.ts`, `presentation.ts` +
  `presentation-rules.ts`, `close.ts`, `close-book.ts`, `withdrawals.ts`, `withdrawal-confirm.ts`,
  `resume-link.ts`) y `src/lib/board/` (`business-days.ts`, `notice.ts`, `notice-pdf.ts`).
- Público: `src/app/(public)/reempadronate/` (`page.tsx`, `actions.ts`, `reempadronate-wizard.tsx`,
  `step-data|documents|oath.tsx`, `resend-link-form.tsx`, `wizard-shared.ts`, `retomar/[token]/page.tsx`).
- Admin: `src/app/admin/reempadronamiento/` (tablero `page.tsx` + `board-panels.tsx` +
  `process-stepper.tsx` + `second-instance-form.tsx`; `convocar/`, `presentaciones/` (+`[id]/`),
  `presencial/`, `avisos/`, `cierre/` (+`confirmar/`)). Rutas API: `src/app/api/admin/reempadronamiento/avisos/[id]/pdf/route.ts`
  y `.../presentaciones/[id]/documentos/[docId]/route.ts`.
- Feriados: `src/app/admin/configuracion/{feriados-panel.tsx,holidays-form.tsx,actions.ts (createHolidayAction/deleteHolidayAction),page.tsx}`,
  siembra `scripts/seed-holidays.ts`. Cola: `src/lib/admin/presentation-queue.ts` (vistas
  pendientes / sin-presentar / observadas / resueltas).
- Spec: `docs/superpowers/specs/2026-08-25-modulo-6-reempadronamiento-design.md`; reglas REG-21..29 en `docs/02`.

## A.2 Estados y transiciones

**`ReregistrationProcess.status`** (enum: `preparing, first_instance, second_instance, closing, closed`).
Lo que el código REALMENTE escribe:
- `activate` crea el proceso **directo en `first_instance`** (servicio `reregistration.activate`, solo superadmin).
- `startSecond`: `first_instance → second_instance` con `updateMany where status: first_instance` (cerrojo) y `secondEndsAt = secondEndsAt(hoy)`.
- `closeBook`: `second_instance → closed` (con `closeMinuteId`).
- **`preparing` y `closing` no los escribe NINGÚN código** (grep). Solo se leen: están en `LIVE_PROCESS_STATUSES`,
  en `process-stepper.tsx` y `board-panels.tsx`. El stepper muestra "Cierre" pero no hay estado que lo marque.
- Cuál es el proceso vivo: clave `Configuration` `reempadronamiento_proceso_id` (STRING, `CONFIG_KEYS.reregistrationProcessId`),
  escrita en `activate` y borrada en `closeBook`. Solo un proceso vivo a la vez (guarda adentro de la transacción de `activate` y pre-chequeo en la action).

**`Presentation.status`** (`pending, submitted, observed, validated, rejected, withdrawn`; unique `[processId, memberId]`):
- `pending`: nace al convocar (una fila por cohortado, `createMany`).
- `pending|observed → submitted`: `presentations.submit` (web, `channel=web`) o `registerInPerson` (mostrador, `channel=in_person`). `submittedAt` se conserva si ya existía (la subsanación NO lo pisa: es la prueba del plazo). Re-enviar sobre `submitted|validated` contesta ok idempotente (`firstSubmission:false`).
- `submitted|observed → validated`: `validate` (transacción: updateMany + escribe la ficha vía `memberWriter` fabricado sobre `tx` con `writerOn`). Si el email choca con una cuenta ajena (`MemberWriteError email_conflict`) la transacción vuelve atrás y queda sin validar.
- `submitted|observed → observed`: `observe` (nota obligatoria ≤500, `OBSERVATION_MAX`). `→ rejected`: `reject` (nota opcional). `rejected → observed`: `unreject`.
- `pending|observed|rejected → withdrawn`: `withdrawals.declareBatch` (`WITHDRAWABLE_STATUSES`; `submitted` y `validated` se rechazan a propósito).
- Editable por el vecino: `EDITABLE_STATUSES = pending, observed` (+ proceso en `first_instance|second_instance`, vía `editabilityOf`).
- Todas las decisiones son `updateMany` con el estado de origen en el `where`; `count !== 1` → `ALREADY_DECIDED`. No hay mutex.

**`BoardNotice`** (cartel físico; sin enum de estado: se lee de `postedAt`/`dueAt`): nace "preparado" (`postedAt=null`) → `post` estampa `postedAt` (día civil de fijación) y `dueAt` (= `businessDayEnd(postedAt, 20, feriados)`) con `updateMany where postedAt: null`, y **congela la nómina** en filas `Notification` (`via=board, status=posted_board, boardFrom/boardTo`). `kind`: `first_instance` (nace en `activate`), `second_instance` (nace en `startSecond`), `withdrawal` (a pedido: `openWithdrawalNotice`), `other` (rebote tardío: `openOther`). Un aviso solo se crea si hay destinatarios sin casilla utilizable.

**Quién dispara qué**: convocar / 2ª instancia / fijar cartel / bajas / reintento de avisos de baja / cartel de bajas / cierre / ABM de feriados = **superadmin**. Validar, observar, rechazar, deshacer rechazo, carga presencial, sumar un rebote a cartelera (`addToBoardNoticeAction`), ver documentos y PDF de cartelera = **admin**. Nada es automático: no hay cron en esta área (ver A.12).

## A.3 Rutas, pantallas, actions y guardas

Guarda real = `requireAdmin()` / `requireSuperadmin()` (`@/lib/auth/require-admin`) en CADA page y action (el layout no autoriza). El tablero llama a las dos (`requireSuperadmin` solo para pintar botones).

| Ruta | Guarda | Qué hace |
|---|---|---|
| `/admin/reempadronamiento` | admin (display superadmin) | tablero: veredicto, stepper, contadores, panel de no notificados, `BoardNoticesPanel`, formulario 2ª instancia |
| `/admin/reempadronamiento/convocar` | superadmin | `callProcessAction` (acta + fechas; valida que el plazo no nazca vencido con `hasExpired`; descarta el acta creada si falla) |
| `.../presentaciones` y `[id]` | admin | cola + ficha con visor de documentos; actions validate/observe/reject/unreject (auditan `presentation_validate|observe|reject|unreject`; observe/reject mandan correo con `currentDeadline`; validate manda verificación de casilla nueva con los limiters `verificationMemberLimiter/ActorLimiter`) |
| `.../presencial` | admin | `uploadInPersonDocumentAction` + `registerInPersonAction` (audita `presentation_document_upload`, `presentation_submit`; manda constancia con llave de retome) |
| `.../avisos` (actions) | `postBoardNoticeAction` superadmin; `addToBoardNoticeAction` admin | fijar cartel (fecha ≤ hoy, trae feriados de DB) / sumar rebote |
| `/admin/reempadronamiento/cierre` | superadmin | checklist etapa A + lote de bajas (etapa B) + bajas sin notificar |
| `.../cierre/confirmar` | superadmin | vista previa del cierre + formulario (etapa C) |
| `GET /api/admin/reempadronamiento/avisos/[id]/pdf` | admin | PDF del cartel (audita `board_notice_pdf`), `no-store`, CSP sandbox, **sin entrada en `next.config.ts`** |
| `GET /api/admin/reempadronamiento/presentaciones/[id]/documentos/[docId]` | admin | documento DNI/anexo, audita `presentation_document_view` en CADA vista; entrada en `next.config.ts` con `frame-ancestors 'self'` + `X-Frame-Options SAMEORIGIN` (el visor lo framea) |
| `/reempadronate`, `/reempadronate/retomar/[token]` | público | ver A.9 |

Actions del cierre (`cierre/actions.ts`): `declareWithdrawalsAction` (flujo de **dos pasos**: primer POST devuelve `confirm` con `token = withdrawalConfirmToken(ids, acta)`; segundo POST con `confirmar=1` y mismo token ejecuta; si cambió la selección/acta vuelve a pedir confirmación con `changed`), `retryWithdrawalNoticesAction`, `openWithdrawalNoticeAction`. Cierre (`cierre/confirmar/actions.ts`): `closeBookAction`.

Auditoría (strings en dominio, no en la action): `reregistration_call`, `reregistration_second` (con `failedIds/blockedIds/deferredIds`; `CALL_AUDIT_ACTION` etc. en `service.ts`), `reregistration_withdrawal` (entity `member`) y `reregistration_withdrawal_retry` (`withdrawals.ts`), `board_notice_post|other|withdrawal|pdf` (`board/notice.ts`), `book_close` (entity `book`, vía **`auditStrict`** DESPUÉS del commit; si falla redirige con `?asiento=0`). El tablero lee `detail.boardCount` del asiento de convocar/2ª para el tamaño del lote.

## A.4 Módulos de dominio (qué exporta cada uno, único escritor)

- **`rules.ts`** (puro; solo tipos de Prisma): `FIRST_INSTANCE_DAYS=30`, `SECOND_INSTANCE_DAYS=10`, `APPEAL_DAYS=30`; `firstEndsAt / secondEndsAt / appealUntil` (devuelven mediodía UTC del último día civil, INCLUSIVE); **`hasExpired(deadline, now)`** (día civil vs día civil, estricto: el día del vencimiento no venció); `COHORT_CATEGORY="adherent"`, `COHORT_STATUSES=[active,suspended]`, **`isCohortMember`**; `emailUsable` (sexta copia del criterio, deuda conocida); `lookupVerdict` (`not_found` único, `already_submitted`, `eligible`; `observed` va a `already_submitted` a propósito); `canStartSecond`, **`canPrepareClose`** (`second_instance` + `secondEndsAt` vencido por `hasExpired`), `currentDeadline` (devuelve `null` si no hay instancia corriendo **o si el plazo ya venció**), `wizardOpen` (solo mira el estado).
- **`service.ts`** (`reregistration`, DB y mailer inyectados): `activate` (transacción: proceso + `presentation.createMany` por cohortado + `boardNotice first_instance` si hay sin casilla + upsert de la clave de config; DESPUÉS del commit manda correos), `startSecond` (cerrojo; los destinatarios son los que no están en `submitted|validated`, `observed`/`rejected` incluidos), `counters`, `daysUntil`. Presupuesto de correos **dimensionado a la cohorte** (`makeMailBudget(max(n,1))`), no el tope de 50. Devuelve `failedIds/blockedIds/deferredIds`; `ALLOWLIST_BLOCK_CODE` = bloqueado, devuelve el cupo, no es fallo. `LIVE_PROCESS_STATUSES`.
- **`current.ts`**: `openWizardProcess(db)` — lee la clave de config SIN caché y exige `wizardOpen`. Es la guarda; `getActiveReregistration` en `src/lib/config.ts` es la versión cacheada (tag `config`) solo de display.
- **`presentation.ts`** (`presentations`, único escritor de `Presentation` para el vecino y la Comisión; reexporta `presentation-rules.ts`): `claim` (rota la llave y la persiste en el acto), `saveData`, `submit`, `findByToken` / `openForEdit`, `mintResumeToken` + `commitResumeToken` (acuñar → ENVIAR → persistir), `validate`, `observe`, `reject`, `unreject`, `registerInPerson`, `openForCounter`, `searchCohort`. `PresentationDeps.writerFor` inyectable.
- **`presentation-rules.ts`** (puro, importable desde cliente): `presentationDocsComplete`, `presentationDataComplete`, `editabilityOf`, `documentSlotFill`, `PRESENTATION_MAX_ANNEXES=2`, `REREGISTRATION_NEIGHBOURHOOD="Ciudadela"` (la action lo escribe, no lo lee del form; el mostrador lo precarga editable), textos `LINK_DEAD/NOT_EDITABLE/PROCESS_CLOSED`.
- **`close.ts`** (puro): `planMigration`, `closeBlockers`, `unresolvedPresentationsWhere`, `cohortNotTerminalWhere` (los dos `where` bloqueantes, compartidos con checklist, vista previa y transacción), `MIGRATING_STATUSES=[active,suspended]` (todas las categorías), `WITHDRAWAL_DEBIT_CALL_BUDGET=25`, `debitBudgetBlock`, tipo `NoticeTrace`. Bloquean: `unresolved_presentations` y `cohort_not_terminal`; advierten: `arrears_candidates`, `board_in_progress`; un contador en 0 nunca bloquea.
- **`close-book.ts`**: `closeBookService.preview(processId)` y `.closeBook({processId, minuteId, actorId})`, `assertDensePlan`, constantes de auditoría. Ver A.7.
- **`withdrawals.ts`** (`withdrawals`): `listPendingWithdrawals`, `listUnnotifiedWithdrawals` (acota por `withdrawalNotifiedAt: null`, no por estado del socio), `closeChecklist`, `countDebitCalls`, `declareBatch`, `notifyWithdrawal`, `appealWindowOpen`. `pendingWhere` (adherente vigente + `WITHDRAWABLE_STATUSES`) lo comparten lista y revalidación. Reexporta `WITHDRAWAL_DEBIT_CALL_BUDGET`/`debitBudgetBlock`. `ARREARS_THRESHOLD_MIRROR=4` / `ARREARS_CATEGORIES_MIRROR=[active,collaborator]` espejan `treasury/rules.ts` (un test las compara).
- **`board/notice.ts`** (`boardNotices`): `listRecipients` (nómina VIVA hasta fijar), `load`, `post`, `openOther`, `openWithdrawalNotice`, `openOtherNoticeId`, `effectiveKind` (`other` resuelve a 1ª o 2ª según `secondEndsAt`), `coverageNotice(holidays, from)` (aviso preventivo de calendario sin cobertura, horizonte 60 días), `NOTICE_TYPE_BY_KIND`, constantes de auditoría. `AUDIENCE` por kind enumera estados de presentación (1ª: todos; 2ª: pending/observed/rejected/withdrawn; baja: withdrawn; other: pending/observed/rejected). `listRecipientsWith` excluye a quien ya figura en una `Notification via=board` del proceso (con `kind` igual salvo `other`, que mira todos). Mutex en memoria por proceso para `openOther` y `openWithdrawalNotice`.
- **`board/notice-pdf.ts`**: `renderBoardNoticePdf` (pdf-lib A4; solo número de socio y nombre; pie con fijado/retirado para completar a mano).

## A.5 Plazos: las dos aritméticas

- **Días corridos** (30 / 10 / 30 recurso; también los 90 del Art. 40, que no se computan en ningún lado del código): `src/lib/reregistration/rules.ts`. Suma 24 h sobre el mediodía UTC del día civil argentino (`civilDayOf` de `@/lib/treasury/periods`). No importa feriados.
- **Días hábiles** (20, cartelera Art. 5° ter): `src/lib/board/business-days.ts`, `businessDayEnd(postedAt, days, holidays)`. Lunes a viernes menos los feriados inyectados; el día de fijación no cuenta. Los "puentes" turísticos NO son feriados.
- **Comparador único**: `hasExpired` (rules.ts). Lo usan `activate`'s action, `startSecond`, `canPrepareClose`, `currentDeadline`, `appealWindowOpen`, el filtro de avisos abiertos del checklist, el tablero. `daysUntil` (service.ts) es derivado de pantalla.
- **Tabla de feriados** `holidays` (`date` unique al mediodía UTC; `label`). ABM en `/admin/configuracion` (superadmin; año 2020..hoy+5; solo se borran feriados de hoy en adelante; audita `holiday_create|holiday_delete`). `scripts/seed-holidays.ts` sembró 2026 y 2027.
- **Falla ruidosa** (`business-days.ts`): `HolidayCoverageError` si el cómputo pisa un año con CERO filas (la Ley 27.399 fija 9 feriados fijos, así que cero = nadie cargó); `HolidayFormatError` si un feriado no es mediodía UTC canónico (`canonicalHolidayDay`). `boardNotices.post` calcula `dueAt` ANTES de abrir transacción y traduce ambas excepciones a un mensaje al operador. No cubre un año cargado a medias (aceptado, escrito).
- **Fecha fehaciente**: por correo = al enviarse (`appealUntil(at)`); por cartelera = `dueAt` (cumplimiento del plazo), `appealUntil(dueAt)`. `post` de un cartel `withdrawal` estampa `withdrawalNotifiedAt=dueAt` y `appealUntil` en las presentaciones `withdrawn` sin estampar (misma transacción que las filas `Notification`). Un correo fallado/bloqueado/diferido NO estampa nada.

## A.6 Wizard público (captcha, llaves, rate limits)

Cuatro pasos (`TOTAL_STEPS=4`: Identificate, Tus datos, Documentación, Declaración jurada). Primitivas compartidas con ASOCIATE: `Field`, `NavButtons` (`../asociate/wizard-ui`), `StreetPicker`, `streetLabel`/`CONTROL_HEIGHT`/… (`../asociate/wizard-shared`). **REEMPADRONATE no importa `ChoiceCard` ni `ProcessRail`** y conserva su stepper inline.
- Paso 1 `lookupAction`: orden = `openWizardProcess` → `reregistrationLookupLimiter.allows(ip)` (5/15 min por IP) → **Turnstile** → zod DNI `^\d{7,9}$` → `record(ip)` → buscar socio+presentación → `lookupVerdict`. `eligible` hace `presentations.claim` (rota y persiste la llave) y devuelve nombre enmascarado (`maskedName`, módulo `members/masked-name`) + llave. No precarga datos por este camino.
- Pasos 2-4 (`savePresentationDataAction`, `uploadPresentationDocumentAction`, `submitPresentationAction`): **sin Turnstile**, solo `publicTokenLimiter.check(ip)` (30/h) + la llave en el form (`token`). Subida de documentos: tope 10 MB (`MAX_DOCUMENT_BYTES`), `DOC_TYPES = dni_front, dni_back, annex` (anexos máx. 2; frente/dorso se reemplazan), se guarda con `documentStore.savePresentationDocument` (Document `ownerType=presentation`; **no pasa por sharp**).
- Envío: exige checkbox `oath=on`; la constancia por correo rota la llave (acuñar → enviar → persistir); audita `presentation_submit` sin usuario (canal web).
- Reenvío del enlace (`resendPresentationLinkAction`): Turnstile → zod → `reregistrationResendLimiter` (3/h por DNI) → `after()` hace búsqueda + correo (anti-enumeración por texto, tiempo y cupo). Si la presentación está `observed` manda `presentation_observed` con `currentDeadline`.
- El nombre NO se pide ni se edita; el DNI y la categoría/estado/ingreso no se escriben desde pantalla pública. La ficha se escribe recién al validar.
- Retome: `/reempadronate/retomar/[token]` (`findByToken`, `robots noindex`); no editable → `StatusScreen`; con token muerto ofrece `ResendLinkForm` (con Turnstile).
- Con proceso cerrado o sin proceso, `/reempadronate` muestra cartel; `asociate/actions.ts` (líneas ~198 y ~449) y `app/mi/page.tsx` leen `openWizardProcess` para suspender altas web y mostrar la tarjeta.

## A.7 El cierre del libro

Tres etapas y solo la última es una transacción:
1. **Checklist (etapa A)** `withdrawals.closeChecklist(processId)` → 4 precondiciones (siempre las 4) + avisos de cartelera abiertos (`postedAt` nulo o `dueAt` no vencido por `hasExpired`).
2. **Bajas en lote (etapa B)** `declareBatch`: orden = presupuesto de red (`debitBudgetBlock`, antes de tocar a nadie; la action lo aplica además ANTES de crear el acta) → por socio revalida contra la base (validated/submitted/withdrawn/ya-no-adherente se rechazan con texto propio) → `withdrawWithDebits.withdraw({reason:"not_reregistered", minuteId, detail})` (la cancelación de débito MP corre después de su commit) → `updateMany` presentation→`withdrawn` (balde `unstamped` si falla) → `audit` por persona. Después la action llama `notifyWithdrawal` por cada una con `makeMailBudget`: `email` (estampa `withdrawalNotifiedAt` y `appealUntil(at)`), `board` (sin casilla: queda para el cartel `withdrawal`), `deferred|blocked|failed|skipped`. Acta descartada si no se declaró ninguna (`discardUnusedMinute`). Un error de baja deja al socio como socio.
3. **Cierre (etapa C)** `closeBook` (`close-book.ts`), un mutex `book-close:{processId}` más una `$transaction` con **`timeout: 15_000`** (no 5 s), CERO red. Orden: (0) lee proceso (`closed` → error; `!canPrepareClose` → error; libro no `open` → error) y el acta; (1) **revalida** `unresolvedPresentationsWhere` + `cohortNotTerminalWhere` (en serie) con `closeBlockers`; (2) **foto**: un `updateMany` por combinación `MemberStatus × MemberCategory` (todas las del enum, vía `@/generated/prisma/enums`) estampando `statusAtClose/categoryAtClose` en `Membership`, y `count(statusAtClose null)` debe ser 0; (3) lee `bookMemberships` y filtra `MIGRATING_STATUSES`; (4) cierra el libro (`closedAt`, `closingMinuteId`); (5) crea Libro `number+1` `open` (`openingMinuteId`); (6) si no hay candidatos aborta ("un libro vacío no es un libro"); (7) `planMigration` + **`assertDensePlan`**; (8) `membership.createMany` y `movement.createMany` (`book_migration`, fecha del acta); (9) proceso → `closed` + `closeMinuteId`, borra la clave de config; (10) cuenta bajas. Abortos decididos = `CloseAborted` → `{ok:false,error}`; cualquier otro fallo se loguea y devuelve mensaje genérico ("no se escribió nada").
   - Ventanas de concurrencia ACEPTADAS y documentadas en la cabecera de `close-book.ts` (un alta aprobada en el mismo instante puede caer en el libro cerrado sin foto; la foto — `UPDATE` con lectura actual — y la migración — snapshot REPEATABLE READ — pueden leer versiones distintas de una persona). Detectables con `Membership` de libro cerrado con `statusAtClose` null.
   - **Renumeración `planMigration`**: orden por día civil argentino de `joinedAt` ASC, luego `oldNumber`, luego `memberId`; `newNumber = índice+1`; `joinedAt` nunca se toca. Decorar-ordenar-desdecorar para no crear un `Intl.DateTimeFormat` por comparación.
   - Action `closeBookAction`: superadmin, exige `confirmar=1`, re-chequea estado/bloqueos antes de crear el acta, resuelve el acta (`resolveMinuteId`), `closeBookService.closeBook`, `auditStrict(book_close)`, `revalidatePath` + `updateTag(CACHE_TAGS.config)`, redirect con resumen. El formulario (`confirm-close-form.tsx`) abre con `MinutePicker defaultMode="new"` y nombra el acta; la vista previa muestra mapeo viejo→nuevo.
   - **Anexo de notificaciones de las bajas (REG-23)**: es `NoticeTrace[]` en pantalla (`withdrawal-batch.tsx`, `noticesByMember` en `withdrawals.ts`: correo acotado por `createdAt >= process.createdAt`, cartelera por aviso del proceso; entran los 5 tipos del proceso). **No encontré ningún export/descarga del anexo** (grep `anexo`: solo texto).

## A.8 Cartelera

Ver A.2/A.4/A.5. Puntos finos: la nómina es VIVA hasta que se asienta la fijación (se asienta el mismo día que se cuelga; los que reciben casilla mientras tanto quedan afuera); `openOther`/`openWithdrawalNotice` reutilizan el aviso del mismo kind sin fijar (`findOpenNotice`); `post` rechaza fijar dos veces (`postedAt: null` en el `where`). `Notification.boardNoticeId` es `onDelete: SetNull` (no hay pantalla que borre carteles; HALLAZGOS 4.11).

## A.9 Archivos y documentos

Documentos de presentaciones: tabla `Document` (`ownerType="presentation"`), `UPLOADS_DIR`, servidos por la ruta autenticada del admin (auditada por vista). Se guardan tal cual (deuda de `docs/08`: no re-codifica). PDF del cartel: sin datos personales más que número y nombre.

## A.10 Tablas de Prisma que toca

`ReregistrationProcess`, `Presentation`, `BoardNotice`, `Holiday`, `Notification` (filas de cartelera y de correo; `boardNoticeId`), `Configuration` (clave del proceso), `Member` (solo en `validate`, vía `memberWriter`, y por `withdrawWithDebits`), `Book`, `Membership` (foto + migración), `Movement` (`book_migration`; las bajas por `withdrawWithDebits`), `Minute`, `Document`, `AuditLog`, `ActionToken` (verificación de casilla tras validar), `MpSubscription` (`countDebitCalls`, vía `isNotCancelled`), `Fee` (checklist de mora).

## A.11 Pruebas

Todos unitarios con **dobles en memoria**; NO hay tests de integración de esta área (`tests/integration/` solo tiene MP/recibos/unique-violation). El cierre contra MariaDB real se midió a mano en el simulacro (docs/07).
- `tests/reregistration-rules.test.ts` (tabla de plazos/cohorte/veredicto), `reregistration-service.test.ts` (activate/startSecond con deps fakes; qué va adentro/después del commit), `reregistration-presentation.test.ts` y `presentation-decisions.test.ts` (Db fake; llave rota, validar vía writer), `presentation-actions.test.ts` (guardas `requireAdmin` y orden), `presentation-document-route.test.ts`, `reregistration-actions.test.ts`, `reregistration-withdrawals.test.ts` (el más grave; incluye comparación de los espejos de mora), `reregistration-close.test.ts` (planMigration, blockers), **`reregistration-close-book.test.ts`** (doble que HONRA los `where` literalmente y REVIENTA con una forma desconocida; concurrencia de dos cierres; `assertDensePlan`), `reregistration-close-book-actions|-screen`, `reregistration-close-actions|-screen|-minute`, `reregistration-board-screen`, `reregistration-labels`, `reempadronate-lookup|-neighborhood|-resume-key`, `board-business-days`, `board-notice`, `board-notice-pdf`, `board-actions-auth` (la guarda `require*` corta antes de tocar el dominio), `holiday-actions`, `members-withdraw-with-debits`.
- Pruebas de fuente / de pantalla: los `*-screen.test.ts` renderizan componentes con dobles; solo `report-file-routes` y `reports-boundary` leen fuente/archivos con `readFileSync` (la comparación contra `next.config.ts` y contra el KML). `@/lib/prisma` se mockea con `{prisma: {}}` en los módulos que lo importan (trampa documentada).

## A.12 Cruces y zonas de choque

- **ASOCIATE** (`src/app/(public)/asociate/actions.ts`, `page.tsx`, portada, `src/lib/config.ts getActiveReregistration`, `app/mi/page.tsx`): suspenden altas y muestran la tarjeta leyendo `openWizardProcess`/`currentDeadline`. Cualquier cambio en `wizardOpen` o `currentDeadline` los mueve a todos. `asociate/wizard-ui.tsx`, `street-picker`, `wizard-shared` son compartidas: se extienden aditivamente.
- **members**: `members/write.ts` (`makeMemberWriter`, `MemberWriteError`, `sameAddress`), `members/withdraw-with-debits.ts` (comparte con el lote de cesantía por mora), `members/minute-form.ts` (`MinutePicker`, `resolveMinuteId`, `discardUnusedMinute`; `discardUnusedMinute` cuenta como referente `processesCalled/Closed` y `reportsFiled`), `members/service.ts requireOpenBook`, `members/labels.ts` (`BOARD_NOTICE_KIND_LABELS`, `PROCESS_STATUS_LABELS`, `minuteName`), `members/electoral.ts` (antigüedad por `joinedAt`).
- **actas**: crear acta nueva en `callProcessAction`, bajas y cierre; se descarta si la operación falla.
- **email/mp**: plantillas en `src/lib/email/templates.ts` (`reregistrationCallEmail|SecondEmail`, `presentationReceived|Observed|Rejected`, `withdrawalDeclaredEmail`), `mailer.sendToMember`, `batch-cap`, `ALLOWLIST_BLOCK_CODE`; `mp/subscription-status.isNotCancelled`.
- **Socios/libros**: `src/lib/members/books.ts` lee la foto `statusAtClose/categoryAtClose` (pestañas Libros/Histórico de `/admin/socios`); el cierre escribe esas columnas y los `Membership` del libro nuevo.
- **Cron**: ninguno actúa sobre el re-empadronamiento (todo es manual). `reconcile`/devengo no se tocan.

## A.13 Trampas

1. `preparing` y `closing` son estados fantasma (nadie los escribe). No esperar un estado "closing" entre la 2ª instancia y el cierre: `closeBook` exige `second_instance`.
2. `wizardOpen` solo mira el estado; **el wizard público sigue aceptando presentaciones después de vencidos los plazos** hasta que el proceso pase a `closed` (no hay chequeo `hasExpired` en `openWizardProcess`/`editabilityOf`). Lo que sí cambia al vencer: `currentDeadline` devuelve `null` (las pantallas dejan de citar fecha) y habilita `canPrepareClose`.
3. Nunca comparar plazos con `>` sobre el instante: usar `hasExpired`. Las fechas del proceso son mediodía UTC del día civil.
4. Feriados: construir con `civilDateUtc`/`parseCivilDate`; una fila a medianoche UTC rompe la cobertura calladamente (el módulo lo detecta y falla).
5. Módulos `"use server"` no pueden exportar constantes (rompe el build): por eso las constantes de auditoría viven en el dominio.
6. `@/lib/prisma` tira sin `DATABASE_URL`: `rules.ts`, `close.ts`, `presentation-rules.ts`, `business-days.ts` deben seguir sin importarlo; `service/close-book/withdrawals/notice` reciben la base inyectada pero exportan un singleton al final.
7. Una fila de cartelera estampa la fecha fehaciente solo en `post`; un correo fallado no estampa. No "arreglar" estampando de más.
8. Premisa de un solo proceso: los mutex (`book-close`, `board-other`, `board-withdrawal`) son en memoria.
9. `MinutePicker` abre en "acta existente" en `convocar` y en el formulario de bajas (los dos de este área); solo el del cierre y el de reportes usan `defaultMode="new"` (HALLAZGOS 2.7).
10. `declareWithdrawalsAction` crea el acta recién en el segundo POST (confirmado); si `declareBatch` devuelve error o 0 bajas, descarta el acta.
11. Corolario del cierre: no se puede cerrar con una presentación `submitted/observed` ni con adherentes vigentes sin `validated` (hay que declararles la baja antes).

## A.14 Diferencias docs vs código

- **REG-22** (`docs/02`): "dispara las notificaciones de 2ª instancia automáticamente al vencer la 1ª (con confirmación del admin)". El código no tiene ningún disparo automático: `startSecond` es manual (superadmin, con tilde `force` si no venció). La spec 6A/6B lo decidió así.
- **REG-26 (180 días a elecciones) y REG-27 (90 días Art. 40)**: no hay validación ni cuenta regresiva; `igjApprovedAt` y `estimatedElectionAt` son solo informativos (coincide con `docs/07`, que lo dice; `docs/02` no).
- **REG-23** "el sistema genera el borrador del anexo del acta": hay una vista en pantalla (`NoticeTrace`), no un documento exportable.
- `docs/04` (modelo de datos) habla de `recurso_hasta`/`baja_declarada`/`notificada_at`; el código tiene `Presentation.withdrawalNotifiedAt` y `appealUntil`. `board_notices` ni `fee_exemptions` están en `docs/04` (HALLAZGOS 4.1).
- Schema dice `closing` = "tramo entre vencimiento y cierre": no se implementó como estado.
- `next.config.ts`: la CSP del PDF de cartelera y de los recibos no se repone (HALLAZGOS 2.5); CLAUDE.md lo presenta como lección general.

## A.15 Deuda y pendientes visibles

- `emailUsable` sigue copiada ~6 veces.
- Documentos de presentación sin re-codificar (EXIF/GPS) — `docs/08`.
- Sin entrada de `next.config.ts` para `/api/admin/reempadronamiento/avisos/:id/pdf`.
- `closing`/`preparing` sin escritor; sin export del anexo; sin cancelar proceso (por eso `callProcessAction` impide que nazca vencido).
- Pendiente operativo de 6A: `scripts/fix-withdrawal-reasons.ts` en el VPS.
- Ventanas de concurrencia del cierre (A.7) aceptadas.
- Sin tests de integración contra MariaDB para convocar/bajas/cierre.

---------------------------------------------------------------------------------------------------
# PARTE B — Reportes (Módulo 7): reclamos e iniciativas de vecinos

## B.1 Qué cubre

Registro (no tickets) de reclamos (Art. 2 inc. g, se presentan ante un organismo) e iniciativas (Art. 6 Derechos 2, las trata la Comisión) que envía un vecino (con DNI) o un socio (desde `/mi`). Admin: cola, ficha, mapa, PDF, marcar presentado / desestimar. Spec: `docs/superpowers/specs/2026-09-01-reportes-design.md`.

Archivos:
- Dominio `src/lib/reports/`: `catalog.ts`, `rules.ts`, `claim.ts`, `number.ts`, `service.ts`, `storage.ts`, `images.ts`, `file-response.ts`, `notify.ts`, `retention.ts`, `pdf.ts`, `static-map.ts`, `boundary.ts`. Más `src/lib/admin/reports-queue.ts` (vistas/filtros/URL) y `reports-query.ts` (`reportWhere`, `countByView`, `availableYears`, `REPORT_LIST_SELECT`, `reportPhotos`, `reportPlaceLabel`).
- Público `src/app/(public)/reportes/` (`page.tsx` landing con `yearStats`, `nuevo/page.tsx`, `nuevo/[claim]/page.tsx`, `actions.ts`, `report-wizard.tsx`, `step-start|identity|report.tsx`, `report-done.tsx`, `category-grid.tsx`, `file-slot.tsx`, `location-picker(.tsx/-loader)`, `snapshot.ts`, `wizard-shared.ts`).
- Socio `src/app/mi/solicitudes/reportes/` (`page.tsx` lista, `nuevo/page.tsx`, `nuevo/[claim]/page.tsx`, `actions.ts` con `startMemberReportAction`). Reusa el MISMO `ReportWizard` y las actions de subida/envío del público.
- Admin `src/app/admin/solicitudes/reportes/` (`page.tsx` cola, `[id]/page.tsx` ficha + `file-form.tsx` + `dismiss-form.tsx` + mini-mapa, `mapa/page.tsx` + `reports-map.tsx`, `actions.ts`).
- API: `GET /api/admin/reportes/[id]/archivos/[fileId]`, `GET /api/admin/reportes/[id]/pdf`, `GET /api/mi/reportes/[id]/archivos/[fileId]`.

## B.2 Estados y transiciones

`ReportStatus`: `draft → received → filed | dismissed`. Todas son `updateMany` con el estado de origen en el `where`; `count===0` devuelve un único mensaje (`REPORT_MESSAGES.notPending` / `notDraft`) tanto para "ya resuelto" como "no existe". No hay mutex.
- `startDraft` crea `draft` con la llave (sha256 persistido), `ip`, `userAgent`.
- `submit` (`draft → received`): **dentro de una `$transaction`**: `nextReportNumber(tx)` + `updateMany where status:draft` (setea número, `submittedAt`, `consentAt`, categoría, descripción, lat/lng, `outsideBoundary = !isInsideBoundary`, calle…); `count!==1` lanza `NotDraftError` (privada) para que el número vuelva atrás. Revalida todo contra la base con `validateSubmission` antes; `consent` obligatorio.
- `file` (`received → filed`): `filedAt`, `filedById`, `filedAgency`, `filedAgencyOther`, `filedReference`, `filedMinuteId` (acta opcional, solo iniciativas). `dismiss` (`received → dismissed`): motivo 5..300 (`dismissReason` truncado a 300).
- `kind` en formularios/URLs es `"reclamo"|"iniciativa"`; en DB y código de dominio es `claim|initiative` (se traduce en `startReportAction`/`startMemberReportAction`).
- El N° público (`Report.number`, unique, null en borrador) lo asigna `nextReportNumber`: `INSERT INTO report_sequences … ON DUPLICATE KEY UPDATE last = last+1` (fila id=1, serie corrida sin años). El `id` manda en URLs/FKs/auditoría; el `number` es lo que se muestra (`number ?? id` en notify/PDF).

## B.3 Rutas y guardas

| Ruta | Guarda | Notas |
|---|---|---|
| `/reportes`, `/reportes/nuevo`, `/reportes/nuevo/[claim]` | público | `nuevo/[claim]` exige `report.memberId === null` (una llave de socio no abre nada en el público) |
| `/mi/solicitudes/reportes[/nuevo[/claim]]` | `requireMember({allowSuspended:true})` | el retome exige sesión Y llave Y `report.memberId === actor.memberId` |
| `/admin/solicitudes/reportes` (cola, 50/pág, vistas pendientes/presentados/desestimados/todos + filtros kind/category/q/year) | `requireAdmin()` en la page | |
| `/admin/solicitudes/reportes/[id]` | `requireAdmin()`; `notFound()` si es borrador | actas: últimas 30 |
| `/admin/solicitudes/reportes/mapa` | `requireAdmin()` | tope `MAX_POINTS=500`; no manda identidad ni texto al cliente |
| actions admin `fileReportAction`, `dismissReportAction` | `requireAdmin()` | auditan `report_filed`, `report_dismissed`; `fileReportAction` manda `reportNotifier.sendFiled` |
| `/api/admin/reportes/[id]/archivos/[fileId]` | `requireAdmin()` | asienta `report_dni_view` SOLO para `dni_*` (fotos no se auditan) |
| `/api/mi/reportes/[id]/archivos/[fileId]` | `requireMember` | `where` con `report.memberId`; ajeno = 404, nunca 403; sin auditoría |
| `/api/admin/reportes/[id]/pdf` | `requireAdmin()` | audita `report_pdf_export`; borrador → 404 |

Acciones públicas (`(public)/reportes/actions.ts`): `startReportAction` (`reportDraftLimiter` 5/h/IP → **Turnstile** → zod → `record`), `saveReporterAction` (sube DNI antes: exige `dni_front` y `dni_back` en el borrador), `uploadReportFileAction` (`reportUploadLimiter` 30/h/IP; tamaño ≤10 MB mirado ANTES de leer el archivo), `removeReportFileAction`, `submitReportAction` (`reportSubmitLimiter` 5/h/IP; `allows` → zod → llave → `record`; `refund` si falla). Orden en `draftFromClaim`: **forma de la llave (`isClaimShaped`: 43 chars base64url) → cupo → base**; solo `draft` admite escritura. Tras enviar: `sendReceived` (acuse, solo si hay email), `sendBoardAlert` a `digest_recipients` (un correo por destinatario), `audit report_submitted` (sin datos personales). Ninguna action revalida rutas. **Turnstile solo en el paso 1.**
Socio: `reportMemberLimiter` 5/día por `memberId`; copia nombre/dni/teléfono/email de la ficha a la foto del reporte; subida/envío usan las actions públicas con la llave (no re-chequean sesión en la action).

## B.4 Dominio

- `catalog.ts`: categorías de reclamo (agua, cloacas, electricidad, residuos, calles, árboles, transporte, `other`) con subtipos y `direct: "scpl"|"mcr"`, iniciativas (social, cultural, deportiva, obras, seguridad, otra), organismos (`mcr, scpl, council, province, camuzzi, other`), `statusLabel/filedVerb/dismissedLabel`, `suggestedAgency`, `SCPL_WHATSAPP`, `MCR_RECLAMOS`, `categoryLabel/subtypeLabel`.
- `rules.ts`: constantes (`DRAFT_TTL_HOURS=48`, `DNI_RETENTION_DAYS=360`, `MAX_PHOTOS=2`, `MAX_DESCRIPTION=2000`, dismiss 5..300), `REPORT_MESSAGES` (textos únicos), `isLocationRequired` (reclamo salvo `other`), **`validateSubmission`** (único juez; categoría/subtipo, descripción, coordenadas válidas si se exigen o si hay alguna, identidad completa y las dos caras del DNI salvo socio, ≤2 fotos), `retentionDueAt`/`draftExpiresAt` (exportadas, **sin usos fuera del test**: grep).
- `service.ts` (`reports`, único escritor de `Report`): `startDraft`, `findByClaim`, `saveReporter`, `submit`, `file`, `dismiss`, `listForMember` (últimos 20 enviados), `pendingCount` (cola = `received`), `yearStats` (año civil AR).
- `claim.ts`: `mintClaim` (32 bytes base64url), `hashClaim`, `isClaimShaped`.
- `notify.ts` (`reportNotifier`): `sendReceived|sendFiled|sendBoardAlert` — best-effort, nunca tiran, loguean solo el código; usan `mailer.sendToReport` (fila `Notification` colgada del reporte, `memberId: null`).
- `boundary.ts`: `BARRIO_BOUNDARY` (20 vértices transcriptos de `datos/limites-barrio.kml`; hay test que los coteja), `isInsideBoundary` (fuera = marca `outsideBoundary`, avisa y deja enviar).
- `static-map.ts`: `renderStaticMap` (3×3 tiles IGN con fallback OSM, sharp, 600×400, timeout 4 s del pedido entero con `Promise.race`; `fetch` inyectable; devuelve `null`, nunca tira → el PDF sale sin mapa).
- `pdf.ts`: `renderReportPdf(data, {photos, map})`, `identityLines` (regla "reservado": anónimo omite identidad y el único lugar que lee `data.reporter`).

## B.5 Archivos e imágenes

- **Todo archivo pasa por sharp** (`images.ts processImage`: `rotate()` por EXIF, resize `fit:inside` 1600 px fotos / 2000 px DNI, `withoutEnlargement`, JPEG q82 mozjpeg; sin `withMetadata` → sin EXIF/GPS). Antes: `sniffImage` por magic bytes (jpg/png/webp, nunca extensión ni Content-Type), tope 10 MB (`MAX_IMAGE_BYTES`). `ReportFile.mime` es siempre `image/jpeg`.
- Guardado: `reportFileStore.save` → `UPLOADS_DIR/reports/{reportId}/{uuid}.jpg` (`uploadsDir()` de `@/lib/news/images`), fila `ReportFile` con path relativo, size, width, height. DNI = una ranura por cara (sube y borra el anterior); fotos acumulan hasta 2 (conteo + insert **no atómicos**). `ReportFileError.userMessage` es lo único que se muestra al vecino; un error de fs se propaga crudo (trae ruta absoluta) y la action responde genérico.
- Servido solo por rutas autenticadas (`reportFileResponse`: `Content-Type` constante, `inline`, `no-store, private`, `Vary: Cookie`, `nosniff`, CSP `REPORT_FILE_CSP = "default-src 'none'; sandbox; frame-ancestors 'none'"`, nombre `reporte-{id}-{kind}-{fileId}.jpg`). Archivo en DB pero no en disco → 404 "El archivo no está disponible".
- **CSP y `next.config.ts`**: el handler la emite pero la entrada global la pisa (Next copia con `setHeader`); por eso hay **tres entradas explícitas** en `next.config.ts` (`/api/admin/reportes/:id/archivos/:fileId`, `/api/mi/reportes/:id/archivos/:fileId`, `/api/admin/reportes/:id/pdf`) con el valor repetido a mano, declaradas DESPUÉS de la global; `tests/report-file-routes.test.ts` y `tests/reports-headers.test.ts` verifican que coincidan con la constante. Más dos entradas `Permissions-Policy … geolocation=(self)` para `/reportes/:path*` y `/mi/solicitudes/reportes/:path*` (el picker usa geolocalización; la global la apaga). `robots.ts` cierra `/reportes/nuevo` (el tramo con llave), el sitemap lista `/reportes`.
- **Retención** (`retention.ts`, `reportRetention.purge()`): DNI (`dni_front/dni_back`) de reportes `filed|dismissed` con `filedAt|dismissedAt <= ahora-360d` y `dniPurgedAt null` → borra archivos y estampa `dniPurgedAt`; borradores (`draft`, `createdAt <= ahora-48h`) → borra carpeta y fila (cascade a `report_files`); `PURGE_BATCH=200` por paso; errores cuentan y no cortan; solo audita (`report_retention_purge`, entity `cron`) si hubo algo. Se llama desde `src/app/api/cron/digest/route.ts` **antes** de decidir si hay novedades, todos los días (no hay línea de crontab nueva). Un `received` sin resolver nunca se purga.
- PDF: pdf-lib, silueta del barrio, fotos (≤2, falla suave por foto), mini-mapa, sin identidad si `anonymous`.

## B.6 Captcha, llaves y rate limits

Ver B.3. Limiters en `src/lib/auth/rate-limiter.ts`: `reportDraftLimiter` (5/h), `reportSubmitLimiter` (5/h), `reportUploadLimiter` (30/h), `reportMemberLimiter` (5/día por memberId), más `publicTokenLimiter` (30/h) para el resto con llave. La llave (`claim`) es la única credencial de borrador; se estampa en la URL con `history.replaceState` (no `router.replace`) como en ASOCIATE; el retome rehidrata por SSR (`snapshotOf`), por lo que **ningún formulario del paso 3 puede anidar otro ni dejar que Enter envíe**. `ReportCaptchaProps` es una unión discriminada `{mode:"public", siteKey}|{mode:"member"}` para que el modo público no pueda montar el widget sin clave.

## B.7 Copy por tipo

`catalog.ts` (`filedVerb`, `dismissedLabel` con género, `statusLabel(kind,status)` — leer `STATUS_LABELS[status]` a mano dice "Presentado" a una iniciativa) y los usos por `kind` en `report-done.tsx` (11), `step-start.tsx`, `step-report.tsx`, `category-grid.tsx`, `nuevo/page.tsx`, la ficha admin (`[id]/page.tsx`, 10), `file-form.tsx`, cola y mapa admin, `src/lib/email/templates.ts` (9: acuse, "presentado"/"tratada", alerta), `notify.ts` (summary distinto por tipo), `pdf.ts`, `/mi/solicitudes/reportes`. Reclamo: se presenta ante organismo (obligatorio elegir en `fileReportAction`); iniciativa: sin organismo, acta opcional. Un cambio de copy sobre un reporte exige revisar todas esas superficies.

## B.8 Tablas

`Report`, `ReportFile`, `ReportSequence` (`report_sequences`), `Notification` (`reportId`, `onDelete SetNull`), `Member` (`memberId SetNull`), `Street` (`streetId SetNull`), `Minute` (`filedMinuteId` **Restrict**; contado por `discardUnusedMinute` y `minutes/references.ts reportsFiled`), `User` (`filedBy/dismissedBy SetNull`), `AuditLog`, `Configuration` (`digest_recipients`, `contact_email`), `CronRun` (indirecto vía digest). Digest diario (`src/lib/admin/digest.ts`) cuenta `reportsReceived/Claims/Initiatives/Pending`.

## B.9 Pruebas

Unitarios con dobles en memoria; `reports-service`, `reports-storage` (disco temporal real, `reportFile` doble que honra el `where`), `reports-retention`, `reports-rules`, `reports-claim`, `reports-images`, `reports-catalog`, `reports-boundary` (coteja el KML), `reports-static-map` (fetch inyectado), `reports-pdf`, `reports-notify`, `reports-email-templates`, `reports-query`, `reports-queue`, `reports-snapshot`, `reports-public-actions` (orden allows→captcha→zod→record, la llave manda, no revalida rutas), `reports-member-actions`, `reports-admin-actions`, pantallas (`reports-queue-screen`, `reports-detail-screen`, `reports-map-screen`, `reports-public-retome-screen`, `mi-reportes-screen`), `report-file-routes` (guarda de sesión, `reportId` en el where, `memberId`, cabeceras, CSP de `next.config.ts` vs constante; usa `readFileSync`), `report-pdf-route`, `reports-headers` (fuente/config). No hay tests de integración con MariaDB (la concurrencia de `nextReportNumber` no se mide con DB real en tests).

## B.10 Cruces y zonas de choque

- `src/app/(public)/asociate/` : `wizard-ui.tsx` (`ChoiceCard`, `Field`, `LegalDetails`, `NavButtons`), `process-rail.tsx` (`ProcessRail`), `tramite-timeline.tsx` (`TramiteTimeline`), `street-picker.tsx`, `wizard-shared.ts` — Reportes las importa; cambios allí rompen el wizard de reportes y el de re-empadronamiento (este usa `Field/NavButtons/StreetPicker`).
- `src/lib/members/minute-form.ts` (`discardUnusedMinute` consulta `Report.filedMinuteId`), `src/lib/minutes/references.ts`.
- `src/lib/auth/require-member.ts` (`allowSuspended`: el suspendido PUEDE reportar y NO puede presentar trámites societarios — asimetría deliberada solo en comentarios).
- `src/lib/email/index.ts` (`sendToReport`), `templates.ts`, `src/lib/admin/digest.ts`, `src/app/api/cron/digest/route.ts` (purga + resumen), `src/lib/admin/health.ts`, `src/app/admin/page.tsx` y `solicitudes/layout.tsx` (contadores `pendingCount`), `src/lib/admin/{solicitudes-tabs,status-badges,dashboard-cards}.ts`, `src/lib/mi/solicitudes-tabs.ts`, `src/lib/public-nav.ts`, `next.config.ts`, `robots.ts`/`sitemap.ts`.
- `src/components/admin/{filter-chips,report-filter-form}` y `src/components/map/brand-pin`, `src/app/(public)/ubicacion/map-config` (tiles/zoom) los comparte con la página de ubicación.
- `src/lib/news/images.ts` `uploadsDir()` (carpeta raíz de uploads).

## B.11 Trampas

1. `kind`: `"reclamo"/"iniciativa"` (UI/forms) vs `claim/initiative` (dominio/DB).
2. `nextReportNumber(prisma)` compila y consume un número en autocommit: pasar SIEMPRE el `tx` del envío.
3. Los estados de la cola/contadores: "cola" = `received`; `SUBMITTED_STATUSES = received|filed|dismissed`.
4. La CSP de un route handler no llega sin entrada en `next.config.ts` (y tras tocar `next.config.ts` hay que reiniciar el dev server antes de medir cabeceras).
5. Lat/lng son `Decimal(9,6)`; `lat/lng` vienen como `Decimal|null` de Prisma (convertir con `Number`).
6. La foto solo existe en jpeg re-codificado: no confiar en `mime` de entrada ni en extensión.
7. La lista admin (`REPORT_LIST_SELECT`) NO trae `description` ni identidad ni caras de DNI; no agregarlas (un test de pantalla lo fija).
8. Retome: un borrador de socio y uno público no se cruzan, hay dos páginas distintas con guardas distintas.
9. `Report.description` VarChar(2000) y los demás anchos están duplicados en zod (action) y schema: cambiar uno exige cambiar el otro.
10. `report_dni_view` se audita; la visualización de fotos y del archivo propio del socio no.
11. Si un deploy pierde `assets/logo.png`, el PDF sale sin membrete (falla suave).

## B.12 Diferencias docs vs código

- CLAUDE.md dice que `validateSubmission` "la comparten el wizard y el servicio": el wizard solo comparte `isLocationRequired` y `MAX_DESCRIPTION` (`step-report.tsx`); `validateSubmission` se llama únicamente desde `service.submit`. Lo que muestra la pantalla es una aproximación; el juez es el servidor.
- `docs/07` encabezado dice "Módulo 7 CERRADO, sin mergear y sin desplegar"; CLAUDE.md lo da por desplegado el 03/09/2026 (HALLAZGOS 6.3).
- CLAUDE.md §Stack no lista a Reportes ni a REEMPADRONATE entre los formularios con Turnstile (HALLAZGOS 5.6): ambos paso 1 sí lo tienen.
- `docs/08` presenta la CSP de handlers como barrera general; solo las tres rutas de Reportes y las del visor de solicitudes/presentaciones y documentos institucionales tienen entrada (HALLAZGOS 2.5).
- `retentionDueAt` y `draftExpiresAt` existen pero la purga calcula sus propios cortes.

## B.13 Deuda y pendientes visibles

- Export Excel del listado, edición por el vecino, seguimiento público por número, mapa público, estadísticas por zona, aviso al desestimar, adjuntar PDF al correo de la Comisión: fuera de alcance a propósito (spec §14).
- Casos de socio suspendido real no probados en vivo (solo código y tests).
- Las dos subidas de foto simultáneas pueden pasar el tope de 2 (count + create no atómicos).
- Las caras de DNI de ASOCIATE y REEMPADRONATE siguen sin sharp (docs/08).
- Auditoría de visualización de fotos de reportes: no existe.
