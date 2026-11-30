# Mapa 5 — Tesorería: cuotas, cobros, recibos y exenciones

Relevado sobre `main` en `09f8560`. Orienta; **el código manda**. Todo lo que dice
este mapa se leyó en el código citado. Donde un doc dice otra cosa, está en
"Diferencias entre docs y código".

## Qué cubre

- `src/lib/treasury/*` (31 archivos, ~4.600 líneas): reglas puras, núcleo de
  escritura (`service.ts`), imputación, valores de cuota, recibos (número, PDF,
  disco, email, respuesta HTTP), reparto de la bandeja, exenciones, ingresos no
  societarios, deudores, devengo y recordatorio (los dos crons viven acá; su ruta,
  `CronRun` y crontab son del mapa 6).
- `src/app/admin/tesoreria/**` (8 pestañas por URL) y la parte de valor de cuota
  de `src/app/admin/configuracion`.
- `src/app/api/admin/recibos/[id]/route.ts`, `src/app/api/mi/recibos/[id]/route.ts`.
- Tests: `tests/treasury-*.test.ts`, `tests/*exemption*`, `tests/receipt-*`,
  `tests/cash-*`, `tests/arrears-*`, `tests/other-income-*`, `tests/fee-value-*`,
  `tests/unmatched-actions-auth.test.ts`, `tests/helpers/split-fake-db.ts` y los
  cuatro de `tests/integration/`.

Fuera (mapa 6): `src/lib/mp/*` (gateway, webhook-processor, resolve, reconcile,
link-subscription, payment-link, fee-value-batch), `src/app/api/cron/*`,
`src/app/api/mp/*`. La pestaña `tesoreria/suscripciones/**` vive acá pero es
toda MP: sólo se describe su frontera.

## El modelo de la plata

Tablas (`prisma/schema.prisma:743-1005`, `1181-1200`). Migraciones:
`20260822125844_add_module_4_treasury`, `20260823132536_add_other_income`,
`20260827120038_fee_exemptions`, `20260910202715_payment_split`.

- **`fees`** (`Fee`): `memberId`, `period` Char(7) "YYYY-MM", `status`
  (`pending|paid|exempt|voided`), `origin` (`accrual|import|exemption`),
  `paymentId?` (SetNull). **Sin monto**. `@@unique([memberId, period])` →
  índice `fees_member_id_period_key` (lo lee `unique-violation.ts`). Índices
  `[status]`, `[memberId,status]`, `[period,status]`.
  `voided` existe en el enum y **nada lo escribe** (la anulación vuelve la cuota a
  `pending` o la borra).
- **`payments`** (`Payment`): `memberId?` (SetNull), `applicationId?` (cuota de
  ingreso pre-acta), `type` (`debit|link|cash|voluntary|entry|extraordinary`),
  `amount` Decimal(10,2), `paidAt` (fecha REAL del cobro), `mpPaymentId?`
  **@unique** (`payments_mp_payment_id_key`), `preapprovalId?`,
  `splitOfPaymentId?` (FK a sí misma, Restrict), `registeredById?`, `note`
  ≤200, `status` (`applied|refunded|voided`). Índices `[memberId,paidAt]`,
  `[paidAt]`, `[preapprovalId]`, `[splitOfPaymentId]`.
- **`receipts`** (`Receipt`): `number` Char(10) @unique "AAAA-NNNNN", `year`,
  `seq` (`@@unique([year,seq])`), `paymentId` **@unique** (Restrict: un pago,
  un recibo), `concept` VarChar(200) **congelado**, `pdfPath`, `issuedAt`
  (= `paidAt` del pago, no el reloj), `emailedAt`, `voidedAt`, `voidReason`,
  `voidedById`. Nunca se borra.
- **`receipt_sequences`** (`ReceiptSequence`): `year` PK, `last`.
- **`fee_values`** (`FeeValue`): `activeAmount`, `sharedAmount` (adherente y
  colaborador), `validFrom` (mediodía UTC del día civil), `minuteId?`,
  `createdById`. Índice `[validFrom]`. Nunca se edita.
- **`fee_exemptions`** (`FeeExemption`): `memberId` (Restrict), `fromPeriod`,
  `toPeriod` (inclusive), `months` 1..24, `minuteId` (obligatoria, Restrict),
  `note` ≤300, `revokedAt?`, `revokeMinuteId?`. Sólo `@@index([memberId])`:
  "una vigente por socio" es garantía de aplicación, no de base.
- **`mp_unmatched_payments`** (`MpUnmatchedPayment`, la bandeja): `mpPaymentId`
  @unique, `amount`, `paidAt`, `payerEmail` (dato personal), `externalReference`,
  `description` (el descarte la pisa con el motivo), `preapprovalId`, `reason`
  string ≤32 (valores en `src/lib/mp/unmatched.ts`), `status`
  (`open|partial|matched|dismissed|other_income`), `paymentId?` (FK SetNull, apunta
  al PORTADOR), `resolvedById`, `resolvedAt`.
- **`other_incomes`** (`OtherIncome`): `amount`, `receivedAt`, `concept`,
  `method` (`cash|mp`), `mpPaymentId?` **@unique** (no se libera al anular),
  `note`, `voidedAt/voidReason/voidedById`. **Sin FK** a pagos/cuotas/recibos.

```
Member 1─N Fee ──N─1 Payment ─1─1 Receipt            ReceiptSequence(year) ← nextReceiptSeq
   │                  │  ▲ splitOfPaymentId (partes → portador)
   │                  │  └── Payment (parte, mpPaymentId = null)
   │                  └─ mpPaymentId (sólo el portador) ═══ MpUnmatchedPayment.mpPaymentId
   │                                                        └─ paymentId → portador
   ├─1─N FeeExemption ─→ Minute (acta, y acta de anulación)
   │        └ materializa Fee{status: exempt, origin: exemption}
   └─ Movement{type: readmission}  (lo LEE la imputación: piso de cobertura)
Application 1─N Payment{type: entry, memberId null hasta el acta}
FeeValue (historial)  ← la ÚNICA fuente de montos (se lee al cobrar, no al devengar)
OtherIncome  ═ mpPaymentId ═ MpUnmatchedPayment (unión por string, sin FK)
```

Portador y partes (fase 4D): el portador es el `Payment` con `mpPaymentId`; una
parte tiene `splitOfPaymentId = portador.id` y `mpPaymentId/preapprovalId` en
null. "Nunca las dos" lo garantiza el tipo `PaymentIdentity` de
`writePaymentAndFees` (`service.ts:298-300`), no la base. El portador puede estar
anulado o reembolsado y seguir siendo portador: las partes nuevas cuelgan de él.

## El único escritor (`src/lib/treasury/service.ts`)

`makeTreasuryService({ db, feeValues, now?, renderPdf?, writePdf? })`; singleton
`treasuryService` en la línea 844. Métodos públicos: `registerPayment`,
`registerSplitPayment`, `registerCashPayment`, `voidReceipt`, `refundPayment`,
`receiptPdfData`, `regenerateReceiptPdf`. Errores de negocio: `TreasuryError`
(texto es-AR, la action lo muestra tal cual; el webhook lo detecta por `name`).

Mutex en memoria `memberMutex` (`createKeyedMutex`, `service.ts:118`), no
reentrante. Claves: `member:{id}`, `application:{id}` (ingreso sin socio),
`member:0` (reversión de un pago sin socio), `unmatched:{rowId}`.

### Las tres piezas (`service.ts:195-360`)

1. `validateInput` (pura): redondea a centavos, `0 < amount ≤ 99.999.999,99`,
   `0 ≤ n ≤ 60` (`MAX_FEES_PER_PAYMENT`), `n === 0` obligatorio fuera de
   `FEE_TYPES = [debit, link, cash]`, `memberId` null sólo para `entry`.
2. `preparePart(input, { strictWithdrawn })` — **fuera de la transacción**: lee el
   socio; si `n > 0`, `readFeeContext` + `allocateFor` → `periods` (toPay) y
   `toCreate`. Cesante: `strictWithdrawn:false` recorta `n` a sus pendientes en
   silencio y devuelve `no_pending_withdrawn` si queda 0 (webhook);
   `true` (reparto) tira `withdrawnCount`. Congela `concept =
   fitConcept(paymentConcept(type, periods))` (≤200, "..." ASCII) y
   `year = periodYear(currentPeriod(paidAt))` (año civil AR del cobro).
3. `writePaymentAndFees(tx, part, identity)`: **`payment.create` es el PRIMER
   INSERT** (si choca la unique de `mpPaymentId`, muere antes de pedir número);
   `fee.createMany` de `toCreate` como `paid/accrual` con `paymentId`;
   `fee.updateMany` de los existentes con `status: "pending"` en el `where` y
   **chequeo de `count`** (si no coincide: `TreasuryError` "Las cuotas del socio
   cambiaron…").
4. `issueReceipt(tx, paymentId, part)`: `nextReceiptSeq(tx, year)` + `receipt.create`
   con `pdfPath = receiptRelativePath(number)` e `issuedAt = paidAt`. **Siempre lo
   último** de la transacción.

### `registerPayment` → `registerPaymentCore` (`service.ts:366-427`, 659-662)

1. Mutex `member:{id}` (o `application:{id}`).
2. `validateInput`. Si hay `mpPaymentId`: `findUnique` → `already_processed`
   (barrera barata).
3. `preparePart(strictWithdrawn:false)`.
4. `$transaction`: `writePaymentAndFees` → si hay `mpPaymentId`,
   `mpUnmatchedPayment.updateMany({ mpPaymentId, status:"open" } → matched,
   paymentId, resolvedAt)` (cierre de la bandeja DENTRO) → `issueReceipt`.
5. `catch`: P2002 con `mpPaymentId` → relee el ganador → `already_processed`.
   `isFeePeriodUniqueViolation` (carrera con el devengo) → **reintenta una vez**
   recalculando todo (`retried=true`). Otro error se propaga.
6. Post-commit: `writePdfBestEffort` (nunca tira; `pdfWritten` en el resultado).

Resultados: `registered {paymentId, receiptId, number, periods, amount,
pdfWritten}` | `already_processed {paymentId}` | `no_pending_withdrawn`.

### `registerCashPayment` (`service.ts:694-782`)

Mutex `member:{id}` y llama `registerPaymentCore` **sin** mutex. Guardas: socio
existe; cesante sólo `fees` (`withdrawnConcept`); `cashConceptsFor(category)`.
`fees`: `count` 1..60, valor vigente (`NO_FEE_VALUE_MESSAGE` si no hay),
`feeAmountFor` ≠ null, cesante con `count ≤ pendientes`; `amount = unit × count`.
Aportes: monto libre redondeado. Tipo: `fees→cash`, `voluntary`, `extraordinary`
(`CONCEPT_TYPE`). `paidAt = now()`. **No mira exenciones**: la guarda está en la
action (`efectivo/actions.ts:73`).

### `registerSplitPayment` → `registerSplitCore` (`service.ts:437-547`, 670-692)

1. Fuera de todo mutex: 1..5 partes (`MAX_SPLIT_PARTS`), sin socio repetido,
   importe >0 y ≤ techo, `fees` ⇒ `n` 1..60, aportes ⇒ `n = 0`.
2. Mutex `unmatched:{rowId}` y adentro `member:{id}` de cada socio en orden
   **ascendente** (anidados; evita el abrazo entre dos repartos cruzados).
3. Fuera de la transacción: fila existe y `open|partial`; `loadGroup` (foto);
   `refunded` ⇒ corta; Σ partes (centavos) === `unassigned`; `splitPartGuards`
   (mismas guardas que la action); `preparePart(strictWithdrawn:true)` por parte
   con `type = INBOX_CONCEPT_TYPE[concept]` (`fees→link`) y `paidAt = row.paidAt`.
4. `$transaction`: `SELECT id FROM mp_unmatched_payments WHERE id=? FOR UPDATE`
   (primer statement) → relee la fila y el grupo → `refunded` otra vez → suma
   contra `unassigned` (`M.changed`) → por parte `writePaymentAndFees` (la primera
   es portador si no existía; si existía, todas son partes) → estado derivado
   `assignedAfter >= cents(amount) ? matched : partial` → `updateMany` de la fila
   con `status in [open, partial]` y `resolvedById` (count debe ser 1) →
   **los números al final**, uno por parte, en orden.
5. `catch`: `uniqueViolationTarget(e) === MP_PAYMENT_INDEX` → `already_processed`;
   P2002 de `(member, period)` → reintenta una vez. Post-commit: PDF por parte.

### Reversión: `voidReceipt` / `refundPayment` → `revertCore` (`service.ts:555-654`, 785-827)

- Lee el `memberId` afuera, toma `member:{id}` (UN solo mutex), relee el recibo
  adentro y corta si `voidedAt`. `revertFees(periods, currentPeriod)` (`rules.ts:210`):
  períodos **> corriente** se borran, el resto vuelve a `pending`.
- Si el pago es plata de MP, resuelve el `mpPaymentId` del portador afuera y dentro
  de la transacción el **primer statement** es `SELECT … WHERE mp_payment_id=? FOR UPDATE`
  (mismo lock que el reparto; sin ciclo).
- `fee.updateMany` acotado por `paymentId` (no pisa una cuota reimputada a otro
  pago); `fee.deleteMany` de los ids futuros también con `paymentId`.
- `payment.status = voided|refunded`; recibo con `voidedAt/voidReason/voidedById`
  (null en reembolso).
- Bandeja por GRUPO: si no queda ningún `applied` en `{portador ∪ partes}` →
  `updateMany({paymentId: holderId})` a `open` limpiando `paymentId/resolved*`;
  si queda alguno → `matched → partial`.
- Post-commit: regenera el PDF con "ANULADO". Devuelve `periodsReverted` (lo que
  realmente se tocó).
- `refundPayment({mpPaymentId, reason})`: busca el portador, revierte en serie cada
  pago `applied` del grupo (cada uno con su mutex y su transacción); idempotente:
  `already_reverted` si ya no queda nada, `not_found` si no hay portador.

### Invariantes de REG-33 (dónde se sostiene cada una)

1. Serie única sin huecos: `nextReceiptSeq` dentro de la misma transacción
   (`receipt-number.ts:41-45`, `INSERT … ON DUPLICATE KEY UPDATE`); un rollback no
   consume número.
2. El perdedor de la unique de `mpPaymentId` muere antes de pedir número (el pago
   es el primer INSERT).
3. El número se pide tarde: el lock X de la fila del año dura hasta el commit.
4. Nada de I/O ni red dentro: PDF y email después del commit.
`nextReceiptSeq(prisma, …)` compila y consume número en autocommit: pasar siempre
el `tx`.

## Imputación

- `allocate({pending, existing, n, startAt})` (`rules.ts:184-203`): primero las
  `pending` más viejas; si faltan, crea desde `startAt` salteando todo período que
  ya tenga fila (cualquier estado: así las `exempt` y las `import` no se pisan).
- `coverageFloor({joinedAt, readmittedAt})` (`rules.ts:74-78`): el mayor de
  `IMPORT_COVERAGE_FLOOR` (= mes siguiente a `DEBT_SNAPSHOT_DATE` 21/08/2026 →
  `2026-09`), `firstAccrualPeriod(joinedAt)` (mes siguiente al alta, REG-14) y mes
  siguiente al reingreso. Lo comparten imputación, devengo (`periodsToAccrue`),
  recordatorio y `upcomingPeriods` (pantallas de link y `/mi/cuenta`).
- `readFeeContext(db, memberId)` + `allocateFor(ctx, member, n)`
  (`fee-allocation.ts`): las dos consultas (todas las cuotas + `Movement`
  `readmission` más nuevo por `date desc, id desc`) y `allocate` con el piso. Las
  usan `preparePart` y `previewSplit`: la vista previa no puede divergir del recibo.
- Valuación: las cuotas no tienen monto; deuda = pendientes × valor vigente de la
  categoría (`debtAmount`, `feeAmountFor`). El monto del cobro lo calcula el
  LLAMADOR (efectivo: `unit × count`; link: la preferencia; débito: lo que MP
  cobró); el núcleo asienta "lo cobrado de verdad" y no lo compara con `n`.
- Vigencia del valor (`fee-values.ts:49-56`): `validFrom ≤ civilDayOf(at)`, orden
  `validFrom desc, id desc`. `civilDayOf` (`periods.ts:63`) = mediodía UTC del día
  civil AR; `validFrom` se guarda con `parseCivilDate` (mediodía UTC). Así un valor
  "desde hoy" rige desde las 00:00 AR. `periods.ts` es el único traductor
  instante → fecha civil (`civilPartsOf`, `Intl` con TZ Buenos Aires).
- Devengo (`accrual.ts`): materializa hasta el mes **vencido**
  (`currentPeriod − 1`), `pending/accrual`, `createMany` por socio con
  `skipDuplicates`, NO lee `fee_values`. Categorías que devengan:
  `ACCRUING_CATEGORIES = [active, collaborator]`; suspendido sí, baja no.

## Idempotencia

- Tres capas por `mpPaymentId`: consulta previa en `registerPaymentCore`, unique
  de la base, y (fuera de esta área) `WebhookEvent` + la consulta del procesador.
- **Anular NO borra `mpPaymentId`** (`revertCore` sólo cambia `status`): un reenvío
  de MP devuelve `already_processed`.
- Reapertura: la fila vuelve a `open` cuando el grupo queda sin `applied`; se acota
  por `paymentId` (el portador), así cubre también filas resueltas por reparto.
  Una fila reabierta se vuelve a repartir colgando partes del portador anulado.
- Reembolsado (`isRefundedGroup`: algún pago del grupo `refunded`): no se reparte
  ni se registra como ingreso; sólo se descarta. Se pregunta en la action, antes del
  lock y con la fila bloqueada.
- Ingresos no societarios: unique propia de `other_incomes.mpPaymentId`; un
  P2002 devuelve `already_recorded`; anular uno reabre la fila (`other_income →
  open`), pero el mismo cobro ya no puede volver a registrarse como ingreso
  (`voided_previous` en `sin-conciliar/[id]/actions.ts:341-347`).

## Los caminos de cobro

| Camino | Entrada | Llama | Guardas compartidas |
|---|---|---|---|
| Efectivo | `efectivo/actions.ts` `registerCashPaymentAction` (requireAdmin) | `registerCashPayment` | `activeExemption` (bloquea TODO concepto), `cashConceptsFor`, cesante (`SPLIT_GUARD_MESSAGES.withdrawn*`) |
| Link (admin) | `src/app/admin/socios/[id]/link/actions.ts` crear y reenviar (requireAdmin) | `paymentLinks.create` (mapa 6) → luego webhook | `activeExemption` en las dos actions, `countPendingFees` para el cesante, `categoryPaysFee` en la pantalla |
| `/mi/cuenta` | `src/app/mi/cuenta/actions.ts` `startMemberPaymentAction` | `paymentLinks.create` | `activeExemption`, `memberPayLimiter` |
| Débito | adhesión `src/lib/members/member-debit.ts` (`activeExemption`, `debit-adhesion.ts`) | webhook → `registerPayment({type:"debit", n:1})` | ninguna en el núcleo |
| Bandeja | `sin-conciliar/[id]/actions.ts` `resolveUnmatchedAction` (requireAdmin) | `registerSplitPayment` (siempre, también 1 parte) | `splitPartGuards` = `cashConceptsFor` + `activeExemption` (sólo para `fees`) + cesante; textos `SPLIT_GUARD_MESSAGES` |
| Vinculación | `src/lib/mp/link-subscription.ts` (superadmin) | `registerPayment({type:"debit", n:1})` por fila abierta | ninguna |

Ojo: el núcleo (`registerPaymentCore`) **no consulta exenciones ni categoría**. La
exención se defiende en las cinco bocas de entrada y por construcción (las filas
`exempt` hacen que `allocate` impute a meses posteriores a la exención).

## Recibos

- Número: `formatReceiptNumber(year, seq)` "AAAA-NNNNN"; `year` = año civil AR del
  `paidAt`. `issuedAt = paidAt` (`service.ts:356`): la serie no es monótona en
  fecha (un débito tardío recuperado por la conciliación toma un `seq` posterior con
  fecha anterior). El listado ordena por `year desc, seq desc`.
- Concepto congelado en `Receipt.concept` (`paymentConcept`/`describePeriods`,
  `labels.ts`): "Cuota social · agosto a octubre 2026 (3 cuotas)".
- PDF (`receipt-pdf.ts`, pdf-lib, A4, WinAnsi con `safe()`): datos de
  `pdfDataFor` (`service.ts:126-174`). Leyendas aditivas, **omitidas** (no `false`)
  cuando no aplican: `admissionPending` (pago colgado de una solicitud sin socio) y
  `sharedPayment` (parte de un cobro repartido, vía `sharedPaymentOf`). Anulado:
  marca de agua y motivo.
- Disco (`receipts-dir.ts`): `RECEIPTS_DIR` (default `./recibos`), ruta
  `AAAA/AAAA-NNNNN.pdf` validada por regex y por año en `assertReceiptRelPath`.
  Se escribe post-commit, best-effort; `regenerateReceiptPdf` lo rehace.
- Email (`receipt-email.ts`, `sendReceiptEmail`): no manda anulados; ficha manda
  sobre solicitud (socio sin casilla utilizable ⇒ `no_email`, no se desvía);
  `summary = receiptSummaryOf(number)` es el nexo con `/admin/salud`
  (`receipt-summary.ts`); sella `emailedAt` aparte.
- Servido (`receipt-response.ts`): disco → si falla, `regenerateReceiptPdf` (import
  dinámico) → si falla, 404. `pdfResponse`: `no-store, private`, `Vary: Cookie`,
  `nosniff`, `inline`, CSP del handler (ver Diferencias: no llega).
  - `GET /api/admin/recibos/[id]`: `requireAdmin`, audita `receipt_view` con
    `{number, memberId}` sólo si hubo bytes.
  - `GET /api/mi/recibos/[id]`: `requireMember({allowSuspended:true})`; ajeno o sin
    socio ⇒ **404** (no 403); sin auditoría.

## Exenciones (`src/lib/treasury/exemptions.ts`)

- `isInForce` = `revokedAt null` y `toPeriod ≥ período corriente` (incluye la que no
  empezó). `activeExemption(db, memberId, at)` es LA consulta (8 llamadores: 5
  bloqueos + pantallas). `adminExemptionNotice` nombra el acta por `minuteName`
  (tipo + número, nunca el id).
- `grant` (una `$transaction`, sin red): guardas 1 ficha (`active`/`active`),
  2 sin `pending`, 3 sin suscripción cobrable (`countChargeable`), 4 sin otra
  vigente (`activeExemption`), 5 rango 1..24 y `fromPeriod ≥ corriente`, 6 acta
  existe. Escribe `Fee{exempt, exemption}` para los meses sin fila
  (**sin** `skipDuplicates`: el P2002 del devengo aborta → `RACE_MESSAGE`), los
  `paid` del rango quedan pagos (`skippedPaid`), una `pending` aparecida ⇒ aborta;
  `FeeExemption` y `Movement{fee_exemption, date = fecha del acta}`.
- `revoke`: revalida `isInForce` adentro (vencida ⇒ `NOT_IN_FORCE_MESSAGE`),
  cerrojo optimista `updateMany({id, revokedAt:null})`, borra las `exempt/exemption`
  del socio con período `> corriente` y dentro del rango (el corriente queda
  exento), `Movement{fee_exemption_revoked}`.
- Actions (`exenciones/actions.ts`): `requireSuperadmin` en las dos; pre-valida las
  tres guardas baratas antes de `resolveMinuteId`, y `discardUnusedMinute` si el
  dominio rechaza o tira. Auditoría `fee_exemption_create|revoke` (sin la nota).

## Pantallas del admin

Layout `tesoreria/layout.tsx` (sin auth; `print:hidden`), pestañas de
`src/lib/admin/treasury-tabs.ts` (`TREASURY_TABS`, activa también en subrutas);
`/admin/tesoreria` redirige a Deudores sin `requireAdmin` (no lee nada).

| Ruta | Guarda | Qué hace / escribe | Auditoría |
|---|---|---|---|
| `deudores` | admin | `fetchDebtors` (activos+suspendidos con `pending`, filtros `?nivel=2|4`, `?q=`), deuda a valor vigente; cesantía por lote | — |
| `deudores` action `declareArrearsAction` | admin | dos pasos con `arrearsConfirmToken`; tope `ARREARS_BATCH_MAX = 25`; revalida categoría devengante y `≥ 4` pendientes por socio; `withdrawWithDebits` (cancela débitos post-commit); `discardUnusedMinute` si no salió ninguna | `arrears_declared` por socio |
| `deudores/gestion-manual` | admin | hoja imprimible (teléfono, dirección, casilla) | `manual_collection_sheet` |
| `efectivo` | admin | pregunta "¿Qué vas a cobrar?" y cuatro vistas en una URL: `cashDeskView` (`src/lib/admin/cash-desk.ts`, pura) elige `ask` (URL pelada: dos tarjetas de `cash-chooser.tsx`) / `socio` (`?es=socio`, o `?q=` sin `es`: buscador GET con `es` oculto, así buscar vacío no vuelve a la pregunta) / `member` (`?socio=`: ficha corta + `CashForm`; manda sobre `es` y `q`, y es lo que traen la ficha, la cuenta corriente, Exenciones, el link de pago y el reingreso; un `?socio=` inexistente cae en el buscador con su aviso) / `ingreso` (`?es=ingreso`: `RegisterIncomeForm` de `otros-ingresos/income-forms.tsx`, fecha de hoy con `isoCivilDay` de `src/lib/admin/iso-civil-day.ts`, foco en el monto). `parseCashPath` es estricta; `cashHref` arma los enlaces. Tarjetas y línea "Estás cobrando: … Cambiar" salen de `src/components/admin/path-choice.tsx`, las mismas de la bandeja. `member` e `ingreso` nunca se montan juntas: los dos formularios usan `useSyncedForm` sin `idPrefix` y repetirían los ids `concept`, `amount` y `note`. "Elegir otro socio", Recibos vacío y "cobrale en Efectivo" de Otros ingresos van a `?es=socio` | `cash_payment_create` → redirect a `recibos/{id}?emitido=1&email=`; el ingreso escribe `other_income_create` por la action de `otros-ingresos` y redirige allá |
| `recibos` | admin | `fetchReceiptsPage` (`?q= ?mes= ?medio= ?estado=`, 50 por página, mes en hora AR) | — |
| `recibos/[id]` | admin | detalle; `voidReceiptAction` (admin, no superadmin), `emailReceiptAction` | `receipt_void {number, paymentId, periodsReverted}`, `receipt_email {result}` |
| `sin-conciliar` | admin | Pendientes (`open|partial`, suma de lo sin asignar con `groupTotals`) / Resueltos | — |
| `sin-conciliar/[id]` | admin | grilla evidencia (izq.) + decisión (der.); `resolveView` (`src/lib/admin/unmatched-resolve.ts`, pura) elige `ask` / `socios` / `ingreso` / `descartar` / `rest` (parcial) / `refunded` / `resolved` según el estado de la fila y `?es=` (`parseResolvePath`; `resolveHref` arma los enlaces y siempre lleva `es=socios` en el reparto). `resolve-chooser.tsx` (`ResolveChooser`, `ResolveChosenLine`, aviso de suscripción sin vincular; las tarjetas y la línea son `PathChoiceCard`, `PathChoiceCardDisabled` y `PathChosenLine` de `src/components/admin/path-choice.tsx`, compartidas con Efectivo, y su HTML tiene que quedar byte-idéntico) y `resolve-form.tsx` (`OtherIncomeForm` con `IncomeConceptField`, `DismissForm`); grupo, buscador, recomendados por casilla (`membersByEmail`), `?socios=` (`parseSociosParam`); reparto en dos pasos (`splitConfirmToken`), descarte (sólo `open`), ingreso no societario (sólo `open`; una vez anulado no se re-registra: la tarjeta se deshabilita) | `unmatched_resolve` con `detail.action = apply|dismiss|other_income` |
| `otros-ingresos` | admin | ejercicio por año AR (`?anio= ?mes= ?medio= ?ingreso=`), alta efectivo (fecha ≤ hoy AR), editar concepto/nota, anular (reabre la fila de la bandeja). `RegisterIncomeForm` (`income-forms.tsx`) es UNO solo para esta pestaña y para `efectivo?es=ingreso`: Monto + Fecha en una fila, `IncomeConceptField` (`src/components/admin/income-concept-field.tsx`: los siete botones de `INCOME_CONCEPT_SUGGESTIONS` + campo libre + hint, compartido con el panel de ingreso de la bandeja) y Nota; `name` y action sin cambios | `other_income_create|edit|void` |
| `valores` | ver admin, aplicar superadmin | historial; lote REG-34 a MP (`applyFeeValueBatchAction`, `feeValueBatch` del mapa 6) | `fee_value_applied` |
| `exenciones` | ver admin, asentar/anular superadmin | vigentes e historial | ver arriba |
| `suscripciones/**` | cancelar admin, vincular superadmin | MP (mapa 6) | `subscription_*` |
| `configuracion` `createFeeValueAction` | superadmin | `FeeValue` nuevo (enteros, ≤ 99.999.999, `validFrom` ≥ 2015 sin tope superior ni inferior a hoy, acta opcional) | `fee_value_create` |

Las auditorías llevan ids, montos y contadores; nunca nombre, email, nota ni
concepto libre (Ley 25.326). La IP es sólo `x-real-ip`.

## Tablas de Prisma que toca

Escribe: `fees`, `payments`, `receipts`, `receipt_sequences`, `fee_values`,
`fee_exemptions`, `mp_unmatched_payments` (estado/resolución), `other_incomes`,
`movements` (`fee_exemption*`; la baja la escribe `withdraw-with-debits`),
`minutes` (vía `resolveMinuteId`), `notifications` (vía mailer), `audit_logs`.
Lee además: `members`, `memberships`/`books` (N° del libro abierto),
`mp_subscriptions` (guarda 3), `applications` (nombre del recibo de ingreso),
`movements{readmission}`.

## Pruebas

- **Red de un refactor del núcleo**: `tests/treasury-service.test.ts`
  (`registerCashPayment`, `voidReceipt`, `registerPayment (núcleo 4B)`,
  `refundPayment / reapertura`) + `tests/treasury-split.test.ts` (forma, reparto,
  guardas, carreras, anulación/reembolso por grupo) + `tests/integration/mp-apply-concurrency.test.ts`.
  CLAUDE.md: el refactor de la 4D pasó "sin tocar una aserción".
- Fakes: `treasury-service.test.ts` arma su propio `fakeDb` (mockea `@/lib/prisma`
  con `{}`); `tests/helpers/split-fake-db.ts` lo usan `treasury-split` y
  `treasury-fee-allocation`. Emiten el P2002 con la **forma real del adapter**
  (`meta.driverAdapterError.cause.constraint.index`). Honran: `memberId`,
  `period.in`, `paymentId` y `status` en `fee.updateMany`; el unique
  `(member, period)` en `createMany`; el unique de `mpPaymentId` en
  `payment.create`; `OR`/`status` en `payment.findMany`. **No honran**: el
  `paymentId` del `fee.deleteMany` (sólo filtran `id.in`,
  `treasury-service.test.ts:108`, `helpers/split-fake-db.ts:128`); el `where` de
  `mpUnmatchedPayment.updateMany` en el fake del servicio (devuelve `count: 0`, sólo
  registra el orden); `$queryRaw` del split-fake sólo loguea "lock"; `fee.findMany`
  filtra sólo por `memberId`.
- Contra MariaDB real (`npm run test:integration`, `vitest.integration.config.mts`,
  `describe.skipIf(!DATABASE_URL_TEST)`): `receipt-sequence` (20 concurrentes, año
  1999), `mp-apply-concurrency` (dos eventos del mismo cobro, año 1998),
  `unmatched-split` (reparto, reapertura, reembolso, tiempo de 5 partes, año 1997),
  `unique-violation` (forma del P2002, período 1997-01).
- Auth de actions: `cash-actions-auth`, `receipt-actions-auth`,
  `arrears-actions-auth`, `other-income-actions-auth`, `unmatched-actions-auth`,
  `fee-value-action-auth`, `fee-value-batch-action-auth`, `payment-link-actions-auth`.
  Exención: `treasury-exemptions` (incluye "el núcleo trata `exempt` por OMISIÓN"),
  `exemption-actions`, `exemption-blocks` (las bocas del operador),
  `exemption-revoke-minute`, `exemption-member-card-screen`. Rutas:
  `receipt-routes.test.ts` (asserta la CSP del handler, ver Diferencias).
  Pestañas: `treasury-tabs.test.ts`; de fuente: `section-tabs.test.ts`.
  Mostrador (Efectivo): `cash-desk` (la tabla entera de `cashDeskView`, `parseCashPath`, `cashHref`), `cash-chooser` (marcado de la pregunta y de la línea; de fuente, sin `opacity-` y con el `es` oculto del buscador), `path-choice` (las piezas compartidas) e `income-concept-field` (siete botones, `aria-pressed` sólo en el exacto).

## Frontera con Mercado Pago (mapa 6)

Contrato que consume el procesador: `Pick<TreasuryService, "registerPayment" |
"refundPayment">` (`src/lib/mp/webhook-processor.ts:117`).

- Débito/link (`applyToMember`, `webhook-processor.ts:412-458`):
  `registerPayment({ memberId, type: "debit"|"link", n: debit ? 1 : d.n,
  amount: p.transactionAmount, paidAt: p.dateApproved ?? now(), mpPaymentId: p.id,
  preapprovalId (sólo débito), actorId: null })`.
- Ingreso (`applyEntry`, 537-540): `{ memberId (null pre-acta), applicationId,
  type: "entry", n: 0, … }`.
- `TreasuryError` → audita `PAYMENT_NOT_APPLIED` y manda a la bandeja
  (`treasury_rejected`); `no_pending_withdrawn` → bandeja (`withdrawn_no_pending`);
  `already_processed` → `closeInboxRow` best-effort. Fallo técnico ⇒ se propaga
  (500, MP reintenta).
- Reembolso: `refundPayment({ mpPaymentId, reason: REFUND_REASON })` (609-611).
- Vinculación (`link-subscription.ts:109`): `registerPayment({type:"debit", n:1,
  amount: row.amount, paidAt: row.paidAt, mpPaymentId: row.mpPaymentId,
  preapprovalId, actorId})` por fila `open`, fuera de la transacción del vínculo.
- MP lee de acá: `feeValueReader`, `feeAmountFor` (reconcile, fee-value-batch,
  payment-link), `MAX_LINK_FEES` (en `src/lib/mp/references.ts`, importado por
  `upcoming.ts`), `countPendingFees`.

## Cruces con otras áreas y zonas de choque

- `src/lib/members/withdraw-with-debits.ts` (cesantía), `minute-form.ts`
  (`resolveMinuteId`, `discardUnusedMinute`), `members/labels.ts` (`minuteName`),
  `members/member-debit.ts` y `debit-adhesion.ts` (usan `activeExemption` y
  `categoryPaysFee`).
- Ficha del socio `src/app/admin/socios/[id]/page.tsx` (cuenta corriente con
  `fetchMemberAccount`, `buildPeriodGrid`, exención) y `socios/[id]/link/*`.
- Panel del socio `src/app/mi/cuenta/*`, `src/app/mi/page.tsx`.
- `applications/record.ts` le pone `memberId` al pago `entry` al asentar el acta.
- Re-empadronamiento/cierre de libro (M6): renumera `memberships` — el N° de socio
  del PDF del recibo sale de ahí al regenerar (ver Bugs).
- `src/lib/admin/health.ts` parsea `receiptNumberOf` (`receipt-summary.ts`).
- `next.config.ts` `headers()`: cualquier ruta de PDF nueva necesita su entrada.
- Zonas de choque: `rules.ts` (`coverageFloor`, `allocate`, `revertFees`,
  `cashConceptsFor`) es leída por devengo, recordatorio, pantallas y núcleo; tocarla
  mueve todo. `service.ts` es el único escritor. `split-group.ts` lo leen núcleo,
  dos pantallas y dos actions.

## Trampas

- **`meta.target` no existe con `@prisma/adapter-mariadb`**: el índice viaja en
  `meta.driverAdapterError.cause.constraint.index`. Usar `unique-violation.ts`
  (`isFeePeriodUniqueViolation`, `uniqueViolationTarget`, `MP_PAYMENT_INDEX`).
  `exemptions.ts` y `other-income.ts` tienen su propio `isUniqueViolation` por
  `code` (válido ahí porque cada uno sólo puede violar un unique).
- **Timeout de 5 s** de la transacción interactiva: nada de PDF, email ni red
  adentro; el número al final. 5 partes de reparto se miden en
  `unmatched-split.test.ts`.
- `@/lib/prisma` tira al evaluarse sin `DATABASE_URL`: `service.ts`,
  `fee-values.ts`, `exemptions.ts`, `other-income.ts`, `accrual.ts`,
  `receipt-email.ts` lo importan (los tests lo mockean con `vi.mock`). Puros sin
  Prisma: `rules`, `periods`, `labels`, `split-group`, `split-messages`,
  `fee-allocation`, `account`, `debtors`, `receipts-query`, `receipt-number`,
  `receipt-summary`, `receipt-notice`, `upcoming`, `ars-input`.
  `receipt-response.ts` importa el servicio dinámicamente a propósito.
- Mutex de proceso: premisa de un solo proceso PM2 (`docs/03`). Las barreras reales
  son los uniques, el `count` de los `updateMany` y el `FOR UPDATE` de la fila.
- `updateMany` no falla si no matchea: todo lugar que importa mira `count`.
- Montos: Efectivo, Otros ingresos y Configuración aceptan **pesos enteros**; sólo
  el reparto acepta centavos (`parseArsInput`, coma decimal). Comparar plata siempre
  en `cents()`.
- `revertFees` sólo borra períodos **posteriores** al corriente (ver Bugs).
- `redirect()` va fuera del `try` (tira una excepción).
- `link` se rotula "Mercado Pago" (`PAYMENT_TYPE_LABELS`), también para
  transferencias de la bandeja.

## Diferencias entre docs y código

1. **CSP de los PDFs de recibo no llega.** `pdfResponse` (`receipt-response.ts:84-98`)
   pone `default-src 'none'; sandbox` y su comentario dice que "se basta sola", pero
   `next.config.ts:141-282` no tiene entrada para `/api/admin/recibos/:id` ni
   `/api/mi/recibos/:id`; según la lección medida del proyecto (CLAUDE.md, M7) la
   global la reemplaza. `tests/receipt-routes.test.ts:122` asserta la cabecera del
   handler, que es el tipo de test que "miente". No lo medí con curl.
2. `docs/02` REG-34 (líneas 187-191) dice que el lote a MP "todavía no ocurre" y que
   los ids de plan son obligatorios; el código tiene `valores/actions.ts` +
   `src/lib/mp/fee-value-batch.ts` y los ids son opcionales.
3. `docs/02` REG-34 y `docs/04:239-247` (y CLAUDE.md, fase 4A) dicen que el
   **devengo** lee `fee_values` y que "un devengo de madrugada abortaría por falta de
   monto"; `accrual.ts:14-15` y `fee-values.ts:47-48` dicen y hacen lo contrario: el
   devengo no lee montos. El riesgo real del mediodía es el cobro de mostrador de la
   mañana.
4. `docs/04:124` lista `origen (accrual | import)`; el enum tiene además
   `exemption`. `docs/04:131-132` dice "Honorarios y vitalicios: exentos": no se les
   crea ninguna fila (`ACCRUING_CATEGORIES`), `exempt` sólo lo escribe la exención.
5. `reminder.ts:132-134` dice que `exempt` "hoy no lo escribe ningún camino": lo
   escribe `exemptions.grant` desde el 27/08.
6. CLAUDE.md (4D) dice que la bandeja usa `activeExemption` "la misma que las otras
   guardas": la función es la misma, el **criterio no**. Efectivo bloquea todo
   concepto al eximido (`efectivo/actions.ts:62-74`, "tampoco un voluntario ni un
   extraordinario"); el reparto sólo bloquea `fees` y deja asentar aportes
   (`split-preview.ts:35-42`, `split-messages.ts:24-25`).
7. Dos definiciones de "paga cuota": `categoryPaysFee`/`feeAmountFor` incluye
   **adherente** (link de admin, `/mi/cuenta`, adhesión al débito lo aceptan y crean
   filas `Fee` paid para un adherente), mientras `cashConceptsFor` y
   `ACCRUING_CATEGORIES` lo excluyen (Efectivo y bandeja no le cobran "cuotas",
   sólo aportes). Puede ser intencional (aporte del adherente por débito), pero no
   está escrito en ningún lado.
8. `receipt-email.ts:77` dice que el PDF es "determinístico a partir de la fila":
   sólo el concepto está congelado (ver Bugs, 2).

## Deuda y pendientes vistos en el código

- `FeeStatus.voided` sin escritor; `Movement`/`Notification` `arrears_alert` sin uso
  (`reminder.ts:8-9`).
- `registerPaymentCore` cierra la fila de la bandeja sin `resolvedById` aunque haya
  operador (vinculación con `actorId`): la pantalla la ve como automática.
- El buscador de recibos por nombre no encuentra recibos de ingreso pre-acta
  (`receipts-query.ts:58-61` busca en `payment.member.fullName`).
- `?q=` del buscador de Efectivo y de la bandeja viaja por URL (nombre/DNI en el
  access log); Otros ingresos lo evita a propósito (`other-income.ts:133-138`).
- `createFeeValueAction` acepta `validFrom` retroactivo hasta 2015: un valor
  backdatado revalúa toda la deuda viva al instante (es la regla REG-16, pero no
  hay aviso).
- Fakes que no honran `paymentId` en `fee.deleteMany`: la guarda de
  `revertCore:617` no está probada por mutación en la suite unitaria.
- Anular un recibo y cesantía son `requireAdmin`; valores y exenciones,
  superadmin. Decisión, no bug, pero asimétrico para un acto que "mueve plata".

### Posibles bugs de plata (aparte)

1. **Anular un cobro del mes en curso deja una cuota `pending` del mes corriente**
   (`rules.ts:210-217`: borra sólo `> corriente`; `service.ts:578-611`). Desde la 4C
   la fila del mes M nace recién el 01/M+1, así que esa `pending` es deuda antes de
   tiempo para todo lo que cuenta `status: "pending"` a secas: Deudores
   (`debtors.ts:70`), nivel de mora, el umbral de 4 de la cesantía
   (`deudores/actions.ts:191`), `countPendingFees`, la guarda 2 de la exención y el
   bloqueo del reingreso. El recordatorio ya lo esquiva a mano
   (`reminder.ts:143-150`, "la deja `revertFees` al anular un recibo del mes"), lo
   que confirma el comportamiento. Seguridad: alta en el comportamiento; media en
   que sea indeseado (nadie lo decidió por escrito).
2. **El PDF regenerado no es el recibo emitido.** `pdfDataFor`
   (`service.ts:143-161`) toma el nombre actual de la ficha, el N° de socio del
   libro ABIERTO de hoy y la etiqueta actual del medio. Tras el cierre del Libro 1
   (M6 renumera) o el cambio de "Link de pago" a "Mercado Pago" (10/09), un recibo
   que se regenera —al anularlo, si falta el archivo, en el reenvío por email— sale
   con otro N° de socio o medio que el original. Sólo `concept`, `amount`, `number`
   e `issuedAt` son estables. Seguridad: alta en el código; el impacto depende de
   cuántos PDFs se regeneren.
3. CSP de los recibos (Diferencias, 1): no es plata pero sí privacidad del recibo.
   Seguridad media (no medido).
