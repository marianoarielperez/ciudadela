# Mapa 2 — Ingreso, usuarios, shell del panel y seguridad

Relevado sobre `main` @ `09f8560` (leído en código, no en docs). El mapa orienta; el código manda.

## Qué cubre

- Auth.js v5: `src/auth.ts`, `src/auth.config.ts`, `src/proxy.ts`, `src/types/next-auth.d.ts`, `src/app/api/auth/[...nextauth]/route.ts` (sólo re-exporta `handlers`), `src/app/redirigir/page.tsx`.
- `src/lib/auth/*` (guardas, frescura de sesión, contraseñas, recupero, limitadores), `src/lib/users/*`, `src/lib/tokens.ts`, `src/lib/turnstile.ts`, `src/lib/audit.ts`, `src/lib/log-safe.ts`, `src/lib/keyed-mutex.ts`, `src/lib/config.ts`, `src/lib/config-keys.ts`, `src/lib/prisma.ts`, `src/lib/cron/auth.ts`.
- Públicas de ingreso: `src/app/(public)/ingresar/{page,actions,login-form}`, `ingresar/recuperar/*`, `ingresar/restablecer/[token]/*`, `acceso/[token]/*`, `verificar/[token]/*`.
- Shell del panel: `src/app/admin/{layout,page,error,not-found}.tsx`, `src/lib/admin/*`, `src/lib/ui/section-tabs.ts`, componentes `src/components/admin/{admin-sidebar,admin-mobile-nav,admin-nav-list,nav-icons,page-header,form-message,empty-state,sign-out-button,health-panels,...}`.
- Pantallas: `src/app/admin/usuarios/**`, `src/app/admin/configuracion/*`, `src/app/admin/salud/*`. **No existe pantalla de auditoría** (ver Diferencias).
- `next.config.ts` (cabeceras/CSP; no tiene `redirects`).

## Cómo se autentica y autoriza

**Sesión.** Provider Credentials (`src/auth.ts`) → `makeVerifyCredentials(prisma)` (`src/lib/auth/verify-credentials.ts`): zod `email()` + `password.min(1)`, busca `user` por email en minúsculas, rechaza `!user || !user.active` gastando un `bcrypt.compare` contra `DUMMY_HASH` (latencia constante), devuelve `{id: String, email, name, roles[]}`. `events.signIn` sella `User.lastLoginAt` (try/catch, no tumba el login). La auditoría `login` la hace la action (es quien tiene la IP).

**JWT** (`src/auth.config.ts`): `strategy: "jwt"`, `maxAge: 8 h` = **inactividad** (Auth.js re-firma y corre `exp` en cada request que pasa por el proxy). `trustHost: true`. Callback `jwt` escribe **sólo al login** (`if (user)`): `token.id`, `token.roles`, `token.authAt = Date.now()` (ms, claim propio; NO usar `iat`, que se reescribe en cada re-firma). `session` expone `user.id`, `user.roles`, `user.authAt` (`null` si el token no lo trae). Consecuencia: **los roles del token no se refrescan nunca mientras la sesión viva**; un rol otorgado exige re-login (la pantalla de usuarios lo avisa en el banner `rol=1`).

**Roles acumulables** (`src/lib/auth/roles.ts`, puro): `isAdmin` = admin|superadmin; `isSuperadmin` = superadmin. "socio" no da acceso a `/admin`.

**Frescura** (`src/lib/auth/session-freshness.ts`): `sessionPredatesPasswordChange(authAt, passwordChangedAt)` (sin `passwordChangedAt` → vale; con él y sin `authAt` usable → cerrada; comparación exacta en ms) y `sessionExceededMaxLifetime(authAt)` con `SESSION_MAX_LIFETIME_MS = 7 días` (sin `authAt` usable → cerrada). Mensajes `STALE_SESSION_MESSAGE`, `EXPIRED_SESSION_MESSAGE`. Sellan `passwordChangedAt`: `auth/password-reset.ts:reset`, `members/access.ts:createPassword`, `users/admin-access.ts:redeemInvitation`, el seed.

**Guardas** (resuelven contra la fila viva):
- `src/lib/auth/require-admin.ts`: factory `makeRequireRole(getSession, findAccount, hasRole, msg)`. Orden: sin `session.user.id` → `anonymous`; **token sin el rol → `not_admin` sin tocar la base** (el token puede quitar, nunca dar); id no entero positivo → `anonymous`; cuenta inexistente → `not_admin`; `!active` → `disabled`; rol vivo ausente → `not_admin`; contraseña cambiada → `stale_session`; >7 días → `expired_session`. Devuelve `{ok:true, actorId}` (**sin roles**). Variantes ligadas: `requireAdmin()`, `requireSuperadmin()` (msg `SUPERADMIN_BLOCKED_MESSAGE`, habla de "configuración"), `requireSuperadminUsers()` (msg `USERS_SUPERADMIN_MESSAGE`). `import()` dinámico de `@/auth` y `@/lib/prisma` para que los tests importen el módulo. Mensajes en `ADMIN_BLOCKED` (ojo: `not_admin` dice "No tenés permiso para editar el padrón." para cualquier pantalla).
- `src/lib/auth/require-member.ts`: `requireMember({allowSuspended?})`. Busca `member` por `userId` con `user.{active,passwordChangedAt}`. Orden: anonymous → not_member → stale_session → expired_session → withdrawn → suspended (salvo `allowSuspended`, modo lectura) → disabled. **No mira el rol del token.** Devuelve `{userId, memberId, fullName, suspension}`.

**Proxy** (`src/proxy.ts`): `NextAuth(authConfig).auth` con `matcher: ["/admin/:path*", "/mi/:path*"]`; callback `authorized` decide por **roles del token**: `/admin*` exige admin|superadmin, `/mi*` exige socio; si no, redirige a `pages.signIn` (`/ingresar`). No cubre `/api/*` ni las server actions (se despachan por `Next-Action`, no por URL).

**`/redirigir`** (`src/app/redirigir/page.tsx`): por roles del token → `/admin`, `/mi` o `/`. `/ingresar` manda ahí si hay sesión. Por eso las pantallas bloqueadas con sesión **no redirigen** (bucle `/ingresar → /redirigir → /admin`): muestran pantalla de bloqueo.

**Guardas por tipo de ruta:**
| Tipo | Guarda | Dónde |
|---|---|---|
| Página `/admin/*` | proxy (token) + `requireAdmin()` en `admin/layout.tsx` (bloqueo con `SignOutButton` si `!ok`, redirect a `/ingresar` sólo si `anonymous`) + layouts de sección `socios/`, `solicitudes/`, `tesoreria/` + `requireAdmin/Superadmin*` en la mayoría de las páginas | ver Seguridad §1: hay páginas sin guarda propia |
| Página superadmin | `requireSuperadmin()` / `requireSuperadminUsers()` en la página → bloqueo con `PageHeader` + `FormMessage kind="error" box` | configuracion, salud, usuarios/** , padron-electoral, partes de reempadronamiento |
| Server action admin | la primera línea es `const actor = await requireX(); if (!actor.ok) return { error: actor.error }` | todos los `"use server"` de `src/app/admin/**` la tienen (verificado por grep) |
| Server action socio | `requireMember()` (o `{allowSuspended:true}` para leer/pagar) | `src/app/mi/**/actions.ts` |
| Server action pública | sin sesión: limitadores + Turnstile o token de un solo uso | `src/app/(public)/**/actions.ts` |
| Route handler `/api/admin/*` | `requireAdmin`/`requireSuperadmin` dentro del handler (no hay proxy) | 12 rutas, todas guardadas |
| Route handler `/api/mi/*` | `requireMember` dentro del handler; recurso ajeno → 404 | documentos, recibos, reportes/archivos |
| Cron `/api/cron/*` | `checkCronAuth(req)` (`src/lib/cron/auth.ts`): sin `CRON_SECRET` → 503; `Authorization: Bearer` distinto → 401 con `timingSafeEqual`; exige `runtime = "nodejs"` | accrual, applications, digest, reconcile, reminder |
| `/api/auth/*` | Auth.js | |

## Tokens de un solo uso

`src/lib/tokens.ts` (`makeTokens(db)`, singleton `tokens` ligado a prisma). Tabla `action_tokens`. Crudo = `randomBytes(32).toString("base64url")`, se persiste **sólo `sha256` hex** (`tokenHash` único, `CHAR(64)`); el crudo viaja una vez en el correo.
- `TOKEN_TTL`: `email_verification` 7 d, `password_invitation` 7 d, `admin_invitation` 7 d, `password_reset` 30 min.
- Titular: `memberId` (ficha), `userId` (cuenta: reset, admin_invitation) o `applicationId` (verificación del wizard ASOCIATE, Cascade).
- `peek` (valida sin consumir; **lo único permitido en un GET**, por los escáneres de enlaces), `consume` (find + `updateMany where {id, usedAt:null}`: gana exactamente uno), `ownerOf` (dueño aunque esté usado/vencido, sólo para elegir texto), `revokeForMember`, `revokeForUser` (borran sólo los `usedAt: null`; los consumidos quedan como rastro).
- **Regla de revocar al emitir**: sólo cuando quien emite está autenticado o ya probó el buzón (ficha: `sendVerificationAction`, `applyEmailVerification`; admin: `resendInvitation`). El recupero (público) **no** revoca al emitir; la invariante se recupera en el canje (`reset` → `revokeForUser(["password_reset"])`).
- Circuitos:
  - **Recupero**: `/ingresar/recuperar` → `recoverAction` → `after(() => deliver())` → `passwordReset.request(email)` (`src/lib/auth/password-reset.ts`, null si no hay cuenta activa) → `getTransport().send` crudo (no es `Notification`). Fallo: borra el token emitido y `refund` de los dos cupos. Canje: `/ingresar/restablecer/[token]` (página con `peek`) → `resetPasswordAction`: valida contraseña (`validatePassword`, mín 8) → `publicTokenLimiter.check(ip)` → `peek` → `bcrypt.hash(…, 12)` **fuera** de la tx → `passwordReset.reset` (tx: consume, revalida `active`, escribe `passwordHash` + `passwordChangedAt`, revoca resets vivos) → redirect `/ingresar?cuenta=restablecida`. Un único texto `RESET_ERRORS.dead` para inexistente/vencido/usado.
  - **Invitación de socio** y **de gestión** comparten `/acceso/[token]`: la página hace `peek(password_invitation)` y si no, `peek(admin_invitation)`; nunca muestra el nombre (`REDEEM_CARD_SELECT`, `ADMIN_REDEEM_USER_SELECT` = `{email, active}`). `createPasswordAction` decide la rama por los mismos peeks; socio → `memberAccess.createPassword` (`src/lib/members/access.ts`, fuera de esta área); gestión → `makeAdminAccess(prisma).redeemInvitation` (`src/lib/users/admin-access.ts`): consume en tx, cuenta desactivada → `AdminAccessAbort` = **rollback, el enlace se conserva**, sella `passwordChangedAt`, revoca otros `admin_invitation`.
  - **Verificación de email**: `/verificar/[token]` (peek) → `confirmEmailAction`: `publicTokenLimiter` → rama SOLICITUD (`peeked.applicationId`: tx con consume + `applicationService.verifyEmail` + propagación a la ficha si la solicitud ya está `completed` y la dirección coincide) o rama FICHA (`memberAccess.verifyEmail`). Éxito de ficha → redirect a `/acceso/{invite}` y además `invitationEmailer.sendAfterVerification` post-commit.
  - **Retome** (ASOCIATE/REEMPADRONATE): NO usa `action_tokens`; es `Application.resumeTokenHash` / `Presentation.resumeTokenHash` (sha256 vía `hashToken`), se rota con `mintResumeToken`/`commitResumeToken` (`src/lib/applications/service.ts:110-118`) recién cuando el correo salió. Detalle en el mapa de ASOCIATE/M6.

## Captcha y rate limits

**Turnstile** (`src/lib/turnstile.ts`): `verifyTurnstile(token, ip)` falla cerrado (sin secreto, sin token, red caída, `!ok` → false); manda `remoteip` salvo `unknown`. Widget `src/components/public/turnstile-widget.tsx` con `resetKey={state}` (el token es de un uso). Llamado en: `ingresar/actions.ts:80`, `ingresar/recuperar/actions.ts:157`, `asociate/actions.ts:246,459,508`, `reempadronate/actions.ts:107,538`, `reportes/actions.ts:98`. **No** va en `/acceso`, `/ingresar/restablecer`, `/verificar` (el token es la barrera). Patrón fijo: `allows()` de todos los cupos → captcha → `record()` de todos → trabajo (un captcha vencido no quema intento; un bloqueado no gasta llamada a siteverify). `next.config.ts:assertTurnstileKeys` rompe `next build` si falta `NEXT_PUBLIC_TURNSTILE_SITE_KEY` o `TURNSTILE_SECRET_KEY`.

**Limitadores** (`src/lib/auth/rate-limiter.ts`, `createRateLimiter({limit, windowMs, maxKeys=10000})`: Map en memoria, ventana deslizante, API `check` | `allows`+`record` | `refund` | `reset`). Constantes exportadas para que los tests las fijen:
| Singleton | Clave | Cupo | Uso |
|---|---|---|---|
| `loginLimiter` | `email|ip` | 5/15 min | login; `reset` al entrar bien |
| `ipLimiter` | ip | 20/15 min | login |
| `passwordResetIpLimiter` | ip | 10/h | recupero |
| `passwordResetEmailLimiter` | email normalizado | 5/h | recupero (se cuenta exista o no la cuenta) |
| `publicTokenLimiter` | ip | 30/h | POST de `/verificar`, `/acceso`, `/restablecer` |
| `verificationMemberLimiter` / `verificationActorLimiter` | memberId / actorId | 3/h, 20/h | envío de verificación/invitación desde el panel |
| `applicationStatusLimiter` | ip | 240/h | sondeo de estado ASOCIATE |
| `applicationCreateLimiter`, `resumeResendLimiter`, `resumeResendTargetLimiter`, `asociateEmailLimiter`, `asociateDniCheckLimiter` | ip / ip / DNI / email / ip | 5/h, 3/h, 3/h, 5/h, 5/15 min | ASOCIATE |
| `reregistrationLookupLimiter`, `reregistrationResendLimiter` | ip / DNI | 5/15 min, 3/h | REEMPADRONATE |
| `reportDraftLimiter`, `reportSubmitLimiter`, `reportUploadLimiter`, `reportMemberLimiter` | ip/ip/ip/memberId | 5/h, 5/h, 30/h, 5/día | Reportes |
| `memberPayLimiter`, `memberEditLimiter` | memberId | 5/min, 6/min | `/mi/cuenta`, `/mi/datos` |

**IP**: siempre `headers().get("x-real-ip") ?? "unknown"` (Nginx realip). Nunca `CF-Connecting-IP` ni `X-Forwarded-For`.

**Premisa de un solo proceso**: limitadores, `createKeyedMutex` (`src/lib/keyed-mutex.ts`: cola por clave, el rechazo no rompe la cadena) y el cliente Prisma viven en memoria. Con PM2 en cluster todo esto deja de valer en silencio. El mutex de usuarios está pinneado a `globalThis.userAdminMutex` (`src/lib/users/service.ts`) para sobrevivir al HMR.

## Auditoría

`src/lib/audit.ts`: tabla `audit_log` (`userId?`, `action` ≤64, `entity?`, `entityId?` string, `detail Json?`, `ip?`, índices `userId`, `[entity, entityId]`, `action`). `audit()` traga errores (`console.error` con la `action`); `auditStrict()` propaga. Callers reales de `auditStrict`: `socios/carga/[numero]/actions.ts`, `reempadronamiento/cierre/confirmar/actions.ts`, `lib/mp/webhook-processor.ts` (aviso de pago tardío). `detail: null` se omite (Prisma rechaza null en Json?).
- **No hay catálogo central de acciones**: son literales en cada call-site (~105 distintos; `rg 'action: "'`). El único diccionario es `AUDIT_ACTION_LABELS` (`src/lib/users/labels.ts`), para la sección Actividad de `/admin/usuarios/[id]` (acciones de cuenta: `user_*`, `role_*`, `admin_invitation_*`, `login*`, `password_reset_*`, `member_user_created`, `member_password_set`, `admin_password_set`). `/admin/salud` lee por action `webhook_rejected_signature`, `webhook_legacy_ipn`, `link_amount_mismatch`. La pausa de correos escribe `email_pause` y `email_resume` (`entity: "configuration"`, `entityId` = la clave `correo_pausado:<kind>`, `detail: { kind, from, to }`; `from` es el estado efectivo anterior, o sea el de fábrica si no había fila; un pedido que no cambia nada no escribe fila ni asiento): `setEmailPauseAction`, `src/app/admin/configuracion/actions.ts`.
- Acciones de esta área: `login`, `login_failed`, `login_blocked` (con `detail.email`), `password_reset_requested|completed|failed|send_failed|blocked`, `admin_password_set`, `member_user_created|member_password_set`, `member_email_verified`, `application_email_verified`, `user_create|update|enable|disable`, `role_grant|revoke`, `admin_invitation_sent|resent|revoked|send_failed`, `config_update` (`detail {from,to}`, una por clave cambiada), `fee_value_create`, `holiday_create|delete`, `notification_resent`, `receipt_email` (`detail.from:"health"`).
- **Qué NO se loguea**: tokens crudos ni hashes; emails en `user_update` (sólo `fields`), en los canjes, en `password_reset_*` (va `userId`), en `password_reset_blocked` scope ip; errores de SMTP van como `code`. `src/lib/log-safe.ts`: `maskEmails`, `safeMessage` (enmascara y corta a 200) — lo usan las rutas de cron; `lib/admin/health.ts` re-enmascara (`safeText` = `maskEmails` + `maskLongIds` a 8 chars).

## Shell del panel

- **Nav**: `src/lib/admin/nav.ts` `ADMIN_NAV` (grupos null/Inicio, Gestión: Solicitudes, Reempadronamiento, Socios, Tesorería, Actas; Contenido: Noticias, Actividades, Documentos; Sistema: Salud, Padrón electoral, Usuarios, Configuración — los cuatro `superadminOnly`). `navForRoles(roles)` filtra por roles del **token** (display). `isNavItemActive` (Inicio exacto, el resto `href` o `href + "/"`). Cookie `sigev_sidebar` (`parseSidebarState`). Íconos: tipo `AdminNavIcon` + mapa `NAV_ICONS` en `src/components/admin/nav-icons.ts` (agregar un ícono = tocar los dos).
- **Tarjetas**: `src/lib/admin/dashboard-cards.ts` `DASHBOARD_GROUPS`; `title` == `label` de la nav y `href` único; sin `href` = "Próximamente". `tests/dashboard-cards.test.ts` verifica la sincronía. `src/app/admin/page.tsx` resuelve el ícono por href y suma los contadores de Solicitudes (mismas 3 queries que `solicitudes/layout.tsx`).
- **Agregar una sección**: ítem en `ADMIN_NAV` + tarjeta en `DASHBOARD_GROUPS` (mismo título/href) + ícono + guarda en la página Y en cada action (+ `superadminOnly` si corresponde, que es sólo display).
- **Pestañas**: por URL (rutas propias) → `treasury-tabs.ts`, `socios-tabs.ts`, `solicitudes-tabs.ts` (estos dos con regla "prefijo más específico gana"); Radix `?tab=` → `config-tabs.ts` (5: sitio, asociate, avisos, tesoreria, feriados; `initialConfigTab` por `?cuota=1`/`?feriado=1|2`), `salud-tabs.ts` (4: tareas, infraestructura, dinero, correo; `tabForAlertHref`, `alertHrefFor`, `actCountByTab` = única fuente del punto rojo), `documentos-tabs.ts`. Clases: **siempre** de `src/lib/ui/section-tabs.ts` (`SECTION_TAB*`, `SECTION_TABS_RADIX_*` sobre `TabsList variant="section"`; la nav de `/mi` NO lo usa).
- **Componentes obligatorios**: `PageHeader`, `FormMessage` (role derivado del kind), `EmptyState` (`size="list"|"card"`), badges de `src/lib/admin/status-badges.ts` (incluye `cronStateBadgeVariant`, `backupStateBadgeVariant`, `pendingReceiptBadgeVariant`, `userRoleBadgeVariant`, `userAccountBadgeVariant`). `SELECT_CLASS` (`field-styles.ts`), `INLINE_LINK` (`link-styles.ts`), paginación `parsePage`/`paginate`/`pageHref` (`pagination.ts`).
- **Accesibilidad verificada**: skip link a `<main id="contenido" tabIndex={-1}>` (`admin/layout.tsx`), targets `min-h-11`, `aria-current="page"`, `outline-hidden` + `focus-visible:ring-*` (nunca `outline-none`), `DisabledAction` (`usuarios/[id]/disabled-action.tsx`) con `aria-label` + `aria-describedby`.
- `admin/error.tsx` y `admin/not-found.tsx` existen para no caer en los del sitio público.
- `SignOutButton` (`src/components/admin/sign-out-button.tsx`): form con server action inline `signOut({redirectTo:"/"})`; lo comparten admin y mi.

## Usuarios (`/admin/usuarios`)

Dominio en `src/lib/users/`: `service.ts` (`makeUserAdminService`, sólo factory; toda escritura bajo `userAdminMutex.run("user-roles")` + `$transaction`; `UserGuardAbort` = rollback; `USER_GUARD_MESSAGES` única fuente de textos; "nunca cero superadmins activos" se cuenta **después** de escribir y dentro de la tx; `createManagedUser` rechaza email de una ficha de socio; cambio de email revoca `admin_invitation`+`password_reset`), `query.ts` (inyecta Prisma; `ACTIVE_SUPERADMINS_WHERE` para guardas vs `SIGN_IN_READY_SUPERADMINS_WHERE` para salud — activos y con `passwordChangedAt` o `lastLoginAt`; `CHIP_WHERE` compartido entre conteo y filtro), `labels.ts` (puro: `MANAGED_ROLES`, `hasManagedRole`, `accountState` con estado `no_access`), `detail-verdict.ts` (puro, pantalla = action), `invitation.ts` (envío post-commit vía `mailer.sendToMember`, `blocked` por `ALLOWLIST_BLOCK_CODE` no se audita como fallo), `admin-access.ts`. El alta crea la cuenta con hash bcrypt de bytes aleatorios y `passwordChangedAt: null`. Actions en `src/app/admin/usuarios/actions.ts` (todas `requireSuperadminUsers`, zod con mensajes en castellano, redirect con `?invitado|guardado|rol|cuenta|invitacion=`).

## Configuración

Claves (`src/lib/config-keys.ts`, puro; re-exportado por `src/lib/config.ts`): `asociate_activo`, `contact_phone`, `contact_email`, `terms_text`, `privacy_consent_text`, `mp_plan_active_id`, `mp_plan_shared_id`, `digest_recipients`, `elecciones_en_curso`, `reempadronamiento_proceso_id`, `colaborador_habilitado`. Tabla `configuration` (`key` PK, `value Json`, `updatedBy`, `updatedAt`). **Cuatro claves más NO están en `config-keys.ts`** (28/11/2026): `correo_pausado:fee_reminder`, `…:application_payment_reminder`, `…:board_digest` y `…:report_board_alert`, que arma `emailPauseKey()` de `src/lib/email/kinds.ts` (el catálogo, módulo puro) y lee `src/lib/email/pauses.ts` (`makeEmailPauses(db)`: `isPaused` sin caché, una lectura por envío, y `list()`). Valor booleano JSON; **fila ausente o valor que no es booleano = el `pausedByDefault` del catálogo** (pausados de fábrica: los dos recordatorios); reanudar **escribe `false`**, nunca borra. Sin migración ni siembra. Nada cacheado las lee: no invalidan `CACHE_TAGS.config`.
- Lectura: `configReader.getBool` (sólo `=== true`; ausente = false), `getString` (trim, "" → null). Cacheadas con `unstable_cache` + tag `CACHE_TAGS.config` para el sitio público: `getAsociateActive`, `getCollaboratorEnabled`, `getActiveReregistration` (plazo ya formateado: el caché serializa `Date` a string), `getContactInfo`, `getLegalTexts`. **Las guardas y el panel leen directo, nunca lo cacheado.** `parseRecipients` (CSV defensivo).
- Escritores: `/admin/configuracion` `updateConfigAction` (las 9 primeras claves en una tx, sólo las que cambian, `updateTag(CACHE_TAGS.config)` antes de auditar); `/admin/padron-electoral/actions.ts` (`elecciones_en_curso`); `lib/reregistration/service.ts:380` y `close-book.ts:473` (`reempadronamiento_proceso_id`). Misma pantalla: `createFeeValueAction` (`fee_values`), `createHolidayAction`/`deleteHolidayAction` (`holidays`, fecha canónica mediodía UTC, sólo se borran futuros), y `setEmailPauseAction` (pausa o reanuda UNO de los cuatro correos: `requireSuperadmin` primero, valida el `kind` contra `isPausableEmailKind`, `upsert` con `updatedBy`, asienta `email_pause`/`email_resume` y redirige a `?tab=avisos&correo=pausado|reanudado`). Todo `requireSuperadmin`.
- **Pestaña Avisos** (28/11/2026): `page.tsx` arma las filas con `src/lib/admin/email-pause-view.ts` (puro: texto "Pausado de fábrica" / "Pausado el DD/MM/AAAA por X", próximo envío del recordatorio al último día civil del mes) y las pasa a `email-pause-grid.tsx` (cliente; cuatro `<button type="button" role="switch">` + el desplegable "Siempre activos (22)" salido de `ALWAYS_ON_EMAIL_GROUPS`; reanudar pide confirmación con un `Dialog`). **La grilla vive DENTRO del `<form>` de las 9 claves y por eso no puede tener ningún control con `name`**: `updateConfigAction` escribe sus 9 claves siempre y trata un campo ausente como vacío. `changeEmailPause` traga el error de redirección de Next (`isRedirectError`) para no remontar el formulario y perder borradores. La tira de estado (`status-strip.tsx`) tiene una sexta tarjeta "Correos pausados" ("N de 4" / "Ninguno", nunca ámbar).

## Salud (`/admin/salud`)

Página `src/app/admin/salud/page.tsx` (`requireSuperadmin`) → `fetchHealth(prisma, now)` (`src/lib/admin/health.ts`, Prisma inyectado) + `readBackupHealth(now)` (`health-backup.ts`, lee `BACKUP_DIR/LAST_OK`; estados `fresh|stale(>26 h)|missing|unreadable|unconfigured`) → `healthAlerts()` (`health-alerts.ts`, puro). Paneles en `src/components/admin/health-panels.tsx` (puros, el botón de reenvío se inyecta).
- Indicadores: `cron_runs` última por job (`CRON_EXPECTATION`: reconcile/applications 24 h, accrual/reminder 31 d, digest 7 d; `cronState` ok|errors|stale(>2× período)|hung(abierta ≥2 h)|never); `webhook_events` último recibido, con error sin procesar en 72 h; `audit_log` firmas rechazadas y IPN legacy en 24 h; `mp_unmatched_payments` open+partial y total histórico; `mp_subscriptions` → `classifyDebits` (stoppedForActive / aliveForWithdrawn); `link_amount_mismatch` (20 + total); `notifications failed` (50 + total); `configuration` de las cuatro claves de pausa → `pausedEmails` (`resolvePause` sobre el catálogo; dato, no alerta: `healthAlerts` no lo mira); `receipts` sin `emailedAt` ni `voidedAt` con estado `not_attempted|failed|no_email|sent`; `countSignInReadySuperadmins`; socios vigentes verificados sin cuenta → `classifyStuckAccess` (48 h desde emisión).
- **act** (rojo, tiene salida): cron errors/hung, backup missing, ≤1 superadmin que pueda entrar, avisos MP con error 72 h, débito vivo de dado de baja, notificaciones fallidas, recibos `failed`. **review**: cron never/stale, backup stale/unreadable/unconfigured, MP nunca avisó, firmas rechazadas, débito detenido de vigente, bandeja abierta, accesos trabados, recibos `not_attempted`. Contadores históricos (`inboxTotal`, `mismatchesEver`, `failedEver`) no alertan; `legacyIpns` no alerta; **`pausedEmails` tampoco**: la pestaña Correo muestra un renglón neutro (`PausedEmailsNotice`, no es un panel: la pantalla sigue con siete), y con algo pausado el cartel verde y el vacío de avisos fallidos dejan de decir que "no quedó ningún email sin salir" (`allClearText`). `HealthDb` ganó `configuration`; `HealthVerdict` y `FailedNoticesPanel` reciben `pausedEmails` obligatorio.
- Acciones (`salud/actions.ts`): `resendNotificationAction` (sólo recibos, por número en `payloadSummary`) y `resendReceiptAction`; al salir borran **todas** las `Notification failed` de ese recibo (`clearFailedNotices`) y `revalidatePath`.

## Cabeceras y CSP

`next.config.ts` `headers()`: global `/(.*)` → CSP (`default-src 'self'`, `script-src 'self' 'unsafe-inline'` [+`'unsafe-eval'` fuera de prod] + MP + Turnstile, `style-src 'unsafe-inline'`, `img-src 'self' data: blob:` + tiles IGN/OSM, `connect-src` + api MP, `frame-src 'self'` + MP + Turnstile, `frame-ancestors 'none'`, `base-uri`/`form-action 'self'`, `object-src 'none'`, `upgrade-insecure-requests`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (cámara/mic/geo apagados). HSTS lo pone Cloudflare. `serverActions.bodySizeLimit: "12mb"`. `allowedDevOrigins` con el host del túnel cloudflared (sólo dev).
- **Trampa**: Next copia las cabeceras de `headers()` con `setHeader` (reemplaza por clave), así que la CSP que emite un route handler NO llega salvo que haya una entrada específica **declarada después** de la global. Entradas específicas hoy: `/api/admin/solicitudes/:id/documentos/:docId` y `/api/admin/reempadronamiento/presentaciones/:id/documentos/:docId` (`… frame-ancestors 'self'` + `X-Frame-Options: SAMEORIGIN`, para el visor), `/api/mi/documentos/:id`, `/api/admin/documentos/:id` (constante `INSTITUTIONAL_DOC_CSP`), `/api/admin/reportes/:id/archivos/:fileId`, `/api/mi/reportes/:id/archivos/:fileId`, `/api/admin/reportes/:id/pdf` (`REPORT_FILE_CSP`), y `Permissions-Policy geolocation=(self)` para `/reportes/:path*` y `/mi/solicitudes/reportes/:path*`.
- Tests que sincronizan: `tests/report-file-routes.test.ts`, `tests/institutional-documents-routes.test.ts`, `tests/reports-headers.test.ts` (leen `next.config.ts` y las constantes; verifican orden después de la global). Tras tocar `next.config.ts`, reiniciar el dev server antes de medir con `curl -sI`.

## Tablas de Prisma que toca

`users` (`passwordHash` VARCHAR(60), `passwordChangedAt`, `active`, `lastLoginAt`), `roles` (superadmin|admin|socio), `user_roles` (PK compuesta, Cascade por usuario), `action_tokens` (enum `TokenPurpose`: email_verification, password_invitation, password_reset, admin_invitation), `audit_log`, `configuration` (incluye las cuatro `correo_pausado:*`), `fee_values`, `holidays`, `notifications` (salud borra `failed` de recibos), y en lectura: `cron_runs`, `webhook_events`, `mp_unmatched_payments`, `mp_subscriptions`, `members`, `receipts`, `applications`, `member_requests`, `minutes`.

## Pruebas

Vitest `environment: node`, `TZ=UTC`, `tests/**/*.test.ts`, alias `@`. Ninguna toca base real salvo `tests/integration/*` (otras áreas).
- Puros (factory con fakes inyectados, sin mocks): `require-admin`, `require-superadmin`, `require-member`, `session-freshness`, `auth-config` (corre los callbacks), `verify-credentials`, `roles`, `password`, `password-reset`, `tokens` (mockea `@/lib/prisma` vacío), `rate-limiter`, `turnstile` (fetch inyectado), `keyed-mutex`, `audit`, `config` (mockea prisma y `next/cache`), `admin-nav`, `dashboard-cards`, `dashboard-date`, `pagination`, `status-badges`, `*-tabs`, `admin-health`, `stuck-access`, `users-labels`, `users-detail-verdict`, `users-admin-access`, `users-invitation-email`; de la pausa de correos: `email-kinds` (catálogo, una plantilla por entrada, claves ≤ 64, horas atadas al crontab), `email-pauses` (lector con un Prisma falso que honra el `where`), `email-pause-view`.
- `users-service` + `fake-users-db.test.ts`: doble en memoria `tests/helpers/fake-users-db.ts` que **honra el `where`**, emula rollback y tira ante formas desconocidas.
- Actions con `vi.mock` de prisma/guardas/audit/`next/headers`/`next/navigation`: `*-actions-auth.test.ts` (patrón: rechazo sin escribir, auditar, mandar ni redirigir; uno por pantalla, p. ej. `usuarios-actions-auth`, `config-actions-auth`, `health-actions-auth`), `config-actions`, `email-pause-action` (rechaza sin superadmin sin escribir ni auditar, rechaza un `kind` fuera de los cuatro, no asienta un no-cambio, asienta `from` de fábrica), `password-recover-action`, `password-reset-action`, `acceso-action-dispatch`, `send-verification-action`, `verificar-page-dead`, `application-verify`, `member-access`, `dead-verification-copy`.
- Render: `admin-health-screen` (`renderToStaticMarkup` de `health-panels`; fija los siete paneles, el renglón de pausas y los textos del verde), `email-pause-grid` (la grilla: 4 + 22, ningún control con `name`, `changeEmailPause`), `section-tabs` (render de SolicitudesTabs/SaludTabs).
- **Pruebas de fuente que se rompen al editar**: `section-tabs.test.ts` lee `treasury-tabs`, `socios-tabs`, `solicitudes-tabs`, `mi/solicitudes-tabs`, `member-tabs`, `configuracion/config-tabs`, `salud/salud-tabs`, `documentos/documentos-tabs` y `mi-tabs.tsx`; los tres tests de CSP leen `next.config.ts`; `config-tabs` asierta los redirects textuales de `configuracion/actions.ts`; `dashboard-cards` cruza nav y tarjetas.

## Cruces con otras áreas y zonas de choque

- `src/lib/members/access.ts` (canje de socio, `applyEmailVerification`, `canRedeem`, `REDEEM_*`) y `members/service.ts:156` (la baja pone `User.active=false`) son del área socios pero deciden el acceso.
- `members/write.ts` revoca tokens al cambiar el email de la ficha; `members/card-edit.ts` `verificationTarget`; `socios/carga/[numero]/actions.ts` `sendVerificationAction` usa los limitadores de verificación.
- `rate-limiter.ts` es un archivo compartido por ASOCIATE, REEMPADRONATE, Reportes, `/mi`: todos agregan acá.
- `next.config.ts` lo tocan todas las áreas que agregan rutas de archivos.
- `config.ts`/`CACHE_TAGS.config` lo invalidan también las actions de reempadronamiento.
- `lib/admin/` contiene módulos de otras áreas (digest, reports-query/queue, presentation-queue, receipt-resend, unmatched-labels).
- `lib/email/transport` (`ALLOWLIST_BLOCK_CODE`, `getTransport`) y `mailer`.

## Trampas

- El proxy y la nav usan roles del **token**; la autorización real es `require*` contra la fila viva. Otorgar un rol no rige hasta re-login (la guarda corta primero por el token); quitarlo rige ya en guardas.
- Una server action nunca está protegida por el proxy ni por el layout: guarda en la primera línea, siempre.
- Layouts no se re-ejecutan en navegación cliente (`node_modules/next/dist/docs/01-app/02-guides/authentication.md:1348`): una página que lee datos sensibles tiene que llamar su propia guarda.
- `"use server"` sólo exporta funciones async: constantes/mensajes van en módulos aparte.
- `@/lib/prisma` tira al importarse sin `DATABASE_URL`: módulos puros inyectan el cliente; las guardas usan `import()` dinámico.
- Nunca `consume` en un GET; nunca bcrypt ni red dentro de una `$transaction`.
- Normalizar email (`toLowerCase().trim()`) antes de limitador, login y auditoría.
- `passwordChangedAt` NULL histórico (migración `20260819133654_add_password_changed_at` no rellenó): no significa "sin contraseña" en cuentas viejas.
- Texto de error único para enlace inexistente/vencido/usado y respuesta idéntica del recupero (`DONE`) exista o no la cuenta; el trabajo del recupero va en `after()`.
- Turnstile en dev: claves dummy de Cloudflare; por túnel, actualizar `DEV_TUNNEL_ORIGINS` o el login falla como "credenciales inválidas".

## Diferencias entre docs y código

1. docs/08 §Aplicación: "revocarle un rol cierran las sesiones abiertas". Código: revocar no toca `passwordChangedAt` (`users/service.ts:revokeRole`); la sesión sigue viva y el token conserva el rol; lo que corta es la guarda viva en páginas/actions guardadas. Proxy y páginas sin guarda propia siguen pasando.
2. CLAUDE.md "roles del token… puede quedar hasta 8 h desactualizado": el callback `jwt` sólo escribe roles al login y las 8 h son de inactividad deslizante; con uso continuo el token queda desactualizado hasta re-login (las guardas cortan a los 7 días por `SESSION_MAX_LIFETIME_MS`).
3. docs/08 §Auditoría: "log de auditoría solo-lectura para admin, exportable por superadmin": no existe pantalla ni export de `audit_log`; sólo los 20 últimos asientos de una cuenta en `/admin/usuarios/[id]` (superadmin).
4. `src/lib/audit.ts:38-44` dice que `auditStrict` tiene un único llamador (carga); hay tres (más `reempadronamiento/cierre/confirmar/actions.ts:148` y `mp/webhook-processor.ts:509`).
5. `src/lib/tokens.ts:20` dice que `/ingresar/recuperar` está "sin captcha hasta M3"; tiene Turnstile (`recuperar/actions.ts:157`).
6. `session-freshness.ts:15-18` lista tres caminos que sellan `passwordChangedAt`; hay un cuarto (`users/admin-access.ts:94`).
7. CLAUDE.md §Stack nombra Turnstile sólo en ASOCIATE, `/ingresar`, `/ingresar/recuperar`; también está en REEMPADRONATE (`reempadronate/actions.ts:107,538`) y Reportes paso 1 (`reportes/actions.ts:98`).
8. `src/lib/admin/config-tabs.ts` habla del "form de 8 claves"; `updateConfigAction` escribe 9.
9. docs/08 "rate limit de login (5/15 min por cuenta e IP)": además hay un techo de 20/15 min por IP sola (`ipLimiter`).

## Deuda y pendientes

- `AdminActor` no devuelve roles: `admin/layout.tsx` y `admin/page.tsx` llaman `auth()` otra vez (anotado en CLAUDE.md).
- No hay catálogo tipado de `audit_log.action`; un typo pasa sin aviso (salud lee por action literal).
- `ADMIN_BLOCKED.not_admin` = "No tenés permiso para editar el padrón." se muestra en cualquier bloqueo del panel.
- CSP de handler sin reponer (ver Seguridad §3).
- No hay pantalla de "cambiar mi contraseña" con sesión (el comentario de `session-freshness.ts` dice que al hacerla hay que re-emitir la sesión con `signIn`).

## Posibles problemas de seguridad (para revisar)

1. **Páginas del panel sin guarda propia + layout que no se re-ejecuta.** Sin `require*` en la página: `src/app/admin/page.tsx`, `actas/page.tsx`, `actas/[id]/page.tsx`, `actas/nueva/page.tsx`, `actas/[id]/editar/page.tsx`, `actividades/**/page.tsx`, `documentos/**/page.tsx`, `noticias/**/page.tsx`, `socios/page.tsx`, `socios/nuevo/page.tsx`, `socios/carga/[numero]/page.tsx`, `socios/[id]/[accion]/page.tsx` (los de `socios/` quedan bajo `socios/layout.tsx`, que sí guarda al entrar al segmento). Una cuenta desactivada o con el rol revocado conserva un JWT con rol admin: el proxy la deja pasar y, en navegación cliente dentro del panel ya cargado, `admin/layout.tsx:31` no vuelve a correr. Exposición de lectura (las actions sí están guardadas). Mitigación: guarda en cada página o en un helper de DAL.
2. **Un admin común puede desactivar la cuenta de un superadmin** declarando la baja de su ficha: `src/lib/members/service.ts:155-157` pone `User.active=false` sin mirar roles, desde `socios/[id]/actions.ts:withdrawAction` (`requireAdmin`). Si la única superadmin es socia, el sistema queda sin superadmin (documentado como riesgo en `lib/admin/health.ts:304-310` y `health-alerts.ts:114-120`; la alerta es el único aviso).
3. **CSP de route handler que no llega**: `src/lib/treasury/receipt-response.ts:83` (usado por `/api/admin/recibos/[id]` y `/api/mi/recibos/[id]`) y `src/app/api/admin/reempadronamiento/avisos/[id]/pdf/route.ts:110` emiten `default-src 'none'; sandbox`, pero `next.config.ts` no tiene entrada para esas rutas: rige la CSP global. Son PDFs generados por el servidor (riesgo bajo), pero es exactamente la trampa de `sigev-leccion-csp-setheader`.
4. **Email tipeado en `audit_log`**: `src/app/(public)/ingresar/actions.ts:67,73,91` guardan `detail: { email }` en `login_blocked` y `login_failed` (dirección de un tercero que pudo no tener cuenta), a diferencia del criterio del recupero (`recuperar/actions.ts:129-133`). Revisar contra Ley 25.326.
