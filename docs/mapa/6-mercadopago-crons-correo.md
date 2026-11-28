# Mapa 6 — Mercado Pago, crons y correo

Relevado sobre `main` en `09f8560`. El mapa orienta; **el código manda**. Todo lo que
sigue se leyó en el código (archivo y línea cuando importa). Esta área mueve plata
real de vecinos: antes de cambiar algo, leé el archivo entero, no sólo este mapa.

## Qué cubre

- `src/lib/mp/*` (22 archivos): gateway, retry, firma, procesador del webhook,
  `resolve.ts`, bandeja (`unmatched.ts`, sólo el lado que escribe), conciliación,
  estados de suscripción, links de pago, vinculación, lote REG-34, textos.
- `src/app/api/webhooks/mp/route.ts` — el único webhook.
- `src/app/api/cron/{reconcile,applications,accrual,reminder,digest}/route.ts` y
  `src/lib/cron/auth.ts`. Los módulos que esos crons llaman viven en otras áreas
  y acá se describe sólo su contrato con la ruta: `src/lib/applications/cron.ts`,
  `src/lib/treasury/accrual.ts`, `src/lib/treasury/reminder.ts`,
  `src/lib/admin/digest.ts`, `src/lib/reports/retention.ts`.
- `src/lib/email/{transport,index,batch-cap,templates,kinds,pauses}.ts`.
- Pantallas de admin que operan MP: `/admin/tesoreria/suscripciones` (lista,
  `[preapprovalId]/vincular`, `[preapprovalId]/cancelar`), `/admin/tesoreria/valores`
  (lote REG-34), los ids de plan en `/admin/configuracion`. La adhesión del socio
  (`src/lib/members/member-debit.ts`, `src/app/mi/debito/*`) y la baja con débitos
  (`src/lib/members/withdraw-with-debits.ts`) se describen por su uso de MP.
- `deploy/backup/sigev-backup.sh` (antes `scripts/backup.sh`), `deploy/cron/sigev.crontab`, `scripts/dev/seed-unmatched.ts`.
- NO cubre: el interior de `src/lib/treasury/*` (mapa 5) ni la pantalla de la bandeja
  `/admin/tesoreria/sin-conciliar` (mapa 5).

## El gateway (`src/lib/mp/gateway.ts`)

Único punto de contacto con la API. El dominio consume el tipo `MpGateway`; nadie más
importa el SDK `mercadopago` (v2). `makeMpGateway()` sin argumentos; el cliente del SDK
se arma **lazy** en la primera llamada (`mp()`, l. 264-268), así importar el módulo sin
`MP_ACCESS_TOKEN` no explota; `accessToken()` tira recién al usarlo. Singleton:
`export const mpGateway = makeMpGateway()` (l. 494).

Los **doce** métodos (el tipo, l. 62-116):

| Método | Endpoint | Cómo | Reintento 429 |
|---|---|---|---|
| `getPlan(planId)` | `GET /preapproval_plan/{id}` | SDK `PreApprovalPlan.get`; tira si no hay `auto_recurring.transaction_amount` | sí |
| `createPreapproval({reason,amount,payerEmail,externalReference,backUrl})` | `POST /preapproval` | SDK; body SIN plan, `auto_recurring` mensual ARS inline, `status:"pending"`, SIN `notification_url` (l. 354-368). Devuelve `{id, initPoint, status}`; tira si falta `id`/`init_point` | **no** (escritura) |
| `cancelPreapproval(id)` | `PUT /preapproval/{id}` `{status:"cancelled"}` | SDK `update` | **no** |
| `updatePreapprovalAmount(id, amount)` | `PUT /preapproval/{id}` `{auto_recurring:{transaction_amount, currency_id:"ARS"}}` | SDK | **no** |
| `getPreapproval(id)` | `GET /preapproval/{id}` | SDK → `mapPreapproval` | sí |
| `getPayment(id)` | `GET /v1/payments/{id}` | SDK → `mapPayment` (tira si no hay `transaction_amount`) | sí |
| `getAuthorizedPayment(id)` | `GET /authorized_payments/{id}` | `fetch` directo | sí |
| `searchPreapprovals({status?})` | `GET /preapproval/search` | `searchAll` con `limit=100` | sí |
| `searchAuthorizedPayments(preapprovalId)` | `GET /authorized_payments/search?preapproval_id=` | `searchAll` **sin** `limit` | sí |
| `searchPayments({since})` | `GET /v1/payments/search` `sort/range=date_approved`, `criteria=desc`, `begin_date=since`, `end_date=now`, **`status=approved`**, `limit=100` | `searchAll`; descarta filas sin monto en vez de tirar (l. 437-439) | sí |
| `ownAccountId()` | `GET /users/me` | `fetch`; cachea SÓLO un éxito en el closure `ownId` (por instancia ⇒ por proceso; rotar token exige restart de PM2) | sí |
| `createPreference({title,amount,externalReference,backUrl,notificationUrl,expiresAt})` | `POST /checkout/preferences` | SDK; un ítem `quantity:1`, `auto_return:"approved"`, las tres `back_urls` iguales, `expires:true` + `expiration_date_to` en ISO con `-03:00` (`toMpDateTime`, l. 163) | **no** |

Mapeos (los únicos que parsean JSON de MP): `mapPayment` expone `subscriptionId` desde
`point_of_interaction.transaction_data.subscription_id` (`""` → null) y `collectorId`
desde `collector_id` (ausente/nulo/vacío → null, número → texto). `isoToDate` es el
único parseo de fechas de MP.

**Paginación** (`searchAll`, l. 289-314): avanza `offset += page.length`, corta en
página vacía o `offset >= paging.total`. `pageSize` opcional porque
`/authorized_payments/search` responde 400 `Invalid value for limit` por encima de ~15
(medido); omitido pagina de a 12. Un no-2xx lanza `httpFailure` (l. 134): `Error` con
`status` colgado y `retryAfterMs` si `Retry-After` son dígitos puros; drena el body.

**Retry** (`src/lib/mp/retry.ts`): `withMpRetry` reintenta **sólo** si
`describeMpError(e).status === 429` (el SDK lanza el cuerpo crudo con `status`; el
`fetch` directo lo cuelga en el `Error`). Esperas `MP_RETRY_DELAYS_MS = [1000, 3000]`
(dos reintentos); cada espera = `max(delay, min(retryAfterMs, 8000))` + jitter
`round(random() × 1000)`. El `Retry-After` corto no acorta (el delay propio es piso).
Un retry de búsqueda rehace la búsqueda entera desde `offset=0`. Sin estado de módulo.
Envuelve sólo las 8 lecturas (`gateway.ts` l. 481-491). El 429 `local_rate_limited` es
cuota compartida entre clientes de MP: por eso el cron corre a las 03:17 y el paso 2/3
de la conciliación duerme `SUBSCRIPTION_PACING_MS = 250` entre suscripciones.

**Diagnóstico** (`src/lib/mp/error-log.ts`): `describeMpError(e)` → `{status, message,
code, cause[], keys, retryAfterMs?}` a la defensiva; `mpErrorLog(op, ref, e)` arma una
línea `mp:{op} k=v status= code= message="…" cause=[…]`. Todo pasa por `maskEmails`
(Ley 25.326). Úsalo en todo `catch` de MP: `codeOf`/`safeMessage` genéricos dan
"unknown"/"[object Object]" con el SDK.

## El webhook (`src/app/api/webhooks/mp/route.ts`)

`runtime = "nodejs"`. Recorrido de un `POST`:

1. Sin `MP_WEBHOOK_SECRET` → **500** `not_configured`.
2. `legacyIpn = query tiene "topic" && no tiene "data.id"` — se calcula ANTES de leer el
   body (l. 89).
3. `req.json()` falla → si `legacyIpn`: `ignoreLegacyIpn` (**200**
   `{"ignored":"legacy_ipn"}`, asiento `webhook_legacy_ipn` con `topic` ≤32 chars);
   si no: **400** `bad_json`, sin asiento.
4. `dataId = (query "data.id" ?? body.data.id).toLowerCase()`; debe matchear
   `^[a-z0-9-]{1,64}$` (los preapproval son hex de 32: no filtrar "sólo dígitos").
   Falla → `legacyIpn` ? 200 legacy (ésta es la rama que ejecuta la IPN real, que llega
   CON JSON) : **400** `bad_data_id`, con asiento `webhook_rejected_signature`
   `{reason:"malformed_data_id"}` **sólo si** venían `x-signature` y `x-request-id`.
5. `validateMpSignature` (`signature.ts`): header `ts=…,v1=…`, manifiesto
   `id:{dataId};request-id:{x-request-id};ts:{ts};`, HMAC-SHA256 hex, `timingSafeEqual`,
   tolerancia ±5 min (`ts` en segundos × 1000). Falla → **401** `invalid_signature`
   (asiento sólo si traía las dos cabeceras). Nada se persiste antes de la firma.
6. `topic = body.type ?? body.topic ?? query "type" ?? "unknown"`.
   `externalEventId = body.id ?? "{topic}:{dataId}:{body.action}"`, recortado a 128.
7. **Capa 1 de idempotencia**: `webhookEvent.create({origin:"mp", externalEventId,
   topic, payload crudo})`. Si choca (cualquier error, no sólo P2002) → `findUnique`
   por `[origin, externalEventId]`: no existe → **500** `storage`; con `processedAt` →
   **200** `ignored_duplicate`; sin `processedAt` → se reprocesa la misma fila.
8. `webhookProcessor.process({topic, dataId})` → OK: `processedAt`, `result` (≤64),
   `error:null` → **200** `{result}`. Excepción (técnica) → `error` = `mpErrorLog(...)`
   ≤500 → **500** `processing_failed` (MP reintenta).

Tópicos atendidos por el procesador: `payment`/`payments`, `subscription_preapproval`,
`subscription_authorized_payment`; cualquier otro (firmado) → `unknown_topic` con 200.
`merchant_order` llega como IPN legacy (`?id=&topic=merchant_order`) y muere en
`ignoreLegacyIpn`. Por qué 200 y no 4xx: un 4xx sostenido es algo que MP puede terminar
deshabilitando (medido: reintentó IPN de agosto 6 veces por día, `docs/11` J.8).

**Capa 2 de idempotencia**: `Payment.mpPaymentId` (unique) — la consulta previa en
`loadContext`/`resolve` regla 1, y adentro de tesorería la consulta previa + el P2002
del INSERT. Anular un recibo NO borra `mpPaymentId`.

## El procesador (`src/lib/mp/webhook-processor.ts`)

`makeWebhookProcessor(deps)` con deps inyectadas (`db`, `gateway`, `treasury`,
`unmatched`, `feeValues`, `mailer`, `sendReceiptEmail`, `audit`, `auditStrict`, `now`).
Expone `process(input)` y `applyPayment(p, preapprovalId, opts?)` (lo reusa la
conciliación). Principio: **nunca lanza por regla de negocio**; lanza sólo por fallo
técnico (MP o base). `WebhookResult` es una unión cerrada y `WEBHOOK_RESULTS` un
`Record` que obliga a declarar cada result nuevo (y `reconcile.ts` `OUTCOME_OF` también).

Por tópico:
- `onPayment(id)`: `getPayment(id)` → `applyPayment(p, p.subscriptionId)`.
- `onAuthorizedPayment(id)`: `getAuthorizedPayment(id)`; sin `paymentId` o
  `status !== "processed"` → `authorized_payment_traced`; si no, `getPayment` →
  `applyPayment(p, a.preapprovalId)`.
- `onPreapproval(id)`: `getPreapproval` → `mpSubscription.updateMany` por
  `preapprovalId` (status, amount `toFixed(2)`, payerEmail, externalReference,
  lastSyncAt) → `subscription_synced` / `no_match`. NO toca `Member.autoDebit`.

`applyPayment` paso a paso (l. 600-670):
1. Budget = `opts.mailBudget ?? UNLIMITED_MAIL_BUDGET` (el webhook no topea).
2. `status ∈ {refunded, charged_back}` → `treasury.refundPayment({mpPaymentId,
   reason:"Reembolso en Mercado Pago"})`; `TreasuryError` o `kind !== "refunded"` →
   `refund_ignored`; si no, asiento `payment_refunded` → `payment_refunded`.
3. `status === "rejected"` → dentro de `paymentMutex` clave `mp:{id}`, `noticeRejection`
   (atrapado con `.catch`) → `payment_rejected_traced`. El aviso: socio por
   `pago:{id}:{n}` o por la `MpSubscription` del preapproval; sólo socio `active|suspended`,
   con email, no `bounced`, y dedupe por `Notification` `payment_rejected` `sent` cuyo
   `payloadSummary` empieza con `"cobro rechazado #{mpPaymentId} "`. Correo
   `paymentRejectedEmail` con motivo de `rejectionReason(statusDetail)`. Asiento
   `payment_rejected` SIEMPRE, con `outcome` (`sent|no_member|member_missing|not_current|
   no_email|bounced|duplicate|error`). El destinatario es el email de la FICHA, nunca
   `p.payerEmail`.
4. Cualquier otro status ≠ `approved` → `payment_ignored`.
5. `approved`: dentro de `paymentMutex` `mp:{id}` → `loadContext` (5 lecturas en
   paralelo: `payment` por mpPaymentId; `mpSubscription` por preapprovalId;
   `mpSubscription.findFirst` por `externalReference` sólo si la ref es `solicitud:`;
   `application` de `solicitud:{id}`; `member` de `pago:{memberId}:{n}`) →
   `resolveMpPayment` → switch:
   - `already_processed` → `closeInboxRow` (cierra fila `open` de la bandeja,
     best-effort) → `already_processed`.
   - `debit` / `link` → `applyToMember`: `registerOrTrace(registerPayment({memberId,
     type: kind, n: debit?1:n, amount: transactionAmount, paidAt: dateApproved ?? now,
     mpPaymentId, preapprovalId (sólo debit), actorId:null}))`. `null` (TreasuryError,
     asiento `payment_not_applied`) → bandeja `treasury_rejected`;
     `already_processed` → closeInboxRow; `no_pending_withdrawn` → bandeja
     `withdrawn_no_pending`; `registered` → `emailReceipt` + asiento `payment_applied`
     `{…, emailed}`; si link y `cents(unit×n) ≠ cents(pagado)` → asiento
     `link_amount_mismatch` (la imputación se hace igual) → `link_applied` /
     `debit_applied`.
   - `entry` → `applyEntry`: dos `updateMany` condicionales (`pending_payment` →
     `approved_pending_minute`; si 0, `expired` → `approved_pending_minute` = "revivió")
     escribiendo `mpPaymentIdEntry` y `entryAmount`; si revivió, `auditStrict`
     `APPROVED_AFTER_EXPIRY_ACTION` (atrapado, log CRÍTICO). Después SIEMPRE
     `registerPayment({memberId: app.memberId, applicationId, type:"entry", n:0, …})`
     (repone el `Payment` si un intento anterior murió entre las dos escrituras). Si la
     transición la hizo esta llamada: `applicationAcceptedEmail` por `sendToApplication`
     (SIN budget; un fallo deja asiento `application_accepted_email_failed`) →
     `application_approved` o `application_approved_after_expiry`. Si no transicionó,
     devuelve lo que pasó con el Payment (`entry_payment_recovered`,
     `already_processed`, `unmatched_*`).
   - `unmatched` → `toInbox(reason)`: `unmatched.record(...)` + asiento
     `payment_unmatched` (ids, motivo, monto; sin email) → `unmatched_{reason}`.

`emailReceipt` (l. 254): `budget.take()` antes de leer el PDF (sin cupo → "deferred");
`sendReceiptEmail` con `no_email`/`voided` → `budget.refund()`; si tira → "error"
(nunca 500).

### `resolve.ts` — la tabla (función pura, en orden)

1. Existe `Payment` con este `mpPaymentId` → `already_processed`.
2. **Excepción a la regla de oro**: la solicitud de `solicitud:{id}` tiene
   `mpPaymentIdEntry === mpPaymentId` → `entry` (ese dinero ya fue declarado ingreso;
   nunca se re-imputa como cuota, REG-14).
3. **Regla de oro — la suscripción manda**: hay `preapprovalId` y `MpSubscription`
   local con `memberId` → `debit` (memberId de la suscripción).
4. Hay `preapprovalId`, la suscripción local tiene `memberId: null` y hay `application`
   cargada: `mpPaymentIdEntry` null (o ESTE id) → `entry`; si no → `unmatched
   duplicate_entry`. (Si no hay application cargada, sigue a 5.)
5. Ref `pago:{memberId}:{n}` válida: socio existe → `link` con `n`; si no →
   `unmatched no_reference`.
6–7. Ref `solicitud:{id}`: application existe → `entry` si no tiene ingreso (o es
   éste); si ya tiene otro ingreso y `memberId` → `debit` a ese socio; si no →
   `duplicate_entry`. Application no existe → `debit` al `memberId` de la
   `MpSubscription` hallada por `externalReference`, o `application_missing`.
8. Hay `preapprovalId` (suscripción que no conocemos) → `no_subscription`.
9. Nada → `no_reference`.

Motivos de bandeja (`unmatched.ts` `UNMATCHED_REASONS`): `no_reference`,
`no_subscription`, `application_missing`, `duplicate_entry`, `withdrawn_no_pending`,
`treasury_rejected`. `record()` es idempotente por `mpPaymentId` (P2002 → "exists") y,
si llega con `preapprovalId` y la fila está `open` sin él, se lo completa.
`openRowsForSubscription` busca filas `open` por `preapprovalId` O `externalReference`
(lo usa la vinculación). La pantalla de la bandeja es del mapa 5.

## Referencias externas (`src/lib/mp/references.ts`)

| Formato | Quién la acuña | Quién la lee |
|---|---|---|
| `solicitud:{id}` (`APPLICATION_REF`) | `asociate/actions.ts` `startPaymentAction` (l. 787 y 831, con literal, no con `applicationReference()`) en el preapproval y en `MpSubscription.externalReference` | `resolve.ts` 6–7, `loadContext`, reconcile paso 4 (huérfanas) |
| `pago:{memberId}:{n}` (`PAYMENT_LINK_REF`, `n` 1..`MAX_LINK_FEES`=60) | `payment-link.ts` vía `paymentLinkReference` (admin y `/mi/cuenta`) | `resolve.ts` 5, `noticeRejection`, `link_amount_mismatch` |
| `socio:{id}` (`MEMBER_SUBSCRIPTION_REF`) | `member-debit.ts` `start` (preapproval y fila local) | **nadie lo usa para imputar** (la fila nace con `memberId`; regla 3). Es para el operador. Una huérfana `socio:` no se recrea en el paso 4: sólo cuenta en `orphanPreapprovals` |
| ref libre (suscripción creada a mano en el panel de MP) | MP | vinculación (`openRowsForSubscription` por ref) |

`n` es una CANTIDAD, no períodos: qué cuotas cubre lo decide `allocate` en tesorería.

## Suscripciones (débito)

- **Alta sin plan** (`createPreapproval`): el flujo con `preapproval_plan_id` exige
  `card_token_id` (medido). Creadores: el wizard ASOCIATE (`startPaymentAction`) y
  `/mi/debito` (`memberDebit.start`). Los dos: monto = `feeAmountFor(categoría,
  feeValueReader.current())`, cortan antes de MP sin valor vigente, `reason =
  subscriptionReason("")` (→ "Cuota {SITE.shortName}", ≤60 chars y ≤60 bytes,
  `reason.ts`), y si la escritura local falla con el preapproval ya vivo **no invitan a
  reintentar** (crearía un segundo mandato). Checkout = `checkoutUrlFor(id)`
  (`…/subscriptions/checkout?preapproval_id={id}&activation=true`), no se persiste
  `init_point`.
- **Estados** (`subscription-status.ts`, tres preguntas, no dos):
  `canStillCharge` = lista BLANCA `CHARGEABLE_STATUSES = [authorized, pending, paused]`
  (qué sincroniza la conciliación, guarda de adhesión, `autoDebit` al vincular);
  `isNotCancelled` = `!isKnownDead` = lista NEGRA de un valor `cancelled` (qué se
  cancela en la baja, qué lista "Sin vincular", qué cuenta como huérfana);
  `isCharging` = sólo `authorized` (`/admin/salud`, `/mi`, `subscription-amount.ts`).
  El lote REG-34 usa `authorized` a secas por su cuenta. `cancel-effect.ts` traduce el
  estado a la frase de confirmación (4 casos, versión admin y versión "vos").
- **`notification_url` no sirve en un preapproval**: MP la acepta y la descarta. Los
  avisos de suscripción dependen 100 % de la config del panel de MP (las DOS solapas,
  `docs/11` J.6). Si se rompe, la red es la conciliación.
- **Adhesión desde `/mi`** (`members/member-debit.ts` + `members/debit-adhesion.ts`):
  `start` exige `status === "active"`; veredicto puro `adhesionVerdict` en este orden:
  exención vigente (`activeExemption`) → categoría que paga → ninguna suscripción
  `canStillCharge` → no pagó (`debit|link|cash|entry`) en el mes civil AR → tiene email.
  Fila local nace con `memberId`, `linkedManually:false`, y `member.autoDebit = true` en
  la misma transacción. `syncStatus` (vuelta `?volvio=1`) refresca la más nueva.
  `cancel` sólo si la suscripción es del socio (si no, mismo error que inexistente),
  MP primero, espejo después en su propio try; baja `autoDebit` sólo si no queda otra
  `countChargeable`. Rate limit `memberPayLimiter` en las actions.
- **Cancelación**: `cancelPreapproval` la llaman la baja (`withdraw-with-debits.ts`,
  después del commit, lista negra, devuelve `{cancelled, failed[{preapprovalId,code}]}`),
  el botón de `/admin/tesoreria/suscripciones/[id]/cancelar` (admin, **sólo** socio
  `withdrawn`, relee estado si MP falla por carrera, asientos `subscription_cancelled`
  / `subscription_cancel_failed`), `/mi/debito/cancelar`, el rechazo y la
  recategorización de solicitudes (`admin/solicitudes/actions.ts` l. 324 y 478), la
  expiración del cron de solicitudes y el **paso 4 de la conciliación** (cancela en MP,
  sin humano, huérfanas de solicitudes `rejected|expired`).
- **Cambio de monto**: `updatePreapprovalAmount` desde recategorización de solicitud
  (MP primero; si falla corta), cambio de categoría del socio
  (`admin/socios/[id]/actions.ts` l. 340, con compensación best-effort l. 367) y el lote.
- **Vinculación** (`link-subscription.ts`, action `vincular/actions.ts`,
  `requireSuperadmin`, `confirmToken = "{preapprovalId}|{memberId}"` anti mis-click):
  relee `getPreapproval`, crea la fila (`linkedManually:true`) y pone `autoDebit` si
  `canStillCharge`, en una transacción; P2002 → "ya está vinculada". Después, FUERA de
  la transacción, aplica una por una las filas `open` de la bandeja con
  `registerPayment(type:"debit", n:1, actorId)`; manda recibos con `makeMailBudget()`.
- **Lote REG-34** (`fee-value-batch.ts`, action `valores/actions.ts`
  `applyFeeValueBatchAction`, superadmin, recibe OBJETO `{only?: string[]}` ≤200 ids):
  `listDivergent` = filas `authorized` con `memberId`, comparadas en centavos contra
  `feeAmountFor(categoría viva)` usando `MpSubscription.amount` (no relee MP). Tanda
  `BATCH_SIZE = 25` en serie; MP primero, espejo después (`MIRROR_FAILED` si falla el
  espejo). `shouldContinue` corta sólo si hubo fallos sin ningún éxito. Asiento
  `fee_value_applied` sin nombres. `fee-value-batch-chunks.ts` existe para que el
  cliente no importe Prisma.
- **Planes**: `mp_plan_active_id` / `mp_plan_shared_id` en `Configuration`, editados en
  `updateConfigAction` (superadmin, string ≤64, sin validar formato). Único consumidor:
  paso 5b de la conciliación (`getPlan`).

## Checkout Pro / links de pago

- `payment-link.ts` `makePaymentLinks({gateway, feeValues, baseUrl}).create({member, n})`:
  valida `n` antes de todo (`bad_n`), sin valor → `no_fee_value`, categoría sin cuota →
  `category_without_fee`; `amount = unit × n`; `expiresAt = at + 72 h`
  (`PAYMENT_LINK_TTL_MS`, contado desde el instante en que se leyó el valor);
  `backUrl = {AUTH_URL}/mi/cuenta?volvio=1`; `notificationUrl = {AUTH_URL}/api/webhooks/mp`.
  La preferencia NO se persiste. Dos llamadores: `admin/socios/[id]/link/actions.ts`
  (`requireAdmin`) y `mi/cuenta/actions.ts` (`requireMember({allowSuspended:true})` +
  `memberPayLimiter`).
- **Sello** (`payment-link-seal.ts`): HMAC-SHA256 con `AUTH_SECRET` sobre
  `"memberId n amount url"`; el reenvío por email (`emailPaymentLinkAction`) exige el
  sello y que la URL empiece con un prefijo de MP. Evita mandarle a A un link que
  acredita a B.
- **Vuelta** (`return-status.ts`): `readReturnOutcome` mira `collection_status`, `status`,
  `payment_status` (Map, no objeto); `returnView` decide la tarjeta (un pago nuevo
  durante el sondeo manda; `approved` en la query solo no alcanza);
  `hasRecentLinkPayment` ventana de 10 min.

## Pagos ajenos

- `gateway.ownAccountId()` = id de `/users/me`, cacheado por proceso, con retry.
- `own-collection.ts` `isOwnCollection(p, ownId) = collectorId !== null && collectorId
  === ownId` ("propio o nada", falla cerrada). `FOREIGN_PAYMENT_ACTION =
  "payment_foreign"`.
- La guarda vive **sólo en el paso 1 de la conciliación** (`reconcile.ts` l. 262-286):
  si `/users/me` falla, el paso 1 no corre (`payments.owner` en `errors`, 207). Un
  ajeno suma `paymentsForeign` y deja UN asiento por pago (consulta previa por
  `[action, entity, entityId]`, sin lock). **No** está en `applyPayment`: si MP cambia
  el payload, se apaga la red (visible en salud) y no el asiento de cobros reales por
  webhook. Lo que llega por webhook no pasa por esta guarda.

## Los crons

Comunes: `checkCronAuth` (`src/lib/cron/auth.ts`): sin `CRON_SECRET` → **503**; bearer
distinto (comparación de largo + `timingSafeEqual`) → **401**. Todas las rutas
`runtime="nodejs"`, `POST`. `CRON_JOBS` = `reconcile|applications|accrual|reminder|digest`.
Semántica: **200** sin errores, **207** corrida entera con errores, **500** si se cayó
la corrida entera (al body no va el mensaje; `CronRun.error` = `safeMessage` ≤500).
Horarios (los fija `deploy/cron/sigev.crontab`, el crontab del usuario `sigev`; `tests/deploy-files.test.ts` controla las cinco horas y que cada ruta exista):

| Ruta | Hora | `willAct` | Abre `CronRun` | ok | Escotilla | Asiento |
|---|---|---|---|---|---|---|
| `/api/cron/reconcile` | 03:17 | no (siempre actúa) | siempre, antes de correr | `errors.length === 0` | — | `reconcile_cron` |
| `/api/cron/applications` | 08:05 | no | siempre, antes de correr | `errors === 0` | — | `applications_cron` (también en el 500, con el parcial y `failed:true`) |
| `/api/cron/accrual` | 00:30 | `isFirstCivilDayOfMonth` (en `accrual.ts`) | sólo si actúa o `force` | `errors.length === 0` | `?force=1|true`, `?upTo=AAAA-MM` en [`IMPORT_COVERAGE_FLOOR`, mes corriente−1]; otro valor → 400 antes de tocar la base | `accrual_cron` (summary + `forced`) |
| `/api/cron/reminder` | 10:00 | `isLastCivilDayOfMonth` (en `reminder.ts`) | sólo si actúa o `force` | `errors.length === 0` | `?force=1|true`; texto "venció" lo decide el calendario (`reminderPeriodFor`) | `reminder_cron` |
| `/api/cron/digest` | 07:30 | `hasNews(data)` decidido en la ruta tras `collect()` | sólo si hay novedades | `failed === 0` | ninguna (a propósito) | `digest_cron` |

Skips responden 200 `{skipped:"not_first_day"|"not_last_day"|"no_news"}` y NO escriben
`CronRun`. `/admin/salud` (`src/lib/admin/health.ts` l. 35-43) espera reconcile y
applications cada 24 h, accrual/reminder cada 31 d, digest cada 7 d; *stale* al doble.

**Conciliación** (`src/lib/mp/reconcile.ts`, `makeReconcile(deps).run()`), pasos
aislados con `fail(step, refs, e)` (log completo + `errors[]` con `status/code/message/
cause` ≤240 chars, tope 50 + `errorsOmitted`):
1. `ownAccountId()`; si OK, `searchPayments({since: now − 72 h})`; por pago: ajeno →
   `paymentsForeign` + asiento; tiene `Payment` local o **cualquier** fila de bandeja
   (cualquier status) → skip; si no `applyPayment(p, p.subscriptionId, {mailBudget})` y
   se clasifica con `OUTCOME_OF` en `paymentsRecovered|Inbox|Skipped`.
2. Suscripciones locales con `status ∈ CHARGEABLE_STATUSES`. Por cada una (250 ms entre
   una y otra), si tiene `memberId`: `searchAuthorizedPayments` → por cobro `processed`
   con `paymentId`, si no hay `Payment` local ni fila de bandeja **resuelta**
   (`status !== "open"`) → `getPayment` → `applyPayment(p, sub.preapprovalId)` →
   `debitsRecovered|Inbox|Skipped`. Las filas `open` SÍ se reaplican (con el
   preapproval que al webhook le faltaba).
3. Misma iteración: `getPreapproval` → espejo local → `subscriptionsSynced`;
   `subscriptionsDrifted` si el estado cambió y no a `authorized`; 5a:
   `amountDivergent` si `cents(feeAmountFor(categoría)) ≠ cents(remote.amount)`.
4. `searchPreapprovals()` sin filtro: sin fila local y no `cancelled`; ref no
   `solicitud:` o solicitud inexistente → `orphanPreapprovals`; solicitud viva
   (`started|pending_payment|approved_pending_minute|pending_board|completed`) → crea
   `MpSubscription` con `applicationId` y `memberId` de la solicitud (`orphanCreated`);
   solicitud `rejected|expired` y preapproval no cancelado → **`cancelPreapproval`**
   (`orphanCancelled`).
5b. Si hay valor vigente y ids de plan: `getPlan` de cada uno vs `activeAmount` /
   `sharedAmount` → `planDivergent`.
Al final `deferred = mailBudget.deferred`. Lo diferido NO se reintenta mañana (el pago
ya es local): se reenvía desde el recibo.

**Solicitudes** (`src/lib/applications/cron.ts`): recordatorio una vez a las
`pending_payment` con `createdAt` en (7 d, 3 d] y `remindedAt: null` (acuñar token →
enviar `paymentReminderEmail` → persistir token → sellar `remindedAt`); expiración de
`started|pending_payment` con ≥7 d (`updateMany` condicional), luego
`cancelPreapproval` + espejo `cancelled`, best-effort (cuenta en `errors`). Si se cae
una consulta entera lanza `ApplicationsCronFailure` con el parcial. Resultado:
`{ reminded, paused, expired, errors }`. **Con `application_payment_reminder` pausado**
(nace pausado) el mailer tira `EMAIL_PAUSED` antes del transporte y el cron cuenta
`paused++` y sigue: no suma a `errors` (no pasa a 207), no persiste el token y no sella
`remindedAt`, así que la solicitud queda en la consulta de mañana y, si se reanuda
mientras sigue en la ventana de 3 a 7 días, recibe el recordatorio.

**Devengo / recordatorio / resumen**: interiores en mapas de tesorería/admin. Del lado
del correo: el recordatorio usa `makeMailBudget()`, cuenta `allowlistBlocked` aparte (y
devuelve el cupo) y dedupe por `Notification` `fee_reminder` del `period` con status ≠
`failed`; el resumen (`admin/digest.ts`) NO usa budget, manda a `digest_recipients`
(`Configuration`) con `sendToMember({memberId:null, type:"board_digest"})` y cuenta
`allowlistBlocked` aparte. La ruta del resumen corre ANTES
`reportRetention.purge()` todos los días (best-effort, su fallo no pinta rojo).
**Pausa (28/11/2026)**: ambos cuentan además `paused` en su resumen (`reminder`: `paused++`
y `budget.refund()`; `digest`: `paused++`, uno por destinatario, sin sumar a `failed`) y la
corrida cierra en verde: el criterio de `ok` de las rutas no mira `paused`. La dedupe del
recordatorio mensual NO se tocó y no ve la pausa (no hay fila `Notification`), así que
después de reanudar `?force=1` manda el aviso del mes. `reports/notify.ts` (la alerta de
reporte) salta la pausa con `continue`, sin log y sin contador. En `src/lib/treasury`
cambió sólo `reminder.ts`.

## Correo (`src/lib/email`)

- **Transporte** (`transport.ts`): Brevo por `nodemailer.createTransport({host, port
  (587 por defecto), secure:false, auth})` si están `BREVO_SMTP_HOST/USER/KEY` y
  `MAIL_FROM`; si falta alguna → transporte de **consola** (no sale nada). Adjuntos como
  `Buffer`.
- **Allowlist**: `getTransport()` envuelve con `makeAllowlistTransport` si
  `EMAIL_ALLOWLIST` (CSV, minúsculas) no está vacía. Bloqueo = throw con `code =
  ALLOWLIST_BLOCK_CODE ("EMAIL_ALLOWLIST")` y log sin dirección. Vive en el transporte:
  cubre todo call-site.
- **Catálogo** (`kinds.ts`, puro, sin Prisma ni Next): `PAUSABLE_EMAILS` (cuatro, con
  etiqueta, plantilla, cuándo, a quién, `pausedByDefault`, `cronJob`, `cronTime`; los dos
  recordatorios nacen pausados), `ALWAYS_ON_EMAIL_GROUPS` (22 en tres grupos con su
  motivo, sólo para la grilla), `emailPauseKey` (`correo_pausado:<kind>`),
  `isPausableEmailKind`, `resolvePause(kind, value)` (la ÚNICA función que decide: boolean
  o, si no, el valor de fábrica). Un test recorre las funciones exportadas de
  `templates.ts` y falla si alguna no figura: una plantilla nueva obliga a ubicarla.
  Los horarios los fija el crontab (`deploy/cron/sigev.crontab`), no el código: el test
  ata `cronTime` a la línea del repo.
- **Mailer** (`index.ts` `makeMailer({transport, db, pauses})`): **primero la guarda de
  pausa** y recién después `send` → transporte → `Notification` `sent` con
  `brevoMessageId`. La guarda: si el mensaje trae `pauseKind` (sólo lo ponen las cuatro
  plantillas pausables: `feeReminderEmail`, `paymentReminderEmail`, `boardDigestEmail`,
  `reportBoardAlertEmail`) y `deps.pauses.isPaused(kind)` dice que sí, lanza
  `emailPausedError(kind)` (`code = EMAIL_PAUSED_CODE = "EMAIL_PAUSED"`) **sin tocar el
  transporte y sin escribir NINGUNA fila** (ni `sent` ni `failed`). `pauses` es obligatorio
  en `MailerDeps`; el singleton usa `emailPauses` de `pauses.ts`. Si la lectura falla, el
  error sube y el correo pausable no sale; un mensaje sin `pauseKind` no lee la
  configuración. `pauseKind` no se pasa al transporte. Los llamadores lo reconocen con
  `isEmailPaused(e)` (en `kinds.ts`, no en `@/lib/email`: 18 pruebas mockean ese módulo
  entero). La clave sale de la **plantilla** y no del `NotificationType`: `fee_reminder`
  es el tipo de tres correos (recordatorio mensual, recordatorio de solicitudes y link de
  pago de un admin). Si el transporte tira: si NO es bloqueo
  de allowlist, escribe `Notification` `failed` con `error = failureCode(e)` (el `code`
  o el `name`, nunca la dirección) y relanza siempre. **Bloqueo de allowlist no deja
  fila** y no cuenta como fallo. Fachadas: `sendToMember` (memberId puede ser null),
  `sendToApplication`, `sendToReport`. Singleton `mailer`.
- **Presupuesto** (`batch-cap.ts`): `mailBatchCap()` lee `MAIL_BATCH_CAP` (entero > 0, si
  no 50); `makeMailBudget()` por corrida (`take/refund/deferred`); `UNLIMITED_MAIL_BUDGET`
  para el camino de un solo correo. Lo usan: reconcile (vía `applyPayment`), reminder,
  vinculación. NO: webhook, digest, bienvenida de solicitud.
- **Plantillas** (`templates.ts`, todas devuelven `{subject, text, html}`, HTML escapado
  con `esc`) y quién las dispara:

| Plantilla | Disparador |
|---|---|
| `verificationEmail` | `(public)/asociate/actions.ts` |
| `invitationEmail` | sólo dentro de `portalInvite` (templates.ts l. 119) |
| `portalInvite` | `members/invitation-email.ts`, `admin/solicitudes/actions.ts`, `admin/socios/carga/[numero]/actions.ts`, `admin/reempadronamiento/presentaciones/[id]/actions.ts` |
| `passwordResetEmail` | `(public)/ingresar/recuperar/actions.ts` |
| `loginEmailMovedNotice` / `loginEmailVerification` | `members/account-email-notice.ts` (`access.ts` sólo los nombra en comentarios) |
| `applicationAcceptedEmail` (es un ACUSE) | `mp/webhook-processor.ts` (`applyEntry`) |
| `applicationReceivedEmail`, `applicationResumeEmail` | `(public)/asociate/actions.ts` |
| `applicationRejectedEmail` | `admin/solicitudes/actions.ts` |
| `paymentReminderEmail` (pausable) | `applications/cron.ts` |
| `feeReminderEmail` (pausable) | `treasury/reminder.ts` |
| `boardDigestEmail` (pausable) | `admin/digest.ts` |
| `receiptEmail` | `treasury/receipt-email.ts` |
| `paymentLinkEmail` | `admin/socios/[id]/link/actions.ts` |
| `paymentRejectedEmail` | `mp/webhook-processor.ts` |
| `memberRequestDecided` | `members/member-requests/notify.ts` |
| `reregistrationCallEmail`, `reregistrationSecondEmail` | `reregistration/service.ts` |
| `presentationReceivedEmail` | `(public)/reempadronate/actions.ts`, `admin/reempadronamiento/presencial/actions.ts` |
| `presentationObservedEmail` | `(public)/reempadronate/actions.ts`, `admin/reempadronamiento/presentaciones/[id]/actions.ts` |
| `presentationRejectedEmail` | `admin/reempadronamiento/presentaciones/[id]/actions.ts` |
| `withdrawalDeclaredEmail` | `reregistration/withdrawals.ts` |
| `adminInvitationEmail` | `users/invitation.ts` |
| `reportReceivedEmail`, `reportFiledEmail`, `reportBoardAlertEmail` (esta última, pausable) | `reports/notify.ts` |

`templates.ts` importa `PAYMENT_LINK_TTL_HOURS` de `mp/references.ts` y
`PAYMENT_TYPE_LABELS` de `treasury/labels.ts` (módulos puros).

## Tablas de Prisma que toca

- `webhook_events` (`WebhookEvent`): unique `[origin, externalEventId]`, `result` ≤64,
  `error` ≤500. Sólo la ruta escribe.
- `mp_subscriptions` (`MpSubscription`): `preapprovalId` unique, `memberId` índice NO
  unique (un socio puede tener dos), `status` string libre ≤32, `amount` Decimal(10,2),
  `planId` nullable, `linkedManually`. Escriben: wizard, member-debit, vinculación,
  webhook `subscription_preapproval`, reconcile (paso 3 y 4), lote, cancelaciones, cron
  de solicitudes, recategorizaciones.
- `mp_unmatched_payments` (`MpUnmatchedPayment`): `mpPaymentId` unique, `reason` string
  ≤32 (valores en código), `status` `open|matched|dismissed|other_income|partial`.
  Escriben acá: `unmatched.record`, `closeInboxRow`; el resto es de tesorería.
- `cron_runs` (`CronRun`): `job` ≤32, `ok` default false, `summary` Json, `error` ≤500.
- `notifications` (`Notification`): `status` `sent|failed|…`, `error` ≤200,
  `payloadSummary` ≤300, `period` Char(7). Sólo el mailer las escribe en esta área. Un
  correo pausado NO deja fila.
- Lecturas/escrituras puntuales: `payments` (`mpPaymentId` unique, lectura de
  idempotencia), `applications` (`preapprovalId`, `mpPaymentIdEntry`, `entryAmount`,
  `status`, `remindedAt`), `members` (`autoDebit`, email, status), `audit_log`
  (lectura de `payment_foreign`), `configuration` (ids de plan, `digest_recipients`, las cuatro `correo_pausado:*`).

## Frontera con tesorería (contrato exacto)

Lo que esta área llama de `src/lib/treasury`:
- `treasuryService.registerPayment(input: RegisterPaymentInput)` (`service.ts` l. 42-71,
  659): input `{memberId|null, applicationId?, type, n, amount, paidAt, mpPaymentId?,
  preapprovalId?, actorId|null, note?}`; resultado `{kind:"registered", paymentId,
  receiptId, number, periods, amount, pdfWritten}` | `{kind:"already_processed",
  paymentId}` | `{kind:"no_pending_withdrawn"}`. Toma mutex por `member:{id}` o
  `application:{id}`. Idempotente por `mpPaymentId` (consulta + P2002). Cierra la fila
  `open` de la bandeja **dentro** de su transacción. Rechazo de negocio = `TreasuryError`
  (`name === "TreasuryError"`, reconocido por forma). Llamadores acá: procesador (debit,
  link, entry) y vinculación (debit). Las guardas de exención/categoría/baja viven
  adentro, no acá.
- `treasuryService.refundPayment({mpPaymentId, reason})` → `refunded{paymentId, number,
  periodsReverted, parts}` | `not_found` | `already_reverted{status}`; con dos
  reversiones simultáneas la segunda puede LANZAR `TreasuryError` (el procesador lo
  convierte en `refund_ignored`).
- `sendReceiptEmail(receiptId)` (`receipt-email.ts`) → `{sent:true}` |
  `{sent:false, reason:"no_email"|"voided"|"error", code?}`; nunca tira por contrato.
- `feeValueReader.current(at?)` → `FeeValueAmounts | null`; `feeAmountFor(category,
  value)` → número o `null` (categoría sin cuota).
- `TreasuryService["registerSplitPayment"]` NO se llama desde acá (es de la bandeja).
- Al revés: tesorería importa `mp/references.ts` (`upcoming.ts`) y
  `mp/subscription-status.ts` (`exemptions.ts`).

## Pruebas

- Unitarias (gateway mockeado, Prisma inyectado o `vi.mock("@/lib/prisma", ()=>({prisma:{}}))`
  porque `@/lib/prisma` tira sin `DATABASE_URL`): `tests/mp-gateway.test.ts` (mockea el
  SDK `mercadopago` y `fetch`), `mp-retry`, `mp-signature`, `mp-error-log`, `mp-resolve`
  (tabla pura), `mp-webhook-processor` (67 casos; `deps()` arma fakes en memoria),
  `mp-webhook-route` (mockea prisma.webhookEvent y el procesador), `mp-reconcile` (40;
  sleep inyectado), `mp-reconcile-route`, `mp-own-collection`, `mp-unmatched`,
  `mp-link-subscription`, `mp-link-suggest`, `mp-fee-value-batch`, `mp-payment-link`,
  `mp-references`, `mp-reason`, `mp-rejection-reasons`, `mp-subscription-status`,
  `mp-cancel-effect`; crons: `cron-auth`, `accrual-route`, `reminder-route`,
  `digest-route`, `applications-cron`, `applications-cron-route`, `admin-digest`,
  `treasury-reminder`; correo: `email.test.ts` (plantillas, la guarda de pausa del mailer y
  que ninguna de las otras plantillas traiga `pauseKind`), `allowlist-transport`,
  `mail-batch-cap`, `email-kinds`, `email-pauses`; débito: `member-debit`, `debit-adhesion`, `mi-debito-actions`,
  `members-withdraw-with-debits`, `subscription-cancel-action`,
  `subscriptions-actions-auth`, `fee-value-batch-action-auth`,
  `payment-link-actions-auth`, `member-pay-action`.
- Contra MariaDB real (`tests/integration/*`, `npm run test:integration`,
  `vitest.integration.config.mts` sin paralelismo entre archivos, `describe.skipIf(!DATABASE_URL_TEST)`):
  `mp-apply-concurrency` (20 aplicaciones del mismo cobro contra `makeTreasuryService`
  real: 1 pago, 1 recibo, P2002 real ejercitado; **no** pasa por el procesador del
  webhook), `receipt-sequence`, `unique-violation`, `unmatched-split`.
- Lo que NO se puede probar sin la API real (medido en `docs/11` Parte J): que MP
  entregue avisos de suscripción (depende del panel, dos solapas); que
  `/v1/payments/search` indexe (en sandbox devuelve 0; en producción sí); el universo de
  esa búsqueda (facturas sin `collector_id`, J.7); la forma real de la IPN vieja (J.8);
  el reembolso por API (403 en sandbox); `Retry-After` en los 429 (sin medir: lo
  revelaría la línea `retryAfterMs=` de `mpErrorLog` en PM2); firmas reales de MP.

## Cruces con otras áreas y zonas de choque

- **Tesorería (mapa 5)**: `registerPayment`/`refundPayment` y el cierre de filas de
  bandeja. Cambiar un `kind` de `RegisterResult` rompe el switch de `applyToMember` /
  `applyEntry` y `OUTCOME_OF`. La bandeja (pantalla) lee los `reason` de acá
  (`admin/unmatched-labels.ts`).
- **Solicitudes / ASOCIATE**: `applyEntry` escribe el estado de la solicitud; el cron de
  solicitudes la expira; `record.ts` pone `memberId` en la suscripción al asentar el
  acta (que es lo que cambia la regla de `resolve` de 4 a 3).
- **Socios**: baja (`withdraw-with-debits.ts`), recategorización (`updatePreapprovalAmount`),
  `autoDebit`.
- **`/admin/salud`**: lee `cron_runs`, `notifications failed`, asientos
  `webhook_rejected_signature`, `link_amount_mismatch`, `LAST_OK` de `BACKUP_DIR`, y
  las tres semánticas de suscripción.
- **`fee-value-batch.ts` importa `cents` de `webhook-processor.ts`**: arrastra todos los
  singletons del procesador (prisma, mailer, tesorería) a quien importe el lote.
- Cualquier `WebhookResult` nuevo: agregar en la unión, en `WEBHOOK_RESULTS` y en
  `OUTCOME_OF` de `reconcile.ts` (el compilador obliga).
- Un motivo de bandeja nuevo: `UNMATCHED_REASONS` + `WebhookResult` + etiquetas del mapa 5.
- Una plantilla nueva: tipo en `NotificationType` (enum de Prisma ⇒ migración).

## Trampas

- El SDK lanza el CUERPO de la respuesta, no `Error`: usar `describeMpError`/`mpErrorLog`.
- Nunca reintentar escrituras de MP (`retrying` sólo en lecturas) ni llamar a MP dentro
  de una `$transaction` (5 s de Prisma).
- `/authorized_payments/search` no acepta `limit`; no "emparejarlo" con los otros.
- No agregar `notification_url` al preapproval "para arreglar" avisos: se ignora.
- No "restaurar" el preapproval con plan: exige `card_token_id`.
- `reason` ≤60 caracteres Y bytes, o MP rechaza la request entera.
- Comparar montos siempre con `cents()`.
- El `data.id` va a minúsculas antes del HMAC; el regex no puede ser "sólo dígitos".
- Un cobro rechazado no tiene segunda capa de idempotencia: la dedupe del aviso depende
  del mutex `mp:{id}` (un solo proceso; ver `docs/03` antes de tocar `instances`).
- El mutex del procesador y el de tesorería son de proceso: con dos instancias de PM2
  la barrera que queda es el unique de la base.
- El bloqueo de `EMAIL_ALLOWLIST` lanza y no deja `Notification`: con la lista puesta casi
  todo correo "falla" así. No contarlo como error en contadores nuevos. (Los contadores de
  producción muestran que ahí no bloquea nada desde al menos el 30/09/2026: deducido de
  las corridas, el `.env` no se leyó.) **La pausa sigue el mismo patrón** (tira
  `EMAIL_PAUSED`, sin fila): un contador nuevo que mire los errores de un envío pausable
  tiene que reconocerla con `isEmailPaused(e)` y contarla aparte.
- Un cron que decide no actuar no escribe `CronRun`; agregar uno nuevo exige
  `CRON_JOBS`, `CRON_JOB_LIST` y el período esperado en `admin/health.ts`.
- 524 de Cloudflare a los ~100 s no significa que la corrida no siguió: mirar `cron_runs`.
- Ids de plan productivos con token de sandbox → "resource not found" (planes de otra
  cuenta). Verificar el dueño del token con `/users/me` antes de tocar nada.

## Diferencias entre docs y código

- `docs/06` §2: el ejemplo de `reason` es "Cuota societaria Vecinal Ciudadela — SOCIO
  ACTIVO" y dice que se arma con el `reason` del plan. El código pasa
  `subscriptionReason("")` en los dos creadores (`asociate/actions.ts` ~l. 783,
  `member-debit.ts` l. 157): sale "Cuota {SITE.shortName}" sin sufijo, con separador
  ASCII.
- `docs/06` §2: `init_point` con forma `…?preapproval_id={id}`; `checkout.ts` agrega
  `&activation=true` (leído del `init_point` real).
- `docs/06` tabla de métodos: `cancelPreapproval` "rechazo y expiración de solicitudes";
  en el código también lo usan la baja, `/admin/tesoreria/suscripciones/.../cancelar`,
  `/mi/debito/cancelar` y el paso 4 de la conciliación. `createPreapproval` "alta web":
  también `/mi/debito`. `getPreapproval`: también `syncStatus` y la vinculación.
- `docs/06` §4 dice que un `rejected` "no crea nada": desde la 4C manda
  `paymentRejectedEmail`, escribe `Notification` y el asiento `payment_rejected`.
- `docs/06` §6 paso 1 "lo demás sin registro local se procesa": el código saltea
  además todo pago con fila en la bandeja en CUALQUIER estado (`inInbox`, l. 202).
- CLAUDE.md (fase 4C) habla de "Dos semánticas de suscripción viva";
  `subscription-status.ts` declara TRES (`isCharging` además).
- CLAUDE.md (Módulo 5) dice "las cuatro guardas (categoría → suscripción cobrable →
  pago del mes → email)"; `adhesionVerdict` tiene cinco, con la exención primera.
- Comentarios internos desactualizados en `fee-value-batch.ts`: l. 36-39 "Nada cancela
  la suscripción al declarar una baja" (falso desde la 4C: `withdraw-with-debits.ts`);
  l. 72-74 "Ningún webhook sincroniza estados de preapproval" (falso:
  `onPreapproval`, `webhook-processor.ts` l. 684-697, sincroniza el estado).
- `deploy/backup/sigev-backup.sh` escribe en `/var/sigev/backups` (su valor por defecto; en
  el servidor nadie define otro); `/admin/salud` lee `LAST_OK` de `BACKUP_DIR`. Si el `.env`
  define otra ruta, el panel no ve el sello. `deploy/scripts/deploy.sh` exige que
  `BACKUP_DIR` exista y que `sigev` la pueda leer.

## Deuda y pendientes

- `asociate/actions.ts` escribe `solicitud:${app.id}` literal en vez de
  `applicationReference()` (dos lugares).
- `withdraw-with-debits.ts` l. 111 y `cancelar/actions.ts` l. 137 loguean
  `e.message` de Prisma crudo (no `codeOf`).
- `noticeRejection` no distingue el bloqueo por allowlist: queda `outcome: "error"`. Tampoco
  `applications/cron.ts` lo distingue de un error (lo suma a `errors`: 207); sí distingue la
  pausa.
- En `emailReceipt` un bloqueo por allowlist vuelve como `reason:"error"` y no devuelve
  el cupo; con >50 recuperaciones en una corrida con la lista puesta se difieren
  recibos de más.
- El paso 1 crea el asiento `payment_foreign` con findFirst+insert sin lock (dos
  corridas solapadas dejan dos filas; documentado como inofensivo).
- `scripts/dev/seed-unmatched.ts` l. 4 tiene una dirección de email en el comentario de
  uso (dato personal en el repo).
- Reembolsos parciales: sólo `refunded`/`charged_back` revierten; un pago `approved`
  con devolución parcial no se detecta (no hay lectura de `transaction_amount_refunded`).

### Posibles bugs de plata (aparte)

1. **Reembolso perdido no lo repara nadie** — `gateway.ts` l. 430 (`status:"approved"`
   en `searchPayments`) + `reconcile.ts` l. 319 (sólo `processed`): si el webhook
   `refunded`/`charged_back` no llega, ningún paso de la conciliación lo ve; el recibo
   queda vigente y las cuotas pagas. Seguridad: alta en que el hueco existe; su
   frecuencia depende de cuánto se pierdan avisos.
2. **Ingreso del wizard perdido > 72 h** — `reconcile.ts` l. 315: el paso 2 sólo busca
   cobros de suscripciones con `memberId`; la de una solicitud sin acta no se recorre.
   Si el webhook del primer cobro se pierde y el paso 1 no lo ve en 72 h, nadie lo
   aplica, y el cron de solicitudes expira la solicitud y cancela el débito a los 7 días
   aunque el vecino pagó. Seguridad: media-alta en la lectura; el caso exige dos fallas.
3. **El webhook re-aplica cobros que el operador ya resolvió fuera del núcleo** —
   `webhook-processor.ts` l. 655-668: `applyPayment` no mira el estado de la fila de la
   bandeja ni `other_incomes`. Si una fila se marcó `dismissed` u `other_income` y MP
   vuelve a notificar ese pago aprobado cuando su resolución ya cambió (p. ej. la
   suscripción se vinculó después), se asienta un `Payment` además del ingreso no
   societario. La conciliación sí lo frena (`inInbox` / `resolvedInInbox`). Seguridad:
   baja-media (requiere un reenvío de MP sobre un pago aprobado ya resuelto).
4. **Presupuesto de reintentos del webhook** — `retry.ts` l. 39-45 calcula 18 s por
   llamada, pero `onAuthorizedPayment` hace dos lecturas con retry en serie
   (`getAuthorizedPayment` + `getPayment`, l. 700-704): peor caso ~36 s > ~22 s de MP.
   Efecto: MP da el aviso por caído y reintenta; es idempotente, no duplica plata.
   Seguridad: alta en la cuenta, impacto bajo.
