# Pausa de correos por tipo: diseño

**Fecha:** 28/11/2026 · **Estado:** pendiente de aprobación del operador (Freno 1) ·
**Maqueta:** `docs/mockups/2026-11-28-pausa-correos.html` ·
**Sensible:** toca el lado del correo de `src/lib/treasury` y `src/lib/mp`, crons de
cobro y una migración.

## 1. Qué se pide y por qué

Mariano, 28/11/2026: los socios están recibiendo correos de deuda y de fin de mes que
todavía no deberían salir (el sitio está publicado pero no lanzado). Quiere una grilla
en **Configuración → Avisos** con los correos que manda el sistema y un interruptor por
cada uno, para pausar o reanudar sin desplegar.

**Fecha que importa:** el próximo recordatorio de vencimiento sale el **lunes
30/11/2026 a las 10:00**. Si la función no llega desplegada, el plan B lo decide
Mariano con la coordinadora (comentar esa línea del crontab).

## 2. Decisiones de Mariano (28/11/2026, por `AskUserQuestion`)

Con la coordinadora, antes de abrir esta sesión:

1. En la grilla van los correos automáticos y los avisos. Los de **ingreso** y los
   **legales** del re-empadronamiento y las bajas no se pueden pausar: figuran como
   "siempre activos", con el motivo.
2. Un correo pausado **no sale nunca**: no hay cola que se vacíe al reanudar. Queda
   **contado**, sin pintarse como error.
3. Al desplegar nacen pausados cuatro: recordatorio de vencimiento, recibo por mail,
   aviso de cobro rechazado y recordatorio de pago a solicitudes. El resto nace activo.

En esta sesión:

4. **Botones:** pausado es pausado. También quedan pausados los envíos que dispara una
   persona ("Reenviar por email", la casilla del efectivo, el link de pago por mail).
   El botón dice que está pausado y dónde se reanuda.
5. **Rastro:** cada correo retenido deja una línea "No enviada (pausada)" en las
   notificaciones del socio o de la solicitud. Pide una migración chica.
6. **Arranque:** los cuatro nacen pausados **de fábrica** (por código). No se siembra
   ni se migra ningún dato.
7. **Interruptor:** cada fila aplica al instante. Reanudar pide confirmación.
8. **Grises:** son pausables (y nacen activos) la solicitud de alta rechazada, el
   pedido del socio resuelto y el link de pago por mail. **Todo el re-empadronamiento
   queda siempre activo**, incluidas la constancia y el pedido de corrección.
9. **Recordatorio a solicitudes pausado:** la solicitud queda sin marcar. Si se reanuda
   mientras sigue viva (días 3 a 7), el recordatorio le sale.
10. **Resumen diario:** menciona los retenidos como dato cuando sale por otra novedad.
    Los retenidos solos no lo disparan.
11. **Salud:** dato neutro en la pestaña Correo. Nunca rojo ni "para revisar". Los
    recibos retenidos figuran como "pausado".
12. **Grilla:** completa, sin histórico de enviados: nombre, cuándo sale y a quién,
    estado, cuántos no salieron, quién lo pausó y cuándo, y la fecha del próximo envío
    donde hay calendario.
13. **Plata:** autorizado tocar el lado del correo de cuatro archivos:
    `treasury/reminder.ts`, `treasury/receipt-email.ts`, `treasury/receipt-notice.ts` y
    `mp/webhook-processor.ts`. Nada más en esas dos carpetas.
14. **Lista blanca:** se anota como hallazgo y se corrigen `CLAUDE.md` y los manuales al
    cerrar (§10).
15. **Promesas en pantalla:** los dos textos que le prometen al vecino el recibo por
    correo dicen la verdad según la pausa. Para los demás correos prometidos en
    pantalla, la grilla lo advierte y los textos públicos no se tocan.

## 3. Lo relevado en el código (28/11/2026, sobre `2fddbac`)

Informes completos en la carpeta de notas de la sesión
(`pausa-correos-inventario-envios.md`, `pausa-correos-cuatro-correos-cobro.md`,
`pausa-correos-salud-siembra-docs.md`). Lo que condiciona el diseño:

- **El tipo de la base no es el tipo de correo.** `NotificationType` agrupa plantillas
  distintas: `fee_reminder` lo escriben el recordatorio mensual, el recordatorio de pago
  a solicitudes y el link de pago que manda un admin; `application_result` son tres
  correos; `generic` son dos. La grilla necesita un catálogo propio, por plantilla.
- **Hay 31 puntos de envío.** 29 pasan por `makeMailer` (`src/lib/email/index.ts`). Dos
  van directo al transporte: el recupero de contraseña y el aviso a la casilla vieja
  cuando cambia el mail de ingreso. Los dos son de seguridad y quedan siempre activos.
- **Ningún llamador lee lo que devuelve el mailer.** Todos esperan solo que no tire, y
  después sellan (`emailedAt`, `remindedAt`, `notified: true`, la fecha fehaciente de
  la baja). Un mailer que devolviera "pausado" sin tirar quedaría registrado como
  enviado en todo llamador que no se actualice, sin que el compilador avise.
- **`EMAIL_ALLOWLIST` es el antecedente**: bloquea tirando un error con código propio y
  el mailer no escribe fila `failed`. Pero solo 9 llamadores reconocen ese código;
  `noticeRejection` lo asienta como `outcome: "error"`, el cron de solicitudes lo cuenta
  en `errors` (207 y rojo en Salud) y el recibo no devuelve el cupo. La pausa no puede
  repetir esos huecos.
- **Tres filtros cuentan como "avisado" todo lo que no sea `failed`**:
  `treasury/reminder.ts` (la dedupe del mes), `reregistration/withdrawals.ts` (el texto
  del correo de baja) y la pantalla del lote de bajas. Los dos últimos son de tipos que
  quedan siempre activos; el primero hay que corregirlo.
- **Salud**: una fila `failed` es rojo sin ventana de tiempo; un recibo sin fila queda
  como "sin ningún intento de envío" (para revisar); el cartel verde afirma "no quedó
  ningún email sin salir"; el resumen diario sale si hubo algún `failed`.
- **Configuración**: `updateConfigAction` escribe sus 9 claves siempre y trata campo
  ausente como vacío. Un interruptor de pausa dentro de ese formulario se reanudaría
  solo si el campo no viajara. La pestaña Avisos vive dentro de ese `<form>`.
- **Hallazgo aparte:** los contadores de producción dicen que `EMAIL_ALLOWLIST` ya no
  bloquea nada (`fee_reminder` salió el 30/09 y el 31/10: 9 enviados, 0 bloqueados),
  aunque `CLAUDE.md` y los manuales digan que sigue puesta. Es una deducción: no se
  leyó el `.env`.

## 4. Enfoques considerados

**A. Guarda en el mailer, que tira un error con código propio (elegido).** El mailer
consulta la pausa antes de llamar al transporte; si el correo está pausado deja la
fila "pausada" y lanza `EMAIL_PAUSED`. Un llamador que nadie actualizó trata la pausa
como fallo de envío: no sella nada y, en el peor caso, muestra un error. Nunca la
registra como enviada. Es el patrón de la allowlist, con sus huecos cerrados.

**B. El mailer devuelve un resultado "pausado" sin tirar.** Descartado: falla en
silencio hacia "enviado" (sella `emailedAt`, `remindedAt`, la fecha fehaciente de una
baja) en cada llamador no actualizado.

**C. Chequeo en cada llamador, sin guarda central.** Descartado como única barrera: un
llamador nuevo que se olvide el chequeo manda el correo. No hay un punto único que
garantice la pausa.

**La clave de la pausa** sale de la **plantilla**, no del llamador ni del tipo de la
base: cada función de `templates.ts` devuelve su `kind`, y el mensaje lo lleva hasta el
mailer. Así los 29 llamadores no cambian para declarar qué correo mandan, y los que
eligen plantilla en tiempo de ejecución (`portalInvite`) quedan bien solos.

## 5. Diseño

### 5.1 El catálogo (`src/lib/email/kinds.ts`, módulo puro)

Única fuente de qué correos existen, cómo se llaman, a qué grupo pertenecen, si se
pueden pausar y cómo nacen. Lo leen el mailer, la grilla, la action, Salud y el resumen.
No importa Prisma ni Next.

Por cada correo: `label`, `group`, `when` (cuándo sale), `to` (a quién), `pausable`,
`pausedByDefault`, `alwaysOnReason` (si no es pausable), `promisedOnSite` (si alguna
pantalla le dice al vecino que le va a llegar) y `schedule` (solo los que tienen
calendario).

| Clave | Nombre en la grilla | Plantilla | Pausable | Nace |
|---|---|---|---|---|
| `fee_reminder` | Recordatorio de vencimiento de cuota | `feeReminderEmail` | sí | **pausado** |
| `receipt` | Recibo por mail | `receiptEmail` | sí | **pausado** |
| `payment_rejected` | Aviso de cobro rechazado | `paymentRejectedEmail` | sí | **pausado** |
| `application_payment_reminder` | Recordatorio de pago a solicitudes | `paymentReminderEmail` | sí | **pausado** |
| `payment_link` | Link de pago por mail | `paymentLinkEmail` | sí | activo |
| `application_received` | Acuse de solicitud recibida | `applicationReceivedEmail` | sí | activo |
| `application_accepted` | Acuse de pago de ingreso | `applicationAcceptedEmail` | sí | activo |
| `application_rejected` | Solicitud de alta rechazada | `applicationRejectedEmail` | sí | activo |
| `member_request_decided` | Pedido del socio resuelto | `memberRequestDecided` | sí | activo |
| `report_received` | Acuse de reporte | `reportReceivedEmail` | sí | activo |
| `report_filed` | Aviso de reporte presentado o tratado | `reportFiledEmail` | sí | activo |
| `report_board_alert` | Alerta de reporte nuevo a la Comisión | `reportBoardAlertEmail` | sí | activo |
| `board_digest` | Resumen diario a la Comisión | `boardDigestEmail` | sí | activo |
| `email_verification` | Verificación de email | `verificationEmail` | no | — |
| `portal_invitation` | Invitación al portal | `invitationEmail` | no | — |
| `password_reset` | Restablecer contraseña | `passwordResetEmail` | no | — |
| `login_email_verification` | Verificación del nuevo mail de ingreso | `loginEmailVerification` | no | — |
| `login_email_moved` | Aviso de cambio del mail de ingreso | `loginEmailMovedNotice` | no | — |
| `application_resume_link` | Enlace para retomar la solicitud | `applicationResumeEmail` | no | — |
| `admin_invitation` | Invitación de cuenta de administración | `adminInvitationEmail` | no | — |
| `reregistration_call` | Convocatoria al re-empadronamiento | `reregistrationCallEmail` | no | — |
| `reregistration_second` | Segunda instancia del re-empadronamiento | `reregistrationSecondEmail` | no | — |
| `presentation_received` | Constancia de re-empadronamiento | `presentationReceivedEmail` | no | — |
| `presentation_observed` | Pedido de corrección del re-empadronamiento | `presentationObservedEmail` | no | — |
| `presentation_rejected` | Presentación rechazada | `presentationRejectedEmail` | no | — |
| `withdrawal_declared` | Baja declarada | `withdrawalDeclaredEmail` | no | — |

13 pausables y 13 siempre activos. Motivos de "siempre activo", dos textos:
*ingreso y seguridad* ("Lleva un enlace de acceso o es un aviso de seguridad: sin él la
persona no puede entrar") y *re-empadronamiento y bajas* ("Notificación del Art. 5° ter:
de ella corren plazos").

Grupos de la grilla, en este orden: Cobranza (5), Altas (3), Pedidos de socios (1),
Reportes (3), Comisión (1); y, aparte, Siempre activos (13).

`promisedOnSite` es verdadero para `receipt`, `application_accepted`,
`application_rejected`, `report_received` y `report_filed`.

Los horarios de `when` salen del crontab (`docs/11` Parte H), que el código no fija: se
escriben en el catálogo con un comentario que lo dice. Si después de traer el `main` de
la mudanza el crontab vive en un archivo del repo, una prueba ata los dos.

### 5.2 El estado de la pausa

Una fila de `Configuration` por correo pausable, clave `correo_pausado:<kind>`, valor
booleano JSON. Quien la escribe deja `updatedBy`; `updatedAt` es "desde cuándo".

Una sola función pura decide, y la usan todos:

- `true` → pausado. `false` → activo.
- **Fila ausente o valor que no es booleano → el `pausedByDefault` del catálogo.** Los
  cuatro de cobranza quedan pausados; el resto, activo.
- Un correo no pausable nunca está pausado, diga lo que diga la base, y no se lee.

Consecuencias: no hay siembra ni migración de datos; una base nueva de desarrollo
arranca igual que producción; reanudar **escribe `false`**, nunca borra la fila.

Lector: `makeEmailPauses(db)` con `isPaused(kind)` (una lectura por envío, sin caché: es
una guarda) y `list()` (una consulta por prefijo, para la grilla y para Salud). Recibe
el cliente de Prisma inyectado; no importa `@/lib/config`.

### 5.3 El mailer (`src/lib/email/index.ts`)

- Las plantillas devuelven `{ kind, subject, text, html }`. `send` saca el `kind` del
  mensaje y no lo pasa al transporte.
- `MailerDeps` gana `pauses` (obligatorio). Antes de llamar al transporte:
  1. `isPaused(kind)`. Si la lectura falla, el error sube tal cual: **si no se puede
     saber, el correo pausable no sale**.
  2. Si está pausado: escribe una fila `Notification` con `status: "paused"` y lanza un
     error con `code = EMAIL_PAUSED_CODE`. No toca el transporte.
- La fila pausada lleva los mismos datos que una enviada (`memberId`, `applicationId`,
  `reportId`, `type`, `payloadSummary`, `period`) más `kind`. **No se repite**: si ya
  hay una fila `paused` con el mismo `kind`, destinatario, `payloadSummary` y `period`,
  no escribe otra. Así el recordatorio a una solicitud, que se reintenta cuatro días
  seguidos, o los dos eventos que MP manda por un mismo cobro rechazado, cuentan una
  vez. Si la escritura de la fila falla, se loguea el código y se lanza igual la pausa.
- Todas las filas nuevas (`sent`, `failed`, `paused`) llevan `kind`.
- El bloqueo de pausa **no** escribe fila `failed`, igual que la allowlist.
- `EMAIL_PAUSED_CODE` y el predicado `isEmailPaused(e)` viven en `kinds.ts`, no en
  `@/lib/email`: 18 pruebas reemplazan ese módulo entero y la constante llegaría
  `undefined` al código bajo prueba.
- Los dos envíos que van directo al transporte sacan el `kind` antes de enviar, y el
  transporte de Brevo arma el mensaje con sus campos explícitos.

### 5.4 La base (una migración, sin datos)

```sql
ALTER TABLE `notifications`
  MODIFY `status` ENUM('sent','delivered','bounced','posted_board','completed_board','failed','paused') NOT NULL,
  ADD COLUMN `kind` VARCHAR(48) NULL;
```

`paused` va al final del enum (se guarda por índice). `kind` queda nulo en las filas
viejas: no se rellena. La tabla es chica; no hace falta índice nuevo (ya hay uno por
`status`). El SQL definitivo lo genera `prisma migrate dev` y se revisa a mano.

### 5.5 Qué hace cada llamador cuando el correo está pausado

Regla común: se reconoce con `isEmailPaused(e)`; no se cuenta como error, no se loguea
como error, no se sella nada, y donde hay cupo se devuelve.

| Correo | Dónde | Qué cambia |
|---|---|---|
| Recordatorio de vencimiento | `treasury/reminder.ts` | Contador `paused` en el resumen; `budget.refund()`; no entra en `errors` (la corrida cierra en verde). La dedupe pasa a excluir también `paused`: después de reanudar, `?force=1` lo manda. |
| Recibo | `treasury/receipt-email.ts` | Resultado nuevo `{ sent: false, reason: "paused" }`, sin `console.error`. No sella `emailedAt`. |
| Recibo, cartel | `treasury/receipt-notice.ts` | `ReceiptEmailOutcome` gana `"paused"` y su cartel: "Recibo emitido. No se envió por email: el envío de recibos está pausado." |
| Recibo, cobro por MP | `mp/webhook-processor.ts` (`emailReceipt`) | Devuelve el cupo y asienta `emailed: "paused"`. |
| Cobro rechazado | `mp/webhook-processor.ts` (`noticeRejection`) | `RejectionNotice` gana `"paused"`; el asiento dice `outcome: "paused"`, `notified: false`. |
| Acuse de pago de ingreso | `mp/webhook-processor.ts` (`applyEntry`) | Pausado, no escribe el asiento `application_accepted_email_failed`. |
| Recibo, pantallas | `tesoreria/recibos/[id]/actions.ts`, `tesoreria/sin-conciliar/[id]/page.tsx`, `tesoreria/suscripciones/.../vincular/actions.ts`, `lib/admin/receipt-resend.ts` | Mensaje propio: "El envío de recibos por mail está pausado. Se reanuda en Configuración → Avisos." En vincular, además, devuelve el cupo. |
| Recordatorio a solicitudes | `applications/cron.ts` | Contador `paused`; no suma a `errors`; no persiste el enlace ni sella `remindedAt`. |
| Link de pago | `admin/socios/[id]/link/actions.ts` | "El envío de links de pago por mail está pausado. El link sigue siendo válido: copialo y mandalo por otro medio." |
| Acuse de solicitud, solicitud rechazada | `(public)/asociate/actions.ts`, `admin/solicitudes/actions.ts` | Sin log de error. La acción sigue como hoy. |
| Pedido del socio resuelto | `members/member-requests/notify.ts` | Sin log de error. |
| Reportes (tres) | `reports/notify.ts` | Misma rama que la allowlist. |
| Resumen diario | `admin/digest.ts` | Contador `paused`; no suma a `failed`. |

Los resúmenes de los tres crons (`reminder`, `applications`, `digest`) ganan el campo
`paused`. El criterio de `ok` de cada ruta no cambia y no lo mira.

### 5.6 La pantalla: Configuración → Avisos

Ver la maqueta. La pestaña pasa a tener dos bloques:

1. **Correos que manda el sistema** (nuevo, arriba): la grilla.
2. **Avisos internos**: los destinatarios del resumen diario, como hoy.

**Grilla.** Una lista por grupo. Cada fila de un correo pausable muestra:

- el interruptor (`role="switch"`, objetivo de 44 px) y el nombre;
- cuándo sale y a quién;
- el estado en texto: "Activo" o "Pausado";
- si está pausado: "N no salieron" y "Pausado de fábrica" o "Pausado el DD/MM/AAAA por
  Fulano";
- si tiene calendario: "Próximo envío: lunes 30/11/2026 a las 10:00" y, pausado, "no va
  a salir";
- si `promisedOnSite`: "El sitio le dice al vecino que este correo le va a llegar".

"N no salieron" cuenta las filas `paused` de ese `kind` desde que está pausado (desde
`updatedAt` si alguien lo pausó; todas si es de fábrica).

Debajo, **Siempre activos (13)**: sin interruptor, con el motivo de cada grupo.

El "próximo envío" se calcula solo para el recordatorio de vencimiento (último día
civil del mes, con los helpers de `treasury/periods`). El resto dice su cadencia.

**Interacción.** Los interruptores no son campos del formulario de 9 claves: son
botones `type="button"` que llaman a una action propia. Pausar aplica al instante.
Reanudar abre una confirmación: "Desde ahora vuelve a salir. Los N que no salieron
mientras estuvo pausado no se mandan." Pausar un correo con `promisedOnSite` también
confirma, con la advertencia. Al volver, la pantalla abre en Avisos con el cartel
"Envío pausado" o "Envío reanudado".

**Action** (`setEmailPauseAction`, en `configuracion/actions.ts`): `requireSuperadmin`
primero; valida que el `kind` exista y sea pausable; si el estado ya es el pedido no
escribe ni audita; si cambia, hace `upsert` de la fila con `updatedBy` y asienta
`email_pause` o `email_resume` (`entity: "configuration"`, `entityId` = la clave,
`detail: { kind, from, to }`, IP). `from` es el estado efectivo anterior, o sea el de
fábrica si no había fila.

**Tira de estado.** Sexta tarjeta "Correos pausados": "4 de 13" o "Ninguno", enlazada
a Avisos. Nunca en ámbar: pausado es una decisión, no una rotura.

### 5.7 Salud (`/admin/salud`, pestaña Correo)

- Un renglón neutro arriba del panel de avisos: "4 correos pausados · 12 no salieron en
  los últimos 30 días", con enlace a Configuración → Avisos. No es un panel nuevo (la
  pantalla tiene siete y una prueba lo fija) y no genera alerta `act` ni `review`. Es
  la familia de `legacyIpns`: dato con ventana, sin alarma.
- El panel de recibos gana el estado `paused` ("Pausado: no se envió"). Esos recibos
  dejan de sumar a "N recibos quedaron sin ningún intento de envío". Su botón Reenviar
  sigue y responde con el mensaje de pausa.
- Con algún correo pausado, el cartel verde y el vacío del panel de avisos dejan de
  afirmar que salió todo: dicen que no hubo fallos y nombran la pausa.
- `health.ts` lee la pausa por su `db` inyectado y el catálogo puro. `HealthDb` gana
  `configuration`.

### 5.8 Resumen diario a la Comisión

`collect()` cuenta las filas `paused` del día anterior. Si el resumen sale, lleva el
renglón "Correos que no salieron por estar pausados: N". **No entra en `hasNews`**: es
la única excepción a "renglón nuevo ⇒ novedad nueva", y queda escrita en el comentario
y fijada por una prueba.

### 5.9 Ficha del socio y de la solicitud

Las listas de notificaciones muestran la fila con el estado "No enviada (pausada)".
`NOTIFICATION_STATUS_LABELS` es un `Record` exhaustivo: el compilador obliga.

### 5.10 Los dos textos que prometen el recibo

- `/mi/cuenta` (`pay-form.tsx`): con el recibo pausado dice "Cuando el pago se acredite,
  el recibo aparece acá." La página es dinámica y le pasa el dato al formulario.
- ASOCIATE, estado "Tu solicitud quedó completa" (`application-status.tsx`): con el
  recibo pausado dice "La cuota de ingreso quedó registrada. El recibo te lo entregamos
  en la sede."

En los dos, el dato se lee **fresco** (página dinámica o la respuesta de la action que
informa el estado), nunca de un render cacheado. `/asociate` se revalida cada hora: ahí
el dato tiene que viajar con el estado de la solicitud, no con la página.

## 6. Bordes y lo que NO cambia

- **No se toca** el cobro, la imputación, la numeración ni el PDF de recibos. En
  `src/lib/treasury` y `src/lib/mp` cambian solo los cuatro archivos del punto 13, en
  el lado del correo. `mp/reconcile.ts` no cambia: su resumen no cuenta correos y los
  retenidos quedan en `notifications`.
- **Legales siempre activos.** Los filtros de lista negra de `withdrawals.ts` y de la
  pantalla del lote de bajas no se tocan: sus tipos no pueden tener filas `paused`
  porque el mailer nunca pausa un correo no pausable. Una prueba lo fija.
- **Un correo pausado no se recupera solo.** Recibos: se reenvían de a uno desde su
  pantalla o desde Salud. Recordatorio de vencimiento: `?force=1` después de reanudar
  (`docs/11` Parte H). Acuse de pago de ingreso y avisos de reportes: no tienen reenvío.
- **`EMAIL_ALLOWLIST` sigue igual.** La pausa se evalúa antes; si un correo está activo,
  la allowlist lo filtra como hoy.
- **El PDF del recibo se lee antes de que el mailer rechace.** Es trabajo de más,
  inocuo, y evita una segunda guarda en tesorería.
- **Entre la migración y el reinicio** corre el código viejo contra el enum nuevo: es
  compatible (columna y valor nuevos, nadie los lee todavía).
- **Vuelta atrás:** el código viejo no conoce el estado `paused`. Si se vuelve atrás
  con filas `paused` ya escritas, la ficha las muestra sin etiqueta. No rompe nada.
- La lista de la ficha trae las últimas 20 notificaciones: las pausadas ocupan lugar.
  Con la regla de no repetir es marginal.

## 7. Pruebas (en rojo primero; las guardas, por mutación)

- **Catálogo:** cada plantilla exportada tiene su `kind` y cada `kind` su plantilla; los
  cuatro de fábrica son exactamente esos; los 13 no pausables lo son; las claves de
  configuración entran en 64 caracteres.
- **Resolución de la pausa** (pura): `true`, `false`, ausente, basura, no pausable.
- **Mailer:** pausado no toca el transporte, escribe una fila `paused` con `kind` y
  lanza el código; no repite la fila; no escribe `failed`; un no pausable no lee la
  configuración; si la lectura falla no sale; activo guarda `kind` en la fila `sent`.
  Costura con el lector real y un Prisma falso que honra el `where`.
- **Por llamador** (§5.5): la pausa no es error, no sella, devuelve cupo. En particular
  `reminder` (contador, corrida en verde, dedupe que deja pasar `?force=1` tras
  reanudar), `receipt-email` (`reason: "paused"`, `emailedAt` intacto), `webhook`
  (`emailed: "paused"`, `outcome: "paused"`, sin `_failed`), `applications/cron`
  (`remindedAt` nulo, enlace sin persistir, `errors: 0`), `digest`.
- **Action:** rechaza sin superadmin sin escribir ni auditar; rechaza un `kind`
  inexistente o no pausable; no asienta un no-cambio; asienta `from` de fábrica.
- **Salud:** el renglón no genera alerta; el recibo `paused` no suma a "sin intento";
  siguen siendo siete paneles.
- **Resumen:** el renglón aparece; los pausados solos no son novedad.
- **Pantalla:** la grilla renderiza los 13 + 13; el interruptor no es un campo del
  formulario (un guardado de las 9 claves no cambia ninguna pausa).
- **Mutación:** borrar la guarda del mailer, la rama de pausa de `reminder` y la
  exclusión de `paused` en la dedupe, y ver cada prueba en rojo.

## 8. Documentación

`docs/manuales/`: M1 (§12 correos, Configuración, Salud, Efectivo), T3 (§3
Configuration, §6 crons, §8 salud), T4 (§3.9, §4 enums), T5 (§8.1, §9), T7 (§9
auditoría). Capturas nuevas con datos inventados: la pestaña Avisos y Salud → Correo.
`npm run docs:build`. `docs/mapa/` 2, 6 y 9. `docs/04` (Notificacion), `docs/05` §9,
`docs/11` Parte H. `CLAUDE.md`: patrones de la pausa y "Prioridad actual".

## 9. Operativo

- Migración: sí, una, sin datos. Variables de entorno: ninguna. Crontab: no cambia.
- Despliegue según el `docs/10` que deje la mudanza (se relee al recibir el turno).
- Comprobación en producción, en solo lectura: la grilla muestra los cuatro pausados;
  `configuration` no tiene ninguna clave `correo_pausado:%`; la migración figura
  aplicada. El lunes 30/11 después de las 10:00: la corrida `reminder` cerró en verde
  con `sent: 0` y `paused` igual a los candidatos con casilla.
- No se prueba ningún envío en producción.

## 10. Hallazgos que se corrigen al cerrar

- `CLAUDE.md`, T3, T7 y `docs/07` dicen que `EMAIL_ALLOWLIST` sigue puesta en
  producción. Pasan a decir lo que muestran los contadores: no bloquea desde al menos
  el 30/09/2026 (deducido; el `.env` no se leyó).
- `docs/mapa/6` atribuye `loginEmail*` a `members/access.ts`; el emisor es
  `members/account-email-notice.ts`.
- `NOTIFICATION_TYPE_LABELS.board_digest` dice "Resumen para la cartelera" y es el
  resumen a la Comisión. Se corrige la etiqueta.

## 11. Fuera de alcance

- Pasar los textos públicos de Reportes y ASOCIATE a leer la pausa (decisión 15).
- Cola de envíos o reenvío en lote al reanudar (decisión 2).
- Columna "enviados en los últimos 30 días" y relleno de `kind` en filas viejas.
- Arreglar que el rojo de avisos fallidos de Salud no tenga ventana (deuda anterior).
- Reembolsos perdidos y demás puntos de "posibles bugs de plata" del mapa 6.

## 12. Archivos que toca (para auditar el `git diff --stat`)

Nuevos: `src/lib/email/kinds.ts`, `src/lib/email/pauses.ts`, la migración, el
componente de la grilla en `src/app/admin/configuracion/`, sus pruebas, la maqueta.

Cambian: `prisma/schema.prisma`; `src/lib/email/{index,templates,transport}.ts`;
`src/lib/treasury/{reminder,receipt-email,receipt-notice}.ts`;
`src/lib/mp/webhook-processor.ts`; `src/lib/applications/cron.ts`;
`src/lib/admin/{digest,health,health-alerts,receipt-resend,config-tabs}.ts`;
`src/lib/members/labels.ts`; `src/lib/members/member-requests/notify.ts`;
`src/lib/reports/notify.ts`; `src/lib/members/account-email-notice.ts`;
`src/components/admin/health-panels.tsx`;
`src/app/admin/configuracion/{page,actions,config-form,status-strip}.tsx|ts`;
`src/app/admin/tesoreria/recibos/[id]/actions.ts`,
`.../sin-conciliar/[id]/page.tsx`, `.../suscripciones/[preapprovalId]/vincular/actions.ts`
(y su página si muestra el contador); `src/app/admin/socios/[id]/link/actions.ts`;
`src/app/admin/solicitudes/actions.ts`; `src/app/(public)/asociate/actions.ts` y
`application-status.tsx`; `src/app/(public)/ingresar/recuperar/actions.ts`;
`src/app/mi/cuenta/{page,pay-form}.tsx`; las rutas de cron solo si su valor por
defecto necesita el campo nuevo; pruebas; documentación.

En `src/lib/treasury` y `src/lib/mp`: **solo** los cuatro archivos de la decisión 13.

## 13. Criterios de aceptación

1. Con la base recién migrada y sin ninguna fila de pausa, los cuatro correos de
   cobranza no salen por ningún camino (cron, webhook, conciliación, botones), y cada
   intento deja una fila "pausada" y ningún error.
2. El resto de los correos sale como hoy.
3. Pausar y reanudar desde la grilla tiene efecto en el envío siguiente, sin desplegar
   ni reiniciar, y queda en auditoría con quién y cuándo.
4. Ningún correo de ingreso ni del re-empadronamiento se puede pausar, ni por la
   pantalla ni escribiendo la clave a mano en la base.
5. Salud no muestra rojo ni pendientes por una pausa, y dice cuántos no salieron.
6. Las corridas de `reminder`, `applications` y `digest` con correos pausados cierran
   en verde y dicen cuántos quedaron pausados.
7. Los dos textos del recibo dicen la verdad con el recibo pausado y con el recibo
   activo.
8. `git diff --stat` contra `main`: en `src/lib/treasury` y `src/lib/mp`, solo los
   cuatro archivos autorizados.
9. Lint, tipos, pruebas, integración y build en verde, con el conteo de pruebas
   comparado contra `main`.
