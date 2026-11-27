# Mapa 4 — Socios, actas y padrón

Mapa de orientación (commit `09f8560`). Todo lo de abajo se leyó en el código; el código manda. Rutas relativas a `C:\git\ciudadela`.

## 1. Qué cubre

- `src/lib/members/*` (incl. `member-requests/`), `src/lib/minutes/*`, `src/lib/padron/*`.
- `src/app/admin/socios/**`, `src/app/admin/actas/**`, `src/app/admin/padron-electoral/**`, `src/app/admin/solicitudes/socios/**`.
- Rutas API que son de esta área: `src/app/api/admin/padron-export/route.ts`, `.../libros/[numero]/export/route.ts`, `.../actas/[id]/export/route.ts`, `.../padron-electoral/route.ts`.
- Piezas compartidas: `src/components/admin/{minute-picker,member-tabs,socios-tabs}.tsx`, `src/lib/admin/socios-tabs.ts`.
- Scripts: `scripts/import-padron.ts`, `scripts/import-deuda.ts`, `scripts/fix-withdrawal-reasons.ts`.
- Dentro de `src/lib/members/` hay piezas que NO son del padrón sino del acceso/panel del socio y se tocan desde otras áreas: `access.ts` (canje de verificación/invitación, crea `User`), `invitation-email.ts`, `account-email-notice.ts`, `member-debit.ts` (adhesión al débito desde `/mi/debito`), `debit-adhesion.ts`, `self-edit.ts`.

## 2. El socio como entidad

### Enums (prisma/schema.prisma, línea ~101)
- `MemberCategory`: `active, adherent, collaborator, cadet, honorary, lifetime`. Etiquetas en `members/labels.ts` (`CATEGORY_LABELS`). Hay TRES copias a mano de la lista de categorías como array literal: `app/admin/socios/[id]/actions.ts`, `app/admin/socios/nuevo/actions.ts`, `members/query.ts` (`CATEGORIES`). Agregar una categoría exige tocar las tres (el enum de Prisma no las genera).
- `MemberStatus`: `active, suspended, withdrawn`. "Vigente" NO es un valor del enum: son `active`+`suspended` (`VIGENTE_STATUSES` en `query.ts`; filtro `status=vigentes`).
- `EmailStatus`: `none, declared, verified, bounced`.
- `WithdrawalReason`: `death, resignation, arrears, moved_away, not_reregistered, expulsion, duplicate_annulment, other` (la lista se repite a mano en `[id]/actions.ts` `REASONS` y en `history.ts` `REASONS`).
- `MovementType`: `admission, withdrawal, category_change, readmission, suspension, suspension_end, book_migration, fee_exemption, fee_exemption_revoked`.
- `MemberRequestType`: `withdrawal, category_change`. `MemberRequestStatus`: `pending, accepted, rejected, cancelled` (retiro del socio) y `superseded` (cerrada por una baja; usa `cancelledAt`).
- `MinuteType`: `board, assembly`. `BookStatus`: `open, closed`.

### Campos y reglas
- `Member`: ficha + `category/status/withdrawalReason/joinedAt/leftAt`, flags `debtAtWithdrawal` (histórico, ya no se lee para decidir nada), `autoDebit` (intención, no estado real), `reentryBlocked`, `rejectedUntil` (REG-05, lo escribe el rechazo de una Application en `app/admin/solicitudes/actions.ts:448`), `suspendedFrom/To`, `addressPendingReview`, `userId` (único), `dni` único nullable.
- Numeración: `Membership(bookId, memberNumber)`, únicos `(bookId, memberNumber)` y `(memberId, bookId)`. El N° de socio = membresía del libro ABIERTO. Alta nueva: `max(memberNumber)+1` del libro abierto, sin lock (`service.ts` `admit`, e igual en `applications/record.ts`).
- `Book`: `number` único, `status`, `openingMinuteId/closingMinuteId`. El schema NO garantiza un solo libro abierto; `requireOpenBook(tx)` (`service.ts`) falla ruidoso con 0 o con 2 abiertos. Lo usan `admit`, el alta manual (pre-validación) y `applications/record.ts`.
- `Membership.statusAtClose/categoryAtClose` = foto de cierre. `members/books.ts` `fetchBookRows`: la foto gana por su sola PRESENCIA (`statusAtClose ?? member.status`), sin mirar `book.status`. Sin foto cae a los datos vivos. Los escribe `reregistration/close-book.ts` (por conjuntos con `updateMany`, otra área).
- `Movement` (la ficha lo lista en la pestaña Historial): lo escriben `service.ts` (admit/withdraw/changeCategory/suspend/endSuspension/readmit), `applications/record.ts`, `treasury` (exenciones), `reregistration/close-book.ts` (`book_migration`) e `import-padron.ts` (admisión sin acta, `detail = IMPORT_ADMISSION_DETAIL`). `minuteId` es NULLABLE en el schema (docs/04 dice obligatoria salvo migración).
- Campos que una pantalla pública NUNCA escribe (regla del proyecto): nombre, DNI, categoría, estado, fecha de ingreso, número. El wizard REEMPADRONATE guarda en `presentations` y recién al validar la Comisión se copia a `Member` vía `memberWriter.updateMember` (`reregistration/presentation.ts:705`). La lista blanca del modo carga es `Patch` en `members/card-edit.ts` (14 campos; nunca `joinedAt/status/category/withdrawalReason/userId/autoDebit`).
- Escritores de `Member` (para saber quién más toca la fila): `service.ts` (6 acciones), `write.ts` `updateMember` (carga, `mi/datos`, `import-padron --update-existing`, presentación validada), `applications/record.ts` (alta web y reingreso), `access.ts` (`userId`, `emailStatus`), `member-debit.ts` y `mp/link-subscription.ts` (`autoDebit`), `[id]/actions.ts` (`autoDebit`, `addressPendingReview`), `solicitudes/actions.ts` (`rejectedUntil`), `reregistration/*` (bajas por `withdrawWithDebits`).

## 3. Pantallas del admin

Autorización: `admin/layout.tsx` ya bloquea (token+fila viva); además cada página de Libros/Histórico/Padrón electoral/solicitudes-socios se autoriza sola con `requireAdmin`/`requireSuperadmin`. `socios/page.tsx`, `socios/[id]/[accion]/page.tsx`, `socios/carga/[numero]/page.tsx` y las páginas de `actas/` NO llaman a `requireAdmin` (heredan el layout); las actions y los route handlers SÍ (el layout no cubre POST de server actions ni API).

### /admin/socios (layout con `SociosTabs`: Padrón | Libros | Histórico, `lib/admin/socios-tabs.ts`)
- Padrón `socios/page.tsx`: chips (Vigentes/Activos/Adherentes/Suspendidos/Bajas, cada chip = un filtro URL), filtros `q/category/status/email/dni`, paginación 50 (`PADRON_PAGE_SIZE`), tabla desktop + tarjetas móvil, link "Exportar Excel". Consulta: `members/query.ts` (`padronWhere` es del libro ABIERTO; `fetchPadron` sin `skip/take` porque lo comparte el Excel — un test lo vigila; `fetchPadronPage`; `fetchPadronCounts` por `groupBy` estado×categoría).
- Libros `libros/page.tsx` (lista, `fetchBooks`) y `libros/[numero]/page.tsx` (filas del libro, botón a `/api/admin/libros/[n]/export`). No se abre ni cierra un libro desde acá: eso es `/admin/reempadronamiento`.
- Histórico `historico/page.tsx`: `Member` sin exigir membresía abierta, 50 por página, orden `fullName,id`. Cada tarjeta lleva `reentryVerdict` (`members/history.ts`; orden = regla: vigente → fallecido → bloqueo definitivo (flag O motivo expulsión) → anulada por duplicado → `blocked_until` (rejectedUntil) → `must_settle` (cuotas `pending` vivas, NO `debtAtWithdrawal`) → `clear`) y la ventana de recurso (`appealWindowOpen`, de `reregistration/withdrawals`).
- Alta manual `nuevo/` (`admitAction`, `requireAdmin`): schema `fullName/category/dni?/email?` + acta (`MinutePicker`). Pre-valida libro abierto y DNI libre ANTES de crear el acta; si el servicio falla, `discardUnusedMinute`. Audit `member_admit` (con N° de socio, sin DNI). Redirige a la ficha.
- Ficha `[id]/page.tsx`: `MemberTabs` (Radix, `?tab=`): Ficha | Cuenta corriente | Historial | Acceso. Encabezado: avisos (débito pendiente de cancelar `?debito=pendiente&n=`, ventana de recurso, domicilio pendiente de constatar con botón `confirmAddressAction`, exención vigente `ExemptionNotice`), acciones (Cargar ficha, Cambiar categoría, Suspender/Levantar, `ExemptAction` (sólo superadmin, socio `active` de categoría `active` sin exención → `/admin/tesoreria/exenciones?socio=`), Dar de baja, Reingreso si no `reentryBlocked`). Resuelve `requireAdmin()` y `requireSuperadmin()` en paralelo SÓLO para decidir qué dibujar. El panel Cuenta corriente es `components/admin/account-section.tsx` + `treasury/account` (otra área). `exemption-panels.tsx` (`ExemptionBadge/Notice/ExemptAction`) está separado de `page.tsx` para poder testearse con `renderToStaticMarkup`.
- Acciones societarias `[id]/[accion]/page.tsx`: slugs `baja | categoria | suspension | reingreso`; un único `ActionForm` (`action-form.tsx`) con `MinutePicker`. La pantalla corre las MISMAS reglas puras que el servicio y muestra `blocked` en vez del formulario. `?solicitud=<id>` precarga la solicitud de socio (se valida pending + del socio + tipo; baja fuerza motivo `resignation`).
- Link de pago `[id]/link/` (`page.tsx`, `link-form.tsx`, `actions.ts`): Checkout Pro desde la ficha. Es de Tesorería/MP aunque viva acá. Guardas: `activeExemption`, cesante sólo hasta `countPendingFees`. Audit `payment_link_create` (canal admin/email), sin URL.
- Modo carga `carga/[numero]/` (`updateMemberAction`, `sendVerificationAction`): edición de ficha por N° de libro abierto, sin acta (es el único camino de edición del padrón sin acta). Ver §7.

### Actions de `[id]/actions.ts` (todas `requireAdmin`, no hay `requireSuperadmin` en el padrón)
| Action | Acta | Servicio | Audit |
|---|---|---|---|
| `withdrawAction` | sí | `withdrawWithDebits.withdraw` | `member_withdraw` (+`debitsCancelled/debitsFailed`, `requestId`) |
| `changeCategoryAction` | sí | `memberService.changeCategory` (+ push de monto a MP antes) | `member_category_change` (+`subscriptionUpdated/Skipped`) |
| `suspendAction` | sí | `memberService.suspend` (máx. 180 días, Art. 10 inc. b, validado en la action) | `member_suspend` |
| `endSuspensionAction` | sí | `memberService.endSuspension` | `member_suspension_end` |
| `readmitAction` | sí | `memberService.readmit` | `member_readmit` (+`pendingCount`) |
| `setAutoDebitAction` | no | update directo de `autoDebit` | `member_auto_debit_set` (sin cambio: no escribe ni audita) |
| `confirmAddressAction` | no | update `addressPendingReview=false` | `member_address_confirmed` |
Las 5 primeras pasan por `runAction` (mismo archivo): `requireAdmin` → parse del form → parse del acta APARTE (`minuteSelectionSchema` es `z.union`, no se fusiona con el schema base) → carga del socio → `guard` (reglas puras) → `resolveMinuteId` → `run` (si falla y el acta era nueva, `discardUnusedMinute`) → `audit` con IP (`x-real-ip`) → `redirect`. `audit` es best-effort (traga errores).

### /admin/actas
- Lista `actas/page.tsx` (20 por página, filtros `tipo/anio/q` de `minutes/filters.ts`, chips por tipo, agrupado por año; cada fila con `referenceCountLabel`). Detalle `actas/[id]/page.tsx` (agrupa lo que respalda: movimientos, valores de cuota, solicitudes rechazadas, libros, re-empadronamiento, reportes; botones PDF/Word a la API y Editar). Alta `actas/nueva` (`createMinuteAction`, audit `minute_create`, fuera de `MinutePicker`) y edición `actas/[id]/editar` (`updateMinuteAction`, audit `minute_update` sólo si hubo cambios). No hay borrado, es deliberado (ver `minute-edit.ts`).
- Ambas actions: `requireAdmin`, fecha por `parseMinuteDate`, colisión `UNIQUE(type,number)` → mensaje en castellano.

### /admin/padron-electoral (superadmin)
`page.tsx` + `roll-sheet.tsx` + `elections-flag-form.tsx` + `actions.ts` (`setElectionsFlagAction`, `requireSuperadmin`, escribe `Configuration.elecciones_en_curso`, audit `config_update`). Fecha de la elección = `?fecha=` (GET). Cada render que genera el padrón escribe audit `electoral_roll_generated` (metadatos, nunca filas). Excel: `/api/admin/padron-electoral?fecha=` (`requireSuperadmin`, audit `electoral_roll_export`).

### /admin/solicitudes/socios (pestaña "De socios")
Ver §8.

## 4. Bajas y cesantías

- Camino individual: `withdrawAction` → `withdrawWithDebits.withdraw` (`members/withdraw-with-debits.ts`, fábrica `makeWithdrawWithDebits({db, service, gateway})`). Orden: (1) `memberService.withdraw` en transacción; (2) DESPUÉS del commit, `mpSubscription.findMany({memberId})` y por cada una no `isKnownDead` → `gateway.cancelPreapproval`; (3) espejo local `status:"cancelled"` en su propio try. Devuelve `{debits:{cancelled[], failed[{preapprovalId, code}]}}`; una falla de MP NO deshace la baja: la ficha avisa con `?debito=pendiente&n=` y el reintento es el botón "Cancelar el débito" de Tesorería → Suscripciones.
- Dentro de `service.withdraw` (una sola transacción): `canWithdraw`; `debtAtWithdrawal = (cuotas pending > 0)`; `reentryBlocked=true` si motivo expulsión; limpia `suspendedFrom/To`; `revokeStaleMemberTokens`; `user.active=false` si hay cuenta; `memberRequest.updateMany(pending → superseded, cancelledAt)` salvo `sparedRequestId`; `Movement withdrawal`. NO toca `Fee`.
- Lote: lo usan `app/admin/tesoreria/deudores/actions.ts:207` (cesantía por mora, ≥4 cuotas) y `lib/reregistration/withdrawals.ts:761` (bajas por no re-empadronarse). El tope por lote lo da `WITHDRAWAL_DEBIT_CALL_BUDGET = 25` (`lib/reregistration/close.ts:229`, re-exportado por `withdrawals.ts`): cuenta LLAMADAS A MP (suscripciones con `isNotCancelled`), no socios. La arit­mética está al lado de la constante.
- Si la baja llega con `requestId`: la guarda exige motivo `resignation` y que la solicitud sea `pending`, del socio y de tipo `withdrawal`; `markAccepted` + `notifyRequestDecided` corren después del commit dentro de un try que no puede tumbar el redirect.
- Reingreso: `canReadmit` (status `withdrawn` y no `reentryBlocked`/expulsión). No bloquea por deuda ni por `rejectedUntil` (decisión de la Comisión, REG-16; el aviso lo da la pantalla y `pendingCount` queda en el audit). Reactiva `user.active`. No reinicia `joinedAt`.
- `electionsOngoing` sólo bloquea `changeCategory`; no bloquea alta ni reingreso.

## 5. Actas

- Modelo `Minute(type, number, date, description, createdById)`, único `(type, number)`. `date` = mediodía UTC del día civil argentino (`parseMinuteDate` en `members/minute-date.ts`, tope = hoy civil, no el instante). La fecha del acta = `joinedAt` de las altas y `leftAt` de las bajas (REG-11).
- `minuteName({type, number})` (`members/labels.ts`): "Comisión Directiva N° 124". Es la forma de NOMBRAR un acta; el `id` es sólo a dónde apunta el link. Algunas pantallas todavía arman el texto a mano con `MINUTE_TYPE_LABELS` (ficha → Historial, `[accion]/page.tsx`, `minute-form.ts`): no es un bug, pero no usan la función.
- Selección en formularios: `members/minute-form.ts` — `minuteSelectionSchema` (union `{minuteId}` | `{minuteNew:"1", minuteType, minuteNumber, minuteDate, minuteDescription?}`), `resolveMinuteId(db, sel, actorId)` (verifica existencia o crea; P2002 → "Ya existe el acta N° X de ese tipo"), `describeMinuteSelection` (nombra sin escribir), `createsNewMinute`, `discardUnusedMinute`.
- `discardUnusedMinute(db, minuteId)`: borra el acta sólo si nadie la usa; cuenta 7 referentes en orden: `movement`, `book` (apertura/cierre), `application`, `reregistrationProcess` (call/close), `feeValue`, `feeExemption` (minute/revoke), `report.filedMinuteId`. Se traga sus propios errores. **Cada relación nueva que apunte a `minutes` se agrega acá** (y en `references.ts`, y en el `Pick<PrismaClient,…>` de su firma).
- `MinutePicker` (`components/admin/minute-picker.tsx`, cliente; lógica pura en `members/minute-choice.ts`): props `minutes, applied?, defaultMode?, newDefaults?, onChoiceChange?`. Default = `existing` con la PRIMERA de la lista (que viene `date desc, id desc`, o sea la más reciente). `defaultMode="new"` lo piden cierre del libro, anulación de exención y presentación de reporte-iniciativa. `applied` (el lote de bajas) adopta el acta recién usada, pero sólo como estado INICIAL: el consumidor tiene que remontar con `key`. El número sugerido viaja con el tipo (`numberByType`). Campos que emite: `minuteMode, minuteId` | `minuteNew, minuteType, minuteNumber, minuteDate, minuteDescription`. Hoy lo importan 11 archivos: `socios/nuevo/admit-form`, `socios/[id]/action-form`, `solicitudes/application-cards`, `solicitudes/[id]/decision-forms`, `solicitudes/reportes/[id]/file-form`, `tesoreria/deudores/arrears-form`, `tesoreria/exenciones/{grant,revoke}-form`, `reempadronamiento/{convocar/call-form, cierre/withdrawal-batch, cierre/confirmar/confirm-close-form}`. Cada uno trae su propia consulta de actas (`take: 30`, `date desc`); no hay una compartida. Los comentarios del código dicen "diez/ocho consumidores": están desactualizados.
- Edición (`members/minute-edit.ts`, `makeMinuteEditor`): tipo, número y descripción siempre; la FECHA sólo si el acta no tiene `Movement` ni `Book` (apertura/cierre) → `MinuteEditError("date_locked")`. Sin cambios no escribe ni audita. El audit de `minute_update` lleva valores viejo/nuevo salvo la descripción (sólo el nombre del campo).
- Referencias que muestra el listado/detalle: `minutes/references.ts` (`REFERENCE_COUNT_SELECT`, `referenceCount`). Cuenta `movements`, `applications` SÓLO `rejected` (las asentadas ya tienen su `Movement` espejo), `feeValues`, `booksOpened/Closed`, `processesCalled/Closed`, `reportsFiled`. Las exenciones no se cuentan porque son sombra de `Movement`.
- Qué módulos escriben `minuteId`: `members/service` (Movement), `applications/*` (record + rechazo), `treasury` (FeeValue, FeeExemption ×2), `reregistration/*` (call/close, bajas, `Book.opening/closingMinuteId`), `reports` (`filedMinuteId`), `app/admin/actas/actions.ts` (alta/edición).
- Export "Constancia de asientos del sistema": `minutes/export-content.ts` (modelo puro `minuteExportModel`, `generatedAt` inyectado) → `export-pdf.ts` (pdf-lib) y `export-docx.ts` (docx). Ruta `api/admin/actas/[id]/export?formato=pdf|docx`: `requireAdmin`, `no-store, private`, audit `minute_export` con metadatos. Lleva nombre, DNI y N° de socio completos (decisión del operador 29/08/2026). `fileBase` sale de tipo+número validados, no de texto libre.

## 6. Padrón electoral

- `members/electoral.ts` `buildElectoralRoll(db, at, feeValue)`: tres bloques sobre `Member` (no `Membership`): `enabled`, `toPurge` (con deuda), `withoutSeniority` (antes de 90 días). Universo: `status = "active"` (el suspendido NO vota, decisión del 23/08/2026) y categoría en `ELECTORAL_CATEGORIES` (`active, honorary, collaborator, lifetime, adherent`; el cadete no). Antigüedad: `meetsSeniority` = `SENIORITY_EXEMPT` (honorario, vitalicio) o `seniorityDays(joinedAt, at) >= 90` (`ELECTORAL_MIN_DAYS`). Mora: cuotas `pending` con `period < periodOf(at)` (períodos ANTERIORES al mes de la elección). `mustPurgeToVote(category, arrears)`: sólo categorías `ACCRUING_CATEGORIES` (de `treasury/rules`) tienen que purgar; el adherente con mora vota igual. Monto = `debtAmount` a valor vigente (`feeValue` null → `debt: null`). Sólo calcula mora para los que pasan antigüedad. Orden `compareForRoll`: sin número del libro abierto primero, después `fullName` con `localeCompare("es-AR")`, número, id.
- Invariante que imprime la pantalla: `considered = enabled + toPurge + withoutSeniority`.
- Reusos: `mustPurgeToVote`/`meetsSeniority` también los usa la credencial de `/mi` (`lib/mi/identity.ts`).
- Excel: `members/electoral-export.ts` `electoralWorkbookSpec(roll, valued)` (puro; 3 hojas: "Habilitados", "Con deuda a purgar" (+fila de totales), "No habilitados por antigüedad"; sin DNI/email/domicilio) y la ruta `api/admin/padron-electoral/route.ts` (fecha `YYYY-MM-DD`, `minYear: 2020`, exceljs). La hoja vacía se crea igual.
- Padrón ADMINISTRATIVO a Excel (otra cosa): `api/admin/padron-export` usa `fetchPadron(filters)` + `members/export.ts` (`PADRON_EXPORT_COLUMNS` 15 columnas, `buildExportRow`, `sanitizeFiltersForAudit` que reemplaza `q` por `hasQuery`). Audit `padron_export`.

## 7. Modo carga y acceso del socio

- `members/card-edit.ts` (puro): `cardSchema` (zod), `parseBirthDate`, `buildPatch(member, input, birthDate)` → `{patch}` (lista blanca; con `streetId` borra `streetText`; email cambiado → `declared`/`none` y `emailVerifiedAt=null`; el email se compara en minúsculas), `changedFields`, `verificationTarget(member)` (baja → no; sin email → no; no verificado → `email_verification`; verificado sin cuenta → `password_invitation`; con cuenta → no). `card-options.ts`: listas de estado civil/nacionalidad/barrio compartidas por carga, REEMPADRONATE y la carga presencial.
- `updateMemberAction`: sin cambios → `{saved, unchanged}` sin audit. Escribe por `memberWriter.updateMember` (`members/write.ts`): una transacción con update + `revokeStaleMemberTokens` + `syncAccountEmail`. Rechazos: `MemberEmailConflictError`/`MemberEmailRequiredError` (rollback; audit `member_update_rejected`). Si la dirección de ingreso de un socio con cuenta se mueve: aviso a la casilla vieja + verificación a la nueva (`account-email-notice.ts`), audit `member_login_email_moved`. Los audits posteriores al commit usan `auditStrict` degradado a aviso (`auditAfterCommit`).
- `sendVerificationAction`: limitadores en memoria por socio y por actor (`verificationMemberLimiter`, `verificationActorLimiter`), revoca tokens previos, emite uno, manda el mail; si el mail falla borra el token y devuelve el cupo. Audit `member_send_verification(_failed)`.
- `write.ts` exporta `sameAddress` (misma definición de "misma dirección" que usa `applications/record.ts`), `memberTokensLostAuthorization`, `revokeStaleMemberTokens`, `syncAccountEmail` (cuenta `User.email` sigue a la ficha; aborta si deja sin email a una ficha con cuenta o choca con otra cuenta).

## 8. Solicitudes de socios vistas por el admin

- Modelo `MemberRequest` (único escritor de creación/retiro: `member-requests/service.ts` `makeMemberRequests`, lado `/mi/solicitudes`; mutex `request:{memberId}` en memoria + `$transaction`; "una pendiente por tipo").
- Reglas puras `member-requests/rules.ts`: `canCreateRequest`, `requestableCategories(collaboratorEnabled)`, `ALL_REQUESTABLE_CATEGORIES = [active, adherent, collaborator]`, `renderWithdrawalText`.
- Bandeja `app/admin/solicitudes/socios/page.tsx` (`requireAdmin`): segmentos Pendientes | Resueltas (`?estado=resueltas`, paginada), tarjeta por solicitud con el texto formal. "Aplicar" NO tiene action propia: es un link a `/admin/socios/{id}/baja|categoria?solicitud={id}` que usa el flujo con acta de la ficha (`applyHref`). Aceptar ocurre en `withdrawAction`/`changeCategoryAction` (`memberRequests.markAccepted` busca el `Movement` más nuevo del tipo y marca `accepted` con `updateMany` condicionado a `pending`).
- Rechazo: `solicitudes/socios/actions.ts` `rejectRequestAction` (`requireAdmin`; `memberRequests.reject` es `updateMany where status:"pending"`; audit `member_request_reject` con `requestId` y tipo, NUNCA la nota; después `notifyRequestDecided`). No lleva acta ni movimiento.
- Aviso al socio: `member-requests/notify.ts` (`notifyRequestDecided`, best-effort, tipos `request_accepted/request_rejected`, no manda a `bounced`/sin email).
- Pestañas y conteos en `app/admin/solicitudes/layout.tsx` (Altas | De socios | Reportes; el conteo de "De socios" es `memberRequest.count(pending)`). El layout también pide `requireAdmin` sólo para no filtrar tamaños de cola.

## 9. Módulos de dominio (`src/lib/members`)

| Archivo | Exporta / hace | Notas |
|---|---|---|
| `rules.ts` | `canWithdraw/canChangeCategory/canSuspend/canReadmit` (puras, `RuleResult`) | `canReadmit` mira flag O motivo expulsión. `canChangeCategory(m, new, electionsOngoing, pendingFees=0)` |
| `service.ts` | `makeMemberService(db)`/`memberService`: admit, withdraw, changeCategory, suspend, endSuspension, readmit; `electionsOngoing`, `collaboratorEnabled`, `requireOpenBook` | Todo en `$transaction`; **requiere acta**; no audita (lo hace la action, que ve la IP). `electionsOngoing` se lee fuera de la transacción |
| `withdraw-with-debits.ts` | `withdrawWithDebits`, `makeWithdrawWithDebits`, tipos `WithdrawInput/DebitCancellation` | Único camino de baja que cancela débitos |
| `write.ts` | `memberWriter.updateMember`, `sameAddress`, `revokeStaleMemberTokens`, `syncAccountEmail`, `MemberWriteError` | Único escritor "sin acta" de la ficha |
| `card-edit.ts` / `self-edit.ts` | listas blancas del modo carga / de `/mi/datos` | mismos topes de longitud |
| `card-options.ts`, `masked-name.ts` | listas de sugerencias; `maskedName` ("N***** C.") compartida por ASOCIATE y REEMPADRONATE (re-export desde `reregistration/rules.ts`) | |
| `labels.ts` | todas las etiquetas es-AR de los enums + `minuteName` + `REQUEST_STATUS_BADGE_VARIANT` + etiquetas del M6 | Un enum nuevo exige tocar `Record<Enum,string>` aquí (el tipo lo obliga) |
| `query.ts` | filtros/paginación/contadores del Padrón | cliente de Prisma inyectado |
| `books.ts` | `fetchBooks`, `fetchBookRows` | |
| `history.ts` | `reentryVerdict`, filtros, `fetchHistoryPage` | |
| `electoral.ts`, `electoral-export.ts` | padrón electoral | ver §6 |
| `export.ts` | Excel del padrón administrativo | |
| `minute-form.ts`, `minute-choice.ts`, `minute-date.ts`, `minute-edit.ts` | ver §5 | `minute-edit.ts` re-exporta `parseMinuteDate` |
| `auto-debit.ts` | `autoDebitSignal`, `AUTO_DEBIT_WARNINGS` (textos de aviso en baja y recategorización) | usa `isNotCancelled` (lista negra) |
| `subscription-amount.ts` | `subscriptionAmountPlan` (qué preapproval empujar al recategorizar y por qué se omite) | puro; redefine `cents` a propósito |
| `debit-adhesion.ts`, `member-debit.ts` | veredicto puro de adhesión; servicio (`start/preview/syncStatus/cancel`) del panel de socio | del lado `/mi`; `adhesionVerdict` pone la exención primera |
| `access.ts`, `invitation-email.ts`, `account-email-notice.ts` | canje de tokens, red del correo de invitación, avisos de mudanza de email | acceso, no padrón |
| `member-requests/{rules,service,notify}.ts` | ver §8 | |

`src/lib/minutes/*`: `filters.ts` (puro; la query de la PANTALLA de actas, no del picker), `references.ts`, `export-content.ts`, `export-pdf.ts`, `export-docx.ts`.
`src/lib/padron/*`: `mapping.ts` (`mapPadronRow`, `mapWithdrawalReason`, `isWithdrawnRow`, `updateDataForExisting`), `prune.ts` (`pruneBlockReasons`, `IMPORT_ADMISSION_DETAIL`), `withdrawal-fix.ts` (`decideWithdrawalFix`).

Invariantes a no romper: ninguna acción societaria sin acta ni `Movement`; `joinedAt` nunca se reescribe (reingreso y cambio de categoría no lo tocan); baja = misma transacción para estado + `debtAtWithdrawal` + tokens + `user.active` + solicitudes `superseded`; ninguna llamada de red dentro de `$transaction`; módulos puros reciben Prisma inyectado.

## 10. Tablas de Prisma que toca

`members`, `memberships`, `books`, `minutes`, `movements`, `member_requests`, `streets`, `action_tokens` (revoca/emite), `users` (+roles; `active`, `email`), `notifications` (vía mailer), `configuration` (`elecciones_en_curso`, `colaborador_habilitado`), `audit_log`. Lee: `fees`, `payments`, `mp_subscriptions` (cancelación y estado de débito), `fee_values`, `fee_exemptions`, `presentations` (ventana de recurso), `applications`, `reregistration_processes`, `reports` (referentes de acta).

## 11. Scripts de importación

Todos corren con `npx tsx scripts/<x>.ts`, cargan `dotenv/config` primero y escriben un asiento de auditoría (`padron_import`, `padron_prune`, importación de deuda).
- `import-padron.ts` (`datos/padron_socios.xlsx`, hoja `socios`): crea el `Book` N° 1 abierto (`upsert`, `openedAt = min(joinedAt)`, sin acta de apertura) y por cada fila crea en UNA transacción `Member` + `Membership` + `Movement admission` (sin `minuteId`, `detail = IMPORT_ADMISSION_DETAIL`). Idempotente por (libro, N° de socio): lo existente se saltea. Opcionales: `--update-existing` (pisa fichas vía `memberWriter`, con `updateDataForExisting` que nunca apaga `reentryBlocked`; salta filas que violen las invariantes de email y las reporta) y `--prune --yes` (borra fichas ausentes del Excel sólo si `pruneBlockReasons` da vacío y los totales de control dan; el chequeo corre ANTES de la primera escritura). Valida totales de control hardcodeados (`EXPECTED_ROWS=278`, `EXPECTED_ACTIVE=160`, `EXPECTED_GAPS` 28 números): un padrón nuevo exige actualizarlos. Aborta ante celdas ambiguas (`PadronDataError`) y deja `padron-import-report.txt`.
- `import-deuda.ts` (`datos/deuda.xlsx`, hoja `deuda`): cuotas `origin = "import"`, `status "pending"`, un `createMany` por socio. Planifica con `planDebtImport(rows, DEBT_SNAPSHOT_DATE)` de `lib/treasury/debt-import.ts` (otra área). Ancla = `DEBT_SNAPSHOT_DATE` (21/08/2026), no el reloj. Idempotente por socio (si ya tiene alguna cuota `import`, lo saltea entero); exige número Y DNI contra la base; nunca pisa cuotas existentes. Totales: 278 filas, 118 deudores, 3076 cuotas.
- `fix-withdrawal-reasons.ts [--apply]`: reconcilia sólo `withdrawal_reason` y `reentry_blocked` de socios ya dados de baja contra el Excel; seco por defecto; `decideWithdrawalFix` es puro; `auditStrict` dentro de la misma transacción del update; nunca cambia el estado societario ni baja un bloqueo. Idempotente. (CLAUDE.md: pendiente operativo correrlo en el VPS.)
- No abrir los `.xlsx`: tienen DNIs.

## 12. Pruebas (`tests/`, vitest, `TZ=UTC`, alias `@`)

Estilo dominante: unitarias con fakes/`vi.fn` de Prisma inyectado (los módulos puros reciben el cliente) o `vi.mock("@/lib/prisma", ...)` para actions. No hay test de integración con MariaDB para el padrón (`tests/integration/*` es de MP/recibos).
- Reglas y servicio: `member-rules`, `member-service` (fake de `$transaction` con libros, tokens, solicitudes), `member-write`, `update-member-action`, `card-edit`, `member-self-edit`, `member-actions` (incl. camino de bandeja), `members-withdraw-with-debits`, `member-auto-debit`, `auto-debit-action`, `member-category-mp`, `subscription-amount`.
- Consultas: `members-query` (fija que `fetchPadron` no manda `skip/take`), `members-books`, `members-history`, `members-electoral`, `electoral-export`, `members-export`, `members-labels`, `socios-tabs`.
- Actas: `minute-form`, `minute-choice`, `minute-edit`, `minute-actions`, `minutes-filters`, `minute-export-{content,docx,pdf,route}`, `actas-screen` (renderToStaticMarkup, Prisma mockeado; fija hrefs y `minuteName`; su fixture trae las ocho relaciones de `_count`).
- Padrón electoral/export: `padron-electoral-{route,screen}`, `electoral-actions-auth`, `padron-export-route`.
- Scripts: `padron-mapping`, `padron-prune`, `padron-withdrawal-fix`.
- Solicitudes de socios: `member-requests-{rules,service,notifier,notify}`, `solicitudes-socios-actions`, `mi-solicitudes-actions`.
- Exenciones en la ficha: `exemption-member-card-screen`, `exemption-blocks`.
- Pruebas de FUENTE (leen archivos): `section-tabs.test.ts` (clases de las barras de pestañas, incl. las de Socios/Solicitudes); `members-query` vigila una propiedad de comportamiento. Las pantallas se prueban con `renderToStaticMarkup` y `vi.mock` de Prisma/actions, no leyendo el fuente. Editar `socios-tabs.ts`, los `href` de actas o `REFERENCE_COUNT_SELECT` rompe `socios-tabs`, `actas-screen`, `minute-*` y `dashboard-cards`/`admin-nav`.

## 13. Cruces y zonas de choque

- **Tesorería**: `[id]/link/*` genera Checkout Pro; la pestaña Cuenta corriente usa `treasury/account`; `readmit`/`changeCategory`/baja cuentan `Fee` `pending`; la baja nunca toca `Fee`; electoral usa `treasury/rules` (`ACCRUING_CATEGORIES`, `debtAmount`) y `periodOf`; `member-debit.ts` y `debit-adhesion.ts` dependen de `treasury/{exemptions,fee-values,periods,rules,upcoming}`. El lote de cesantía (`tesoreria/deudores`) llama a `withdrawWithDebits` y usa `MinutePicker`.
- **MP**: `mpGateway` (`cancelPreapproval`, `updatePreapprovalAmount`), `mp/subscription-status` (`isKnownDead`, `isNotCancelled`, `canStillCharge`), `mp/link-subscription` (sube `autoDebit`). `changeCategoryAction` empuja el monto a MP ANTES de escribir la ficha y compensa con el monto anterior si el servicio falla.
- **Re-empadronamiento (M6)**: `reregistration/*` escribe `Member` (validación de presentaciones vía `memberWriter`), da bajas por `withdrawWithDebits`, cierra el libro (`close-book.ts`: foto en `memberships`, `Movement book_migration`, abre Libro 2) y es consumidor de `MinutePicker`. `history.ts` y la ficha leen `presentations.appealUntil`. `maskedName` se re-exporta desde `reregistration/rules`.
- **Exenciones**: `activeExemption` (de `treasury/exemptions`) es la única fuente en ficha, link, adhesión; `discardUnusedMinute` y `minuteName` están pensados para ellas; `MovementType` incluye `fee_exemption*`.
- **Panel del socio (`/mi`)**: `self-edit.ts`, `member-debit.ts`, `electoral.ts` (credencial), `member-requests/service.ts` (lado socio), `requireMember`. Las reglas de solicitud (`canCreateRequest`) y las del operador (`rules.ts`) se mantienen en espejo a mano (mismos textos para elecciones y deuda).
- **Solicitudes (Altas)**: `applications/record.ts` es un segundo escritor de alta y reingreso (crea `Member`+`Membership`+`Movement` fuera de `memberService`); `requireOpenBook`, `sameAddress`, `revokeStaleMemberTokens`, `syncAccountEmail` se comparten. Un cambio de regla en `admit`/`readmit` hay que replicarlo ahí.
- **Reportes (M7)**: `Report.filedMinuteId` es un referente de acta.
- **Navegación**: `lib/admin/nav.ts` (Socios, Actas, Solicitudes; Padrón electoral `superadminOnly`) y `dashboard-cards.ts` (test las sincroniza).

## 14. Trampas

1. `service.readmit` y `applications/record.ts` (reingreso) NO crean `Membership` en el libro abierto. Hoy no importa (todos están en el Libro 1 abierto), pero tras cerrar el Libro 1 y abrir el 2, un ex-socio que quedó sólo en el libro cerrado y reingresa quedaría `active` SIN número en el libro abierto: no aparece en el Padrón (`padronWhere` filtra por membresía en libro abierto) y el electoral lo lista con "—". El cierre migra sólo a los vigentes. No verificado contra un cierre real; es lectura de código.
2. `memberService.admit` no revisa DNI duplicado ni toma lock: `admitAction` pre-valida el DNI, pero cualquier `P2002` posterior (incluida una colisión de `(bookId, memberNumber)` por dos altas simultáneas) se muestra como "Ya existe un socio con ese DNI".
3. El schema no impide dos libros abiertos ni un `Movement` sin acta; `requireOpenBook` sólo protege las altas.
4. Las pantallas del Padrón filtran por libro ABIERTO; el Histórico no. Los contadores (`fetchPadronCounts`) también.
5. `padron-export/route.ts` fija `filename="padron-libro-1.xlsx"` aunque el libro abierto sea otro.
6. `debtAtWithdrawal` sobrevive al reingreso a propósito: nunca decidir por él (usar cuotas `pending`); el Excel y las insignias lo guardan con `status === "withdrawn"`.
7. En `server action` ("use server") todo lo exportado es endpoint: por eso los `State`/schemas no se exportan. Los formularios cliente repiten el tipo estructural.
8. `parseForm` sólo entiende `ZodObject` con `.shape`; el acta se parsea aparte (no fusionar con `minuteSelectionSchema`).
9. Las fechas civiles son mediodía UTC; `parseMinuteDate` compara contra el día civil de hoy, no el instante (un acta de hoy se rechazaba antes de las 09:00 AR).
10. `service.withdraw` pone `user.active=false`; `suspend` NO toca tokens ni cuenta; sólo baja y reingreso mueven `active`.
11. Cualquier acción que cree un acta NUEVA antes de que el servicio pueda rechazar tiene que pre-validar lo barato y compensar con `discardUnusedMinute` (patrón de `runAction`, `nuevo/actions.ts`, `solicitudes/actions.ts`, tesorería/exenciones).
12. `fetchPadron` (sin paginar) es compartido con el Excel; `fetchPadronPage` es la de pantalla. Nunca meter `skip/take` en la primera.
13. El PDF/Word de una acta NO incluye iniciativas tratadas (`reportsFiled`) ni exenciones propias: ver §15.
14. `import-padron` y `import-deuda` tienen totales hardcodeados; un padrón/deuda nuevo hace abortar la corrida hasta actualizar las constantes (y `DEBT_SNAPSHOT_DATE`).
15. Los tres selects de categoría y los dos de motivo de baja son listas literales a mano.

## 15. Diferencias docs vs código y sorpresas

- `docs/04` §Movimiento: lista siete tipos y dice `acta_id` obligatoria salvo `migracion_libro`. Código: nueve (`fee_exemption`, `fee_exemption_revoked`), `Movement.minuteId` nullable (`schema.prisma`, `Movement`), y `import-padron.ts` crea admisiones sin acta.
- `docs/04`: "Solo puede existir UN libro abierto" — lo sostiene sólo `requireOpenBook` en tiempo de alta, no el schema (`service.ts` lo dice).
- REG-06 (`docs/02`): "job mensual que detecta y propone el pase a vitalicio". No hay tal job: `src/app/api/cron/` tiene `accrual, applications, digest, reconcile, reminder` y ningún código de `members` ni de `padron` lo calcula. El pase a vitalicio hoy sólo existe como categoría elegible a mano.
- `references.ts` cuenta `reportsFiled` (así el listado dice "1 asiento"), pero `export-content.ts`/la ruta de export no lo incluyen: una acta que sólo respalda una iniciativa exporta "Sin asientos registrados". Idem las exenciones: se exportan como línea del `Movement`, no como entidad (correcto).
- Comentarios de `minute-choice.ts` y `minute-picker.tsx` hablan de "diez" y "ocho" consumidores del `MinutePicker`; hay 11 archivos.
- `socios-tabs.ts` conserva un comentario de cabecera ("Libros e Histórico dan 404 hasta que esas tasks…") que ya no es cierto; ambas pantallas existen. Lo mismo `socios/layout.tsx` ("Libros e Histórico todavía no existen").
- Cifras del padrón inconsistentes en comentarios: `padron-export/route.ts` y `query.ts` hablan de "283 socios"/"279 filas"; los totales de control reales del script son 278 filas / 160 vigentes (CLAUDE.md dice 278 y 160). No es lógica, pero no usarlas como referencia.
- La spec/CLAUDE.md dicen que el cierre de libro escribe la foto; `books.ts` ya la consume pero el comentario del tipo `BookRow` todavía dice "hasta que el cierre de libro escriba esas columnas": desactualizado.
- `collaborator`: las guardas del lado socio (`requestableCategories`, `collaboratorEnabled`) respetan la llave `colaborador_habilitado`; el lado admin (`CATEGORIES` de `[id]/actions.ts` y de `nuevo/actions.ts`, y el `<select>` de `readmit`/`categoria`) ofrece y acepta `collaborator` siempre. Es consistente con CLAUDE.md ("las pantallas de admin no cambian"), pero es una diferencia a recordar.

## 16. Deuda y pendientes visibles en el código

- Pase automático a vitalicio (REG-06) sin implementar.
- Reingreso sin `Membership` en el libro abierto tras un cierre (trampa 1): sin cobertura ni mensaje.
- `padron-export` con nombre de archivo fijo `libro-1`.
- Listas de categorías/motivos duplicadas en cuatro archivos; textos de reglas (elecciones, deuda) duplicados entre `rules.ts` y `member-requests/rules.ts` "en espejo".
- `[accion]/page.tsx` y la ficha no usan `minuteName` en todas partes.
- `discardUnusedMinute` hace hasta 7 `COUNT` en cadena y su `Pick<PrismaClient,…>` hay que mantenerlo a mano al agregar referentes; la edición de fecha de un acta (`minute-edit.ts`) sólo bloquea por `Movement` y `Book`, no por otros referentes con fecha propia (valores de cuota, exenciones, procesos).
- Padrón electoral: cada carga de la pantalla (GET) escribe un audit `electoral_roll_generated` (recargar suma asientos).
- `import-padron.ts --update-existing` no manda mails de mudanza de dirección (lo reporta como warning).
- Pendiente operativo (CLAUDE.md): correr `scripts/fix-withdrawal-reasons.ts` en el VPS.
