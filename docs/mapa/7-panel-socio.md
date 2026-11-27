# Mapa 7 — Panel del socio (`/mi`)

Relevado sobre `main` @ `09f8560`. Todo lo de abajo se leyó en el código; donde se cita un doc, se dice. El código manda.

## 1. Qué cubre

- `src/app/mi/**` (layout, shell, 6 secciones, error/not-found), `src/components/mi/*` (`mi-tabs.tsx`, `solicitudes-tabs.tsx`, `member-card.tsx`, `report-card.tsx`), `src/lib/mi/*` (4 archivos), `src/app/api/mi/**` (3 rutas GET).
- Del lado del socio: `requireMember` (`src/lib/auth/require-member.ts`), `src/lib/members/member-debit.ts` + `debit-adhesion.ts`, `src/lib/members/member-requests/{rules,service,notify}.ts`, `self-edit.ts`, `account-email-notice.ts`, `write.ts` (cómo los usa el panel), `src/lib/mp/{payment-link,return-status}.ts`.
- NO cubre el interior de: `src/lib/reports` (mapa 8; acá sólo las 3 pantallas/1 action de `/mi/solicitudes/reportes`), tesorería (`src/lib/treasury/*`) ni MP (`src/lib/mp/*`) más allá de cómo los llama el panel.

## 2. El shell de `/mi`

- `src/app/mi/layout.tsx` (server). Llama `requireMember({ allowSuspended: true })`:
  - `ok` → `<Shell>` con banner de suspensión (si `actor.suspension`) + pestañas. Hace UNA consulta extra: `prisma.member.findUnique({ select: { category } })` para `miTabsFor(categoryPaysFee(category))`.
  - `reason === "anonymous"` → `redirect("/ingresar")`.
  - Cualquier otro bloqueo (`not_member`, `withdrawn`, `suspended`—inalcanzable con allowSuspended—, `disabled`, `stale_session`, `expired_session`) → Shell SIN pestañas (`showTabs={false}`) con "Tu panel no está disponible" + `actor.error` y el botón de salir. NO redirige a `/ingresar` (rebote infinito `/ingresar → /redirigir → /mi` por el rol del token).
  - El layout NO protege las páginas: cada `page.tsx` y cada action vuelve a llamar a `requireMember` (las páginas devuelven `null` si `!actor.ok`, el layout ya explicó).
- Shell: header con logo (`/logo-header.png`) + "Panel de socio" + `SignOutButton` (de `components/admin`), skip link a `#contenido`, `<main id="contenido" tabIndex=-1 max-w-3xl>`.
- **Pestañas** — única fuente `src/lib/mi/nav.ts` (`MI_TABS`, puro, sin JSX): Inicio `/mi`, Mi cuenta `/mi/cuenta`, **Débito `/mi/debito` (`paysFeeOnly`)**, Mis datos `/mi/datos`, Solicitudes `/mi/solicitudes`, Documentos `/mi/documentos`. `miTabsFor(paysFee)` filtra; el único llamador es el layout. `paysFee = categoryPaysFee(category)` = active, adherent o collaborator (honorary/lifetime/cadet no ven "Débito"). Es DISPLAY: la autorización real está en la página/action. `isMiTabActive`: "/mi" sólo en match exacto; el resto por prefijo `href + "/"`.
- `src/components/mi/mi-tabs.tsx` (client): una sola lista, dos presentaciones por corte `md` (768px, no `sm`):
  - `DesktopTabs` (≥md): nav subrayada (`border-b-2`), `min-h-12`.
  - `MobileStrip` (<md): `<ul>` con scroll horizontal, pestañas `min-h-16`, basis 80px, ícono arriba, activa en bloque `bg-primary`; flechas flotantes `EdgeButton` (absolute, `hidden` attr y no clase: Tailwind v4 preflight), `readEdges` + `EDGE_SLACK=2` exportados (los usa el test), `useLayoutEffect` centra la activa con `scrollLeft` directo (no `scrollIntoView`), `ResizeObserver` recentra al volver de `display:none`, `document.fonts.ready` resincroniza, `scroll-px-16` reserva la zona de flecha, respeta `prefers-reduced-motion`.
  - NO importa `@/lib/ui/section-tabs` (nav de nivel 1); un test de fuente lo fija.
- `/mi/solicitudes` tiene su propio `layout.tsx` (h1 "Solicitudes" + `MiSolicitudesTabs`): sub-pestañas por URL Institucional (`/mi/solicitudes`) | Reportes (`/mi/solicitudes/reportes`), de `src/lib/mi/solicitudes-tabs.ts`; "reportes gana por prefijo; todo lo demás bajo `/mi/solicitudes` es Institucional". Usa `SECTION_TAB*` de `src/lib/ui/section-tabs.ts`. Ese layout tampoco autoriza.
- `error.tsx` (client, "Reintentar") y `not-found.tsx` propios. Ojo: `not-found.tsx` sólo se activa con un `notFound()` explícito del segmento; el único que lo llama hoy es `debito/cancelar/page.tsx`. El comentario del archivo habla de `/mi/solicitudes/[id]`, que no existe.
- Cada vista del panel rinde con `export const dynamic = "force-dynamic"`.

## 3. Acceso

`src/lib/auth/require-member.ts`, `makeRequireMember(getSession, findMemberByUserId)` inyectable + `requireMember(opts)` ligado a `@/auth` y `@/lib/prisma` por `import()` dinámico. Resuelve contra la FILA VIVA (`Member` por `userId` + `user.active` + `user.passwordChangedAt`), no contra el rol del JWT. Orden de las guardas:
1. sin id numérico positivo en sesión → `anonymous`;
2. sin ficha vinculada (`Member.userId`) → `not_member`;
3. `sessionPredatesPasswordChange(authAt, passwordChangedAt)` → `stale_session`;
4. `sessionExceededMaxLifetime(authAt)` → `expired_session` (techo absoluto; el JWT de 8 h se renueva con cada visita);
5. `status === "withdrawn"` → `withdrawn`;
6. `status === "suspended"` y no `allowSuspended` → `suspended`;
7. `!user.active` → `disabled` (va DESPUÉS del estado de la ficha para que al cesante le toque el mensaje de la baja).
Devuelve `{ ok:true, userId, memberId, fullName, suspension: {from,to}|null }`. Los textos viven en `MEMBER_BLOCKED`.

**Modo lectura del suspendido (REG-20 enmendado, spec M5 §5: ver + pagar):**
- Con `allowSuspended: true`: layout, las 6 páginas (+ `debito/cancelar`, `solicitudes/reportes*`), `startMemberPaymentAction`, `startMemberReportAction`, y las 3 rutas `/api/mi/*`.
- Con `requireMember()` pelado (el suspendido recibe `MEMBER_BLOCKED.suspended`): `updateContactAction`, `updateAddressAction`, `changeEmailAction`, `startDebitAction`, `cancelDebitAction`, `createWithdrawalRequestAction`, `createCategoryRequestAction`, `cancelRequestAction`.
- Las páginas esconden controles con `canAct = actor.suspension === null` (debito, debito/cancelar, solicitudes) o `canEdit` (datos); es comodidad, no la barrera. Defensa en profundidad extra: `memberDebit.start` exige `member.status === "active"`; `canCreateRequest` exige `status === "active"`.
- Reportar es la excepción deliberada entre las acciones "no pagar": el suspendido SÍ puede (no es un trámite societario).

**Capas de acceso:** (a) `src/proxy.ts` (matcher `/admin/:path*`, `/mi/:path*`) + callback `authorized` de `src/auth.config.ts`: `/mi` exige rol `socio` en el TOKEN (`startsWith("/mi")`). (b) `requireMember` en layout/página/action. **`/api/mi/*` NO está en el matcher del proxy**: sólo lo protege `requireMember` y responde **403 con el texto de `actor.error`** (no redirect). El helper `/redirigir` manda a admin/superadmin a `/admin` y a `socio` a `/mi`.

**Admin y socio a la vez:** los roles se acumulan en el token. Un usuario con rol `socio` y rol admin pasa el proxy en `/mi`; `requireMember` lo resuelve por la ficha vinculada (`Member.userId`). `/redirigir` lo manda a `/admin` primero; `/mi` se entra por URL (no encontré un link admin→`/mi`). Un admin SIN ficha vinculada: si el token no trae `socio`, el proxy lo rebota; si lo trae pero no hay ficha, el shell sin pestañas dice `not_member`. `memberAccess.createPassword` (`access.ts`) rechaza vincular una invitación a una cuenta de admin ajena (`ACCESS_ERRORS.conflict`), así que el caso admin+socio sólo existe si la cuenta ya estaba vinculada a la ficha.

**404-nunca-403 de lo ajeno:**
- Recibos: `/api/mi/recibos/[id]` filtra `receipt.payment.memberId === actor.memberId` → ajeno, inexistente y `memberId` nulo dan el mismo 404 (`RECEIPT_NOT_FOUND`).
- Archivos de reporte: `findFirst({ id, reportId, report: { memberId } })` → 404 (`REPORT_FILE_NOT_FOUND`); también 404 si `mime !== REPORT_FILE_MIME` o falta el archivo (`REPORT_FILE_MISSING`).
- `/mi/debito/cancelar?preapproval=`: `findFirst({ preapprovalId, memberId })` ajeno/inexistente → `notFound()`; formato fuera de `^[A-Za-z0-9]{1,64}$` → `notFound()`.
- `cancelDebitAction`/`memberDebit.cancel`: una suscripción ajena da "La suscripción no existe." sin llamar al gateway.
- `memberRequests.cancel`: `updateMany` con `memberId` y `status:"pending"` en el `where`; `count 0` → "La solicitud ya fue resuelta o no existe." (mismo texto para ajena, inexistente y ya resuelta).
- Retome de reporte `/mi/solicitudes/reportes/nuevo/[claim]`: exige llave Y `report.memberId === actor.memberId`; una sola pantalla "No encontramos ese reporte" para los tres casos.
- Excepción al patrón: documentos institucionales y errores de sesión en rutas API sí dan 403 (sesión) o 404 (no existe).

## 4. Rutas y pantallas

| URL | Archivo | Datos | Server actions / guardas |
|---|---|---|---|
| `/mi` | `app/mi/page.tsx` | `Member` (+`memberships`/`book.status`), `Fee.count` pendientes y mora (`period < currentPeriod()`), `feeValueReader.current()`, `MpSubscription.status`, `openWizardProcess(prisma)` + `Presentation` (pending/observed) si hay proceso, `activeExemption` | ninguna. Tarjeta "Re-empadronate" (`ring-2 ring-primary`, arriba de todo) sólo si el socio tiene presentación `pending`/`observed` en el proceso abierto (plazo con `currentDeadline`), "Mi cuenta" (debe N · valor vigente; "Pagar ahora" sólo si `paysFee && feeValue && !exemption`), "Débito automático" (sólo `paysFee`; estado `active`/`pending`/`none` con `isNotCancelled`+`isCharging`; con exención y sin débito muestra el hecho y esconde el link), 3 `QuickLink` (datos, documentos, solicitudes y reportes). `<h1 sr-only>`. Credencial: `MemberCard` (`electoralStatusFor` de `lib/mi/identity.ts`, reusa `lib/members/electoral.ts`; `at: civilDayOf()`). |
| `/mi/cuenta` | `cuenta/page.tsx`, `pay-form.tsx`, `return-notice.tsx`, `actions.ts` | `fetchMemberAccount`, `buildPeriodGrid`, `upcomingPeriods`, `Movement` readmission más nuevo, `feeValueReader`, `activeExemption`; reusa `AccountSection` de `components/admin` con `admin={false}` y `receiptHref=/api/mi/recibos/{id}` | `startMemberPaymentAction` (ver §5) |
| `/mi/debito` | `debito/page.tsx`, `adhesion-form.tsx`, `actions.ts` | `MpSubscription` del socio, `memberDebit.preview` | `startDebitAction`, `cancelDebitAction` (§6) |
| `/mi/debito/cancelar` | `debito/cancelar/{page,cancel-form}.tsx` | `MpSubscription` propia + `cancelEffect` | `cancelDebitAction` (`window.confirm` en el `onSubmit`) |
| `/mi/datos` | `datos/page.tsx` + 3 forms | ficha completa + `Street` | 3 actions (§7). Usa `streetLabel` de `app/(public)/asociate/wizard-shared` |
| `/mi/solicitudes` | `solicitudes/page.tsx`, `request-forms.tsx`, `actions.ts` | `MemberRequest` (últimos 20, `id desc`), `requestableCategories(collaboratorEnabled(prisma))` | 3 actions (§8) |
| `/mi/solicitudes/reportes` | `.../reportes/page.tsx` | `reports.listForMember` + `ReportCard` | — |
| `/mi/solicitudes/reportes/nuevo` | `.../nuevo/page.tsx` | `getLegalTexts()`, `Street` | `startMemberReportAction` (`reportes/actions.ts`): `allowSuspended`, cupo `reportMemberLimiter` por `memberId` partido en `allows`+`record` (se gasta recién cuando se va a crear el borrador), copia identidad de la ficha, `reports.startDraft({ memberId })`, sin Turnstile. Monta `ReportWizard mode="member"` de `app/(public)/reportes` (mapa 8) |
| `/mi/solicitudes/reportes/nuevo/[claim]` | `[claim]/page.tsx` | `reports.findByClaim`, calles sólo si es borrador | retome; ver 404 arriba |
| `/mi/documentos` | `documentos/page.tsx` | `institutionalDocument.findMany` (orden `year desc, createdAt desc`); el `featured` va arriba como "Estatuto"; secciones Normas/Memorias/Balances/Otros, vacías no se renderizan | links a `/api/mi/documentos/[id]` (`target=_blank`) |
| `/mi/estatuto` | `estatuto/page.tsx` | — | `redirect("/mi/documentos")` (sin guarda) |

## 5. Pagar desde `/mi` (Checkout Pro)

Recorrido: `/mi/cuenta#pagar` (`PayForm`, client) → `startMemberPaymentAction` → `paymentLinks.create` → `window.location.assign(initPoint)` → MP → vuelve a `/mi/cuenta?volvio=1[&collection_status=…]` → `ReturnNotice` sondea.
- **Action** (`cuenta/actions.ts`), en orden: `requireMember({allowSuspended:true})` → `memberPayLimiter.check(memberId)` (5/min por socio, `rate-limiter.ts`; mismo cupo que usa el débito) → `parseForm` (`n` entero 1..`MAX_LINK_FEES`=60) → `activeExemption(prisma, member.id)`: si hay, error `"{memberExemptionFact}: no hay ninguna cuota que pagar."` y NO se crea preferencia → `paymentLinks.create({ member:{id,category}, n })` → `audit("payment_link_create", { memberId, n, amount, channel:"member" }, ip)` (la URL del checkout nunca va al asiento) → `{ redirectUrl }`. El `memberId` sale de `requireMember`, jamás del form.
- `makePaymentLinks` (`lib/mp/payment-link.ts`, compartido con el link del operador): valida `n`, `feeValues.current()` (sin valor → `no_fee_value`), `feeAmountFor` (categoría sin cuota → `category_without_fee`), monto = `unit × n`, referencia `pago:{memberId}:{n}`, `backUrl = AUTH_URL + /mi/cuenta?volvio=1` (las tres back_urls son la misma), `notificationUrl = /api/webhooks/mp`, vence a las 72 h. La preferencia no se persiste. `n` es una CANTIDAD: `allocate` imputa a las cuotas más viejas al llegar el webhook; se puede pagar más que la deuda (cubre períodos futuros).
- **NO hay regla anti-duplicación mensual en este camino.** Esa regla es sólo del débito (§6). El link se puede generar aunque ya haya pagado este mes.
- **PayForm** (`pay-form.tsx`): contador +/− con input de texto (`MAX = 60` duplicado a propósito, el servidor decide), arranca en `clamp(pendingCount)`, boleta previa (`n × feeAmount`), `describePeriods(upcoming.slice(0,n))` con los períodos que cubriría (`upcomingPeriods`, mismo `coverageFloor`/`allocate` que el cobro).
- **La página** (`cuenta/page.tsx`): con exención vigente NO renderiza la sección `#pagar` y muestra `FormMessage neutral` con `memberExemptionFact`. Sin categoría que paga → "Tu categoría no paga cuota."; sin valor vigente → "El valor de la cuota todavía no está publicado." (la categoría gana sobre el valor).
- **Vuelta de MP**: `readReturnOutcome(sp)` (`lib/mp/return-status.ts`, lee `collection_status`/`status`/`payment_status`, `Map` y no objeto por `__proto__`) + `hasRecentLinkPayment(account.payments)` (pago `link`, `applied`, <10 min) + `latestPaymentId`. `ReturnNotice` congela dos fotos al montar (`baseline`, `paidBefore`) y llama a `returnView({outcome, paidBefore, settled})` → `confirmed | pending | rejected | rejected-after-payment | waiting`. Sondeo: `router.refresh()` cada 5 s, máx 24 intentos (2 min), sólo con pestaña visible; luego ofrece "Volver a consultar". `approved` en la query sola NO afirma el éxito (es dato del navegador).
- El pago real lo imputa el webhook / `reconcile` (mapas 5 y 6), no esta pantalla.

## 6. Débito automático

- **Veredicto** (`lib/members/debit-adhesion.ts`, `adhesionVerdict`, puro). Cinco guardas en este orden (CLAUDE.md dice cuatro: la exención se sumó adelante):
  0. `exemptedUntil` (de `activeExemption`) → `exempted` (`until` = `toPeriod`);
  1. `!categoryPaysFee` → `category`;
  2. alguna suscripción con `canStillCharge` (lista blanca: authorized/pending/paused) → `active_subscription`;
  3. `paidThisMonth` → `paid_this_month` con `availableFrom = nextMonthStartAR(at)`;
  4. sin email → `no_email`.
  `ADHESION_BLOCKING_TYPES = ["debit","link","cash","entry"]` (incluye `entry`: la cuota de ingreso cubre el mes del alta, REG-14; excluye `voluntary`/`extraordinary`). La deuda NO bloquea. Mes civil argentino: `currentMonthBoundsAR` en `member-debit.ts` (copia privada de `monthBoundsAR` de `treasury/receipts-query.ts`, con el corrimiento +3 h).
  `adhesionBlockMessage` redacta, `adhesionBlockTone` da neutral (exención) o warning (el resto), `memberExemptionFact(toPeriod)` = "Estás eximido de la cuota hasta {mes}" (lo dicen 4 superficies: banner de cuenta, rechazo del pago, bloqueo del débito, tarjeta de `/mi`). Vive acá porque `treasury/exemptions.ts` arma Prisma al evaluarse.
- **Servicio** `member-debit.ts` (`makeMemberDebit(deps)` + singleton `memberDebit`; `db` inyectado): `verdictFor` lo comparten `start` y `preview` (pantalla y action no divergen).
  - `start({memberId})`: `member.status !== "active"` → error genérico; veredicto; `feeValues.current()` (sin valor no se crea nada); `feeAmountFor`; `gateway.createPreapproval` SIN plan (`reason: subscriptionReason("")`, `externalReference: socio:{id}`, `backUrl: /mi/debito?volvio=1`); catch → "Probá de nuevo" (nada vivo en MP, reintentar es seguro); luego `$transaction` crea `MpSubscription` (`planId:null`, `linkedManually:false`, `memberId` desde el nacimiento, así los cobros entran por la regla 3 de `resolve.ts` sin tocarla) + `Member.autoDebit=true`; si la persistencia falla con la suscripción ya viva en MP → "NO vuelvas a intentarlo: comunicate con la vecinal" (reintentar crearía un segundo mandato). Devuelve `checkoutUrlFor(sub.id)`. Residual conocido: dos `start` simultáneos pueden crear dos preapprovals `pending` (no hay mutex).
  - `preview`: veredicto + `upcomingPeriods` + `unit`.
  - `syncStatus`: `getPreapproval` de la suscripción MÁS NUEVA del socio y espeja el estado; best-effort.
  - `cancel({memberId, preapprovalId})`: propiedad por `where`; `isKnownDead` → "ya está cancelado"; `gateway.cancelPreapproval`; el espejo local (`status:"cancelled"`, baja `autoDebit` sólo si `countChargeable(others)===0`) va en su propio try (MP ya canceló).
- **Actions** (`debito/actions.ts`): `requireMember()` pelado → `memberPayLimiter.check` → servicio → `audit("member_debit_adhesion", {memberId})` / `audit("member_debit_cancel", {preapprovalId})`. `cancelDebitAction` revalida `/mi/debito`; la adhesión no (se va a MP). `cancelSchema`: `preapprovalId` `^[A-Za-z0-9]{1,64}$`.
- **Pantalla** `/mi/debito`: si `?volvio=1` y `memberPayLimiter.check` da cupo, hace `memberDebit.syncStatus` (**único GET del módulo que sale a MP**; sin cupo se saltea y cae el mensaje "No pudimos confirmar", comparte los 5/min con pagar y adherir). Mensaje de vuelta: `authorized` → success, `pending` → neutral, otro → warning. Estados mostrados: tarjeta "Tu débito" por cada `isNotCancelled` (badge Activo si `isCharging`, si no Pendiente; monto de `MpSubscription.amount`; link "Cancelar" sólo si `canAct`); ≥2 vivos → aviso "consultá en la sede". Sin vivos: suspendido → warning; veredicto no-ok → `FormMessage` con su tono; sin valor → `EmptyState`; si no, `AdhesionForm` (boleta de un renglón + "Tu primer débito cubre {primer período}"). El filtro de vivos (negra, `isNotCancelled`) tiene precedencia sobre el veredicto (teórico para eximidos, documentado en el archivo).
- `cancel-form.tsx`: frase de efecto con `cancelEffectSentenceForMember` (segunda persona; cuatro desenlaces de `lib/mp/cancel-effect.ts`).

## 7. Datos y email (`/mi/datos`)

- **Se puede editar:** teléfono (`selfContactSchema`, ≤40), domicilio (`selfAddressSchema`: `streetId` | `streetText`, altura ≤10, barrio ≤60; `buildSelfAddressPatch` pone `addressPendingReview: true` SIEMPRE y descarta `streetText` si hay `streetId`), email (`selfEmailSchema`). Todo lo demás (nombre, DNI, nacimiento, categoría, estado, ingreso) se ve en "Identidad" y "lo corrige la vecinal en la sede". La lista blanca vive en `lib/members/self-edit.ts`; lo que no está ahí no se escribe aunque viaje en el FormData.
- Las tres actions (`datos/actions.ts`): `requireMember()` sin suspendido → `memberEditLimiter.check` (6/min por socio) → `parseForm` → `memberWriter.updateMember(memberId, patch)` (`lib/members/write.ts`: en UNA `$transaction` escribe, `revokeStaleMemberTokens` y `syncAccountEmail`) → `audit("member_self_update", { fields, addressPendingReview? | accountEmailUpdated })` (nombres de campo, nunca valores) → `revalidatePath("/mi/datos")`. `updateAddressAction` verifica además que `streetId` exista en `Street`.
- **Cambio de email** (`changeEmailAction`): minúsculas+trim; `sameAddress` con el actual → "Ese ya es tu email actual."; escribe `emailStatus:"declared"`, `emailVerifiedAt:null` (REG-08); `syncAccountEmail` le lleva la dirección a `User.email` (el login) y revoca los `password_reset`; `MemberEmailConflictError`/`MemberEmailRequiredError` → mensajes en voz de vecino sin revelar de quién es la otra cuenta. El asiento `member_self_update` se escribe INMEDIATAMENTE tras el commit, antes de avisar. Luego, SI `result.accountEmailMove` (la cuenta cambió de dirección): `accountEmailNotice.announce` (aviso `loginEmailMovedNotice` a la casilla ANTERIOR por transporte crudo sin `Notification`, y verificación `email_verification` a la nueva por `mailer.sendToMember`; mismos cupos `verificationMemberLimiter`/`verificationActorLimiter` que el botón del admin, una reserva para el par) dentro de un try que no puede convertir el guardado en un error; si `!verificationSent` devuelve `warning` en voz de socio (throttled o no pudimos mandar); asiento propio `member_self_login_email_moved` con `notifiedPrevious`/`verificationSent`/`throttled`/`failures`/`crashed`. Si `accountEmailMove` es null (cuenta ya con esa dirección) no sale ningún correo.
- El socio verifica canjeando el enlace en `/verificar/[token]` (fuera del área). Tras el cambio ingresa con la dirección nueva; la sesión vigente no se invalida (no toca `passwordChangedAt`).
- La página muestra el aviso "domicilio pendiente de constatación" mientras `addressPendingReview` (lo baja el admin desde la ficha).

## 8. Solicitudes del socio (`member_requests`)

- Tipos (`MemberRequestType`): `withdrawal` (baja por renuncia, motivo opcional ≤500) y `category_change` (`requestedCategory` ∈ `requestableCategories(collaboratorOn)`). Estados: `pending | accepted | rejected | cancelled | superseded`.
- **Servicio** `member-requests/service.ts` (`makeMemberRequests(deps)` + singleton; `db`, `electionsOngoing`, `collaboratorEnabled` inyectados):
  - `create`: lee `electionsOngoing` y `collaboratorEnabled` ANTES de abrir la transacción (banderas globales de `Configuration`); luego `requestMutex.run("request:{memberId}", () => db.$transaction(...))` — el mutex (`createKeyedMutex`, en memoria, un solo proceso) envuelve la transacción ENTERA con el conteo adentro. Relee la ficha, cuenta `memberRequest` `pending` del MISMO tipo y `fee` `pending`, y llama `canCreateRequest` (puro, `rules.ts`). Crea con `text` ya renderizado (`renderWithdrawalText` con el número del libro ABIERTO, o la frase de cambio).
  - `cancel`: `updateMany` condicional (sin mutex; la guarda es el `where`). `reject` y `markAccepted`: los llama el admin (`app/admin/solicitudes/socios/actions.ts`, `app/admin/socios/[id]/actions.ts`), con `updateMany` condicional por `status:"pending"` y `memberId`; `markAccepted` enlaza el `Movement` más nuevo del tipo. `notify.ts` manda el correo de resolución (best-effort post-commit, nunca la dirección en logs).
- **`canCreateRequest`** (orden): `status !== "active"` → error; `hasPendingOfType` → "Ya tenés una solicitud pendiente de este tipo" (UNA pendiente por TIPO, no por socio: baja y cambio pueden convivir); si `category_change`: categoría inválida/no vacía, igual a la actual, no ofrecida (`requestableCategories`: `["active","adherent","collaborator"]` y sin `collaborator` si la llave `colaborador_habilitado` no es `true`), elecciones en curso (Art. 5° ter), cuotas pendientes > 0 (REG-07). La baja no se modula por deuda. `cadet`/`honorary`/`lifetime` no se piden nunca.
- **Actions** (`solicitudes/actions.ts`): `requireMember()` pelado, `memberEditLimiter`, `parseForm` (`messageSchema` ≤500; `categorySchema` con `z.enum(ALL_REQUESTABLE_CATEGORIES)`; `cancelSchema` `requestId`), servicio, `audit("member_request_create" | "member_request_cancel")` con tipo/ids (nunca el texto), `revalidatePath("/mi/solicitudes")`.
- **Pantalla**: lista de las últimas 20; cada tarjeta con tipo, badge, fecha, texto plano `whitespace-pre-line`, aviso `superseded` ("quedó sin efecto cuando se asentó tu baja"), `decisionNote`, y `CancelRequestForm` (`window.confirm`) si `pending && canAct`. Debajo (si `canAct`) los dos formularios; con pendiente del tipo muestran un `EmptyState` en vez del form. `CategoryRequestForm` filtra la categoría actual y usa `ChoiceCard` de `app/(public)/asociate/wizard-ui`. El suspendido ve la lista pero ningún form.
- **Lo que ve el admin**: `/admin/solicitudes` pestaña "De socios" (mapa del área admin/solicitudes); aceptar pasa por el flujo con acta de `admin/socios/[id]/actions.ts` (baja o cambio de categoría) y rechazar por `rejectRequestAction`. El socio ve el estado y la nota en su lista y recibe el correo.

## 9. Documentos y recibos (rutas API)

Las tres rutas: `GET`, `requireMember({allowSuspended:true})` primero (403 + texto del error si falla; sin tocar la base), ninguna escribe auditoría (el socio mirando lo propio no es el hecho que audita `receipt_view`/`report_dni_view`).
- `/api/mi/recibos/[id]`: `parseReceiptId` (id no numérico → 404), `prisma.receipt.findUnique(RECEIPT_FILE_SELECT)`, 404 si ajeno; `loadReceiptPdf` (disco en `RECEIPTS_DIR`; si falta, regenera con `treasuryService.regenerateReceiptPdf` por `import()` dinámico; si no se puede, 404 "El archivo no está disponible"). Cabeceras de `pdfResponse` (`lib/treasury/receipt-response.ts`): `application/pdf`, `inline; filename="recibo-AAAA-NNNNN.pdf"` (número validado por regex), `Cache-Control: no-store, private`, `Vary: Cookie`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`.
- `/api/mi/documentos/[id]`: `loadInstitutionalDocFile(id)` (`lib/institutional-documents/file-load.ts`, lee de `UPLOADS_DIR/institucional/`), `institutionalDocResponse`: mismas cabeceras con CSP `INSTITUTIONAL_DOC_CSP = default-src 'none'; sandbox; frame-ancestors 'none'`. Cualquier fallo → 404 "El documento no existe". Cualquier socio logueado ve cualquier documento (no hay visibilidad por documento).
- `/api/mi/reportes/[id]/archivos/[fileId]`: `reportFileStore.read`, `reportFileResponse`; sólo imágenes re-codificadas por sharp (`mime` constante). **No encontré en `src` ningún link a esta ruta** (ni `report-card.tsx` ni el wizard): hoy existe pero ninguna pantalla del panel la usa; la cubre `tests/report-file-routes.test.ts`.
- **La CSP del route handler no llega sola** (CLAUDE.md, lección setHeader): hay entradas en `next.config.ts` por ruta y los tests (`institutional-documents-routes.test.ts`, `report-file-routes.test.ts`, `reports-headers.test.ts`) las comparan contra las constantes. Cambiar una cabecera acá exige tocar las dos puntas.

## 10. Tablas de Prisma que toca el panel

Lecturas: `Member` (+ `memberships`→`book`), `User` (`active`, `passwordChangedAt`, vía `requireMember`), `Fee` (conteos, `period`), `Payment`/`Receipt` (cuenta, recibos, regla del mes), `MpSubscription`, `Movement` (readmission), `FeeExemption` (`activeExemption`), `Configuration` (`colaborador_habilitado`, elecciones, `fee_values` vía `feeValueReader`), `Street`, `Presentation` + proceso de re-empadronamiento (tarjeta de `/mi`), `InstitutionalDocument`, `Report`/`ReportFile`, `MemberRequest`.
Escrituras del socio: `Member` (phone, domicilio, email/emailStatus/emailVerifiedAt, `addressPendingReview`, `autoDebit`), `User.email` (por `syncAccountEmail`), `ActionToken` (revocaciones por `revokeStaleMemberTokens` y `revokeForUser`; emisión de `email_verification` por `announce`), `MpSubscription` (create/update), `MemberRequest` (create/cancel), `Report` (borrador vía `reports.startDraft`), `AuditLog` (vía `audit`), `Notification` (verificación por `mailer.sendToMember`). NO escribe cuotas/pagos/recibos: eso es el webhook.
Acciones de auditoría: `payment_link_create`, `member_debit_adhesion`, `member_debit_cancel`, `member_self_update`, `member_self_login_email_moved`, `member_request_create`, `member_request_cancel`.

## 11. Pruebas

Todas bajo `tests/` (vitest; `npm test`, no corrí nada). Armado:
- **Actions con mocks de módulo**: `mi-datos-actions`, `mi-debito-actions`, `mi-solicitudes-actions`, `member-pay-action`, `reports-member-actions` mockean `@/lib/auth/require-member` (+ limiter, `@/lib/audit`, `next/headers`, `next/cache`, el servicio o `@/lib/prisma`). Verifican guardas (suspendido, límite, parseo) y el contenido del asiento (sin valores ni texto).
- **Servicios con fakes inyectados** (sin SDK ni red): `member-debit.test.ts` (375 líneas; `makeMemberDebit` con gateway/db falsos, `vi.mock` de `@/lib/prisma` y `fee-values`), `member-requests-service.test.ts` (`makeMemberRequests`), `require-member.test.ts` (`makeRequireMember` con session/lookup fakes), `mp-payment-link.test.ts` (también cubre `return-status`), `member-self-edit.test.ts`, `account-email-notice.test.ts`.
- **Puros**: `debit-adhesion.test.ts`, `member-requests-rules.test.ts`, `mi-identity.test.ts`, `mi-nav.test.ts`, `mi-suspension.test.ts`, `mi-solicitudes-tabs.test.ts`.
- **Render de servidor** (`renderToStaticMarkup`, `usePathname` mockeado): `mi-tabs.test.ts` (las dos nav, `readEdges`, `EDGE_SLACK`), `mi-documentos-screen`, `mi-reportes-screen` (llaman a la `page` async con `requireMember`/prisma mockeados), `mi-estatuto-redirect`.
- **Rutas API**: `receipt-routes.test.ts` (importa `GET` de `/api/mi/recibos`), `institutional-documents-routes.test.ts`, `report-file-routes.test.ts`.
- **De fuente** (`readFileSync`): `section-tabs.test.ts` fija que `mi-tabs.tsx` NO importe `@/lib/ui/section-tabs` y conserve `border-b-2`, y que `components/mi/solicitudes-tabs.tsx` SÍ importe el módulo y no contenga `border-b-2`, `after:bg-primary`, `variant="line"`, `min-h-12`. `institutional-documents-routes` y `report-file-routes` comparan constantes de CSP con `next.config.ts`.
- **Sin cobertura directa**: `app/mi/layout.tsx`, `app/mi/page.tsx`, `cuenta/page.tsx`, `debito/page.tsx`, `debito/cancelar/page.tsx`, `datos/page.tsx`, `solicitudes/page.tsx`, `pay-form`, `return-notice`, `adhesion-form`, `request-forms` (no hay test que los importe). Las pantallas con Prisma sólo se verifican en vivo.

## 12. Cruces y zonas de choque

- **`AccountSection`** (`components/admin/account-section.tsx`) la comparten `/mi/cuenta` y la ficha de tesorería del admin; `admin` agrega botones. Tocarla afecta las dos (mapa admin/tesorería).
- **`app/(public)/asociate/wizard-ui.tsx` (`ChoiceCard`)** y **`wizard-shared.ts` (`streetLabel`)** los importa el panel (solicitudes y datos). Cambiarlos rompe `/mi`.
- **`app/(public)/reportes/*`** (`ReportWizard`, `snapshotOf`, `LINK_TARGET`): `/mi/solicitudes/reportes/nuevo*` monta el wizard público en `mode="member"` (mapa 8). Cambiar su props/`startAction` rompe las dos pantallas del socio.
- **`lib/members/debit-adhesion.ts`** lo comparten `member-debit.ts` y la página; `memberExemptionFact` lo importa también `cuenta/actions.ts` y `mi/page.tsx`. **`activeExemption`** es la guarda de 5 caminos de cobro (mapa tesorería): el panel la usa en `/mi`, `/mi/cuenta`, la action de pago y `memberDebit.verdictFor`.
- **`feeValueReader`, `fetchMemberAccount`, `buildPeriodGrid`, `upcomingPeriods`, `coverageFloor`/`allocate`** (tesorería): la vista previa de "cuántas cuotas cubre" tiene que decir lo que el cobro imputa; no divergir.
- **MP**: `paymentLinks` (`lib/mp/payment-link.ts`, también del operador), `mpGateway` (`createPreapproval`, `getPreapproval`, `cancelPreapproval`), `subscription-status.ts` (`isCharging`, `isNotCancelled`, `canStillCharge`, `countChargeable`, `isKnownDead`: semánticas distintas a propósito), `cancel-effect.ts`, `checkout.ts`. El webhook y `reconcile` imputan lo que el panel genera (`pago:{memberId}:{n}` y `socio:{id}` en `references.ts`).
- **`memberWriter`/`syncAccountEmail`** (`lib/members/write.ts`) los usan también el modo carga y el admin: una invariante tocada ahí cambia `/mi/datos`.
- **Admin**: `/admin/solicitudes/socios` y `admin/socios/[id]/actions.ts` consumen `memberRequests`; `members/service.ts` exporta `collaboratorEnabled`/`electionsOngoing`. `members/labels.ts` (`REQUEST_*_LABELS`) lo comparten.
- **Auth**: `proxy.ts`, `auth.config.ts` (`authorized`, `authAt`), `session-freshness.ts`, `lib/members/access.ts` (alta de cuenta y rol `socio`), `app/redirigir`.
- Dos cupos compartidos en memoria: `memberPayLimiter` (pagar + adherir + cancelar + GET `?volvio=1` de débito) y `memberEditLimiter` (datos + solicitudes).

## 13. Trampas

- **El layout no protege.** Una página o action nueva DEBE llamar `requireMember` y decidir `allowSuspended` explícito. Sin él no hay barrera (el layout corre en paralelo).
- **`/api/mi/*` no pasa por el proxy.** Sólo `requireMember`; devuelve 403 (no redirect) a no autenticados.
- **Una server action se despacha por el id del encabezado, no por la URL**: esconder el botón no alcanza; cada guarda (exención, suspensión, categoría) va también en la action.
- **El `memberId` sale siempre de `requireMember`**, nunca del form (ni en pago, ni en débito, ni en solicitudes). Lo único que viaja es `preapprovalId` (`debito/cancelar`) y `requestId`, y se verifican por pertenencia en el `where`.
- **Una pestaña nueva** se agrega en `MI_TABS` (más el mapa de íconos en `mi-tabs.tsx`, tipo `MiTabIcon`); recordar el límite de ancho en <md (la tira ya se desplaza) y en ≥md (6 pestañas ya casi llenan 684px; "Débito" se acortó por eso). Actualizar `tests/mi-nav.test.ts` (que fija orden, "Débito" entre Mi cuenta y Mis datos, Documentos último).
- **Dos presentaciones en el mismo DOM**: `MiTabs` renderiza ambas navs (la oculta por CSS); los links aparecen dos veces en el HTML (los tests de `mi-tabs.test.ts` separan las dos `<nav>` con un regex).
- **No usar `section-tabs.ts` en la nav del shell** (lo falla un test), y no migrar `solicitudes-tabs.tsx` a subrayado.
- **El mutex de solicitudes es en memoria**: vale mientras PM2 corra un solo proceso (`docs/03`). La invariante "una pendiente por tipo" no tiene índice único en MariaDB.
- **`checkoutUrl`/`redirectUrl` nunca van a logs ni al asiento** (Ley 25.326); tampoco emails ni textos libres. Al agregar logs usar el código del error (`codeOf`), no el objeto.
- **Exención**: toda guarda de cobro nueva en el panel usa `activeExemption`, no un `where` propio.
- **Prisma en módulos puros**: `debit-adhesion.ts`, `member-requests/rules.ts`, `mi/*` no pueden importar `@/lib/prisma`; los servicios reciben `db` por inyección (por eso `memberExemptionFact` vive en `debit-adhesion.ts`).
- **El sondeo de `ReturnNotice` y el `syncStatus` del GET `?volvio=1` gastan cupo**; un F5 sostenido sobre `/mi/debito?volvio=1` se queda sin sincronizar (no da error).
- **`SSR_EDGES` de la tira móvil** pinta la flecha derecha antes de medir; el `useLayoutEffect` lo corrige. Verificar scroll/flechas sólo en navegador (node no puede).
- **`revalidatePath`**: las acciones de datos y solicitudes revalidan su ruta; `startDebitAction` y el pago no (redirigen afuera). Una pantalla nueva con form debe decidir.
- **Tras un cambio en `next.config.ts` hay que reiniciar el dev server** antes de medir cabeceras de las rutas `/api/mi/*`.

## 14. Diferencias docs vs. código

- **`docs/05` §7 está desactualizado en tres cosas:** (1) dice que Pagar "genera el link por los períodos seleccionados" y "queda para la fase 5B", y que Mi cuenta es "solo lectura … sin botones de cobro": el código tiene `PayForm` (cantidad `n`, no períodos elegidos) en `/mi/cuenta`; (2) dice que Solicitar baja/cambio "queda para la 5B": implementado en `/mi/solicitudes`; (3) "adherir al débito" para adherentes "queda para la 5B": implementado en `/mi/debito` (la pestaña se muestra a toda categoría que paga cuota, adherente incluida).
- **`CLAUDE.md` dice que el veredicto de adhesión tiene "cuatro guardas (categoría → suscripción cobrable → pago del mes → email)"**; el código tiene CINCO: la exención (`exempted`) va PRIMERA (`debit-adhesion.ts`).
- **Pestañas**: `docs/05` §7 enumera "Inicio, Mi cuenta, Mis datos, Documentos"; hoy son 6 (Débito condicional y Solicitudes). El `nav.ts` ya está al día.
- **`not-found.tsx`** cita `/mi/solicitudes/[id]` como llamador de `notFound()`: no existe esa ruta; el único llamador es `debito/cancelar`.
- **`/api/mi/reportes/[id]/archivos/[fileId]`** está documentado como "el socio ve los archivos de SU reporte" pero ninguna pantalla del panel lo enlaza (verificado con grep sobre `src`).
- `docs/05` §7 dice que el email "dispara la re-verificación … por el mismo circuito ActionToken"; en código sólo sale el correo si `syncAccountEmail` movió la cuenta (`accountEmailMove !== null`); si la cuenta ya tenía esa dirección no se manda nada.
- La mora de la credencial (`arrears`) usa `period < currentPeriod()`, igual que el padrón; coincide con lo documentado en el comentario.

## 15. Deuda y pendientes visibles en el código

- **Consultas duplicadas por render**: `requireMember` corre en el layout y otra vez en cada página (más la consulta de categoría del layout). Deuda ya anotada en `CLAUDE.md`.
- **Constante `MAX = 60` duplicada** en `pay-form.tsx` respecto de `MAX_LINK_FEES` (`mp/references.ts`), a propósito (el módulo del servidor arrastra el gateway); si cambia hay que tocar los dos.
- **Residual de concurrencia** en `memberDebit.start` (dos preapprovals `pending` simultáneos; el botón se deshabilita sólo del lado cliente por `pending`, el servidor no lo impide).
- `/mi/documentos`: sin visibilidad por documento ni auditoría de vistas (por diseño, documentado en la ruta).
- `app/mi/datos` muestra el DNI completo al propio socio; sin enmascarar (es su dato, anotarlo si se revisa 25.326).
- Sin tests de pantalla para layout, inicio, cuenta, débito, datos y solicitudes (sólo acciones y servicios). La verificación de esas páginas fue en vivo.
- `docs/05` §7 por actualizar (ver §14); `CLAUDE.md` dice "cuatro guardas".
- Pendiente de producto en `CLAUDE.md` que roza el área: el pase de copy que cita artículos de la reforma del estatuto (spec 2026-09-02 §9) — afecta textos de `/mi/solicitudes` ("Art. 5° ter") y el banner de suspensión ("Art. 10").
