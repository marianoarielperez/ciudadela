# Pausa de correos por tipo: diseño

**Fecha:** 28/11/2026 · **Estado:** aprobada por el operador el 28/11/2026 (Freno 1) ·
**Maqueta:** `docs/mockups/2026-11-28-pausa-correos.html` ·
**Sensible:** toca un cron de cobro y un archivo de `src/lib/treasury`, por el lado del
correo. Sin migración.

## 1. Qué se pide y por qué

Mariano, 28/11/2026: los socios están recibiendo correos de deuda de fin de mes que
todavía no deberían salir (el sitio está publicado pero no lanzado). Quiere una grilla
en **Configuración → Avisos** con los correos que manda el sistema y un interruptor
para pausar o reanudar, sin desplegar.

**Fecha que importa:** el próximo recordatorio de vencimiento sale el **lunes
30/11/2026 a las 10:00**. Si la función no llega desplegada, el plan B lo decide
Mariano con la coordinadora (comentar esa línea del crontab).

## 2. Decisiones de Mariano (28/11/2026)

El alcance se fue achicando a pedido suyo mientras veía la maqueta. Lo que quedó:

1. **Se pueden pausar cuatro correos y nada más**: recordatorio de vencimiento de
   cuota, recordatorio de pago a solicitudes, resumen diario a la Comisión y alerta de
   reporte nuevo a la Comisión. "Estos son los más importantes y los que tendrían que
   poder apagarse." El resto queda **siempre activo**: "si en un futuro los
   necesitamos, modificamos el código".
2. **Nacen pausados dos**, de fábrica (por código, sin sembrar ni migrar datos): el
   recordatorio de vencimiento y el recordatorio de pago a solicitudes. Los otros dos
   nacen activos.
3. **Un correo pausado no sale nunca**: no hay cola que se vacíe al reanudar.
4. **Queda contado, sin pintarse de error**: cada corrida dice cuántos quedaron
   pausados. **Sin rastro vecino por vecino y sin migración** (lo eligió al achicar el
   alcance: "Solo contadores").
5. **Interruptor al instante**, uno por fila. Reanudar pide confirmación.
6. **Recordatorio a solicitudes pausado:** la solicitud queda sin marcar. Si se reanuda
   mientras sigue viva (días 3 a 7), el recordatorio le sale.
7. **Salud:** dato neutro. Nunca rojo ni "para revisar".
8. **Grilla:** nombre, cuándo sale y a quién, estado, quién lo pausó y cuándo, y la
   fecha del próximo envío donde hay calendario. Los que no se pueden pausar figuran
   como "siempre activos", con el motivo.
9. **Lista blanca:** se anota como hallazgo y se corrigen `CLAUDE.md` y los manuales al
   cerrar (§10).

Decisiones anteriores que este alcance dejó sin efecto, para que no se busquen en el
código: el recibo y el aviso de cobro rechazado iban a nacer pausados (ahora salen como
hoy); los botones manuales iban a respetar la pausa (ningún correo pausable sale de un
botón); el rastro "No enviada (pausada)" en la ficha, el renglón en el resumen diario y
el "N no salieron" de la grilla (se cambiaron por los contadores de cada corrida); los
textos públicos que prometían el recibo (el recibo no se pausa).

## 3. Lo relevado en el código (28/11/2026, sobre `2fddbac`)

Informes completos en la carpeta de notas de la sesión
(`pausa-correos-inventario-envios.md`, `pausa-correos-cuatro-correos-cobro.md`,
`pausa-correos-salud-siembra-docs.md`). Lo que condiciona el diseño:

- **El tipo de la base no es el tipo de correo.** El recordatorio mensual
  (`treasury/reminder.ts`), el recordatorio de pago a solicitudes
  (`applications/cron.ts`) y el link de pago que manda un admin se registran los tres
  como `fee_reminder`. La pausa no puede usar ese tipo como clave: pausaría el botón
  del link.
- **Todo correo pausable pasa por `makeMailer`** (`src/lib/email/index.ts`). Los dos
  envíos que van directo al transporte (recupero de contraseña y aviso a la casilla
  vieja) no son pausables.
- **Ningún llamador lee lo que devuelve el mailer.** Todos esperan solo que no tire, y
  después cuentan `sent++` o sellan (`remindedAt`). Un mailer que devolviera "pausado"
  sin tirar quedaría registrado como enviado en un llamador no actualizado, sin que el
  compilador avise.
- **`EMAIL_ALLOWLIST` es el antecedente**: bloquea tirando un error con código propio y
  el mailer no escribe fila `failed`. `reminder.ts` y `digest.ts` lo cuentan aparte;
  `applications/cron.ts` no lo distingue y lo suma a `errors` (207 y rojo en Salud). La
  pausa no puede repetir ese hueco.
- **Salud**: una fila `failed` es rojo sin ventana de tiempo, y el resumen diario sale
  si hubo algún `failed`. Por eso la pausa no puede dejar filas `failed`. El cartel
  verde afirma "no quedó ningún email sin salir". El resumen de cada cron se pinta como
  pares clave/valor: un campo nuevo aparece solo.
- **Configuración**: `updateConfigAction` escribe sus 9 claves siempre y trata campo
  ausente como vacío. Un interruptor de pausa dentro de ese formulario se reanudaría
  solo si el campo no viajara. La pestaña Avisos vive dentro de ese `<form>`.
- **Hallazgo aparte:** los contadores de producción dicen que `EMAIL_ALLOWLIST` ya no
  bloquea nada (`fee_reminder` salió el 30/09 y el 31/10: 9 enviados, 0 bloqueados),
  aunque `CLAUDE.md` y los manuales digan que sigue puesta. Es una deducción: no se
  leyó el `.env`.

## 4. Enfoques considerados

**A. Guarda en el mailer, que tira un error con código propio (elegido).** El mailer
consulta la pausa antes de llamar al transporte; si el correo está pausado lanza
`EMAIL_PAUSED` y no escribe nada. Un llamador que nadie actualizó trata la pausa como
fallo de envío: no sella nada y, en el peor caso, cuenta un error. Nunca la registra
como enviada. Es el patrón de la allowlist, con su hueco cerrado.

**B. El mailer devuelve un resultado "pausado" sin tirar.** Descartado: falla en
silencio hacia "enviado" en cada llamador no actualizado.

**C. Chequeo en cada llamador, sin guarda central.** Descartado como única barrera: un
llamador nuevo que se olvide el chequeo manda el correo.

**La clave de la pausa sale de la plantilla**, no del llamador ni del tipo de la base:
las cuatro plantillas pausables marcan su mensaje con `pauseKind`, y el mailer lo lee
de ahí. Quien mande ese correo desde cualquier lugar queda cubierto sin declarar nada.

## 5. Diseño

### 5.1 El catálogo (`src/lib/email/kinds.ts`, módulo puro)

Única fuente de qué correos existen, cómo se llaman, si se pueden pausar y cómo nacen.
Lo leen el mailer, la grilla, la action y Salud. No importa Prisma ni Next.

**Pausables (4):**

| Clave | Nombre en la grilla | Plantilla | Cuándo sale y a quién | Nace |
|---|---|---|---|---|
| `fee_reminder` | Recordatorio de vencimiento de cuota | `feeReminderEmail` | El último día del mes a las 10:00 · socios con la cuota del mes impaga | **pausado** |
| `application_payment_reminder` | Recordatorio de pago a solicitudes | `paymentReminderEmail` | Todos los días a las 08:05, una vez por solicitud · quien dejó el pago pendiente hace 3 días | **pausado** |
| `board_digest` | Resumen diario a la Comisión | `boardDigestEmail` | Todos los días a las 07:30, si hubo novedades · destinatarios del resumen | activo |
| `report_board_alert` | Alerta de reporte nuevo a la Comisión | `reportBoardAlertEmail` | Al entrar un reporte · destinatarios del resumen | activo |

**Siempre activos (22)**, solo para mostrar en la grilla, en tres grupos con su motivo:

- *Comprobantes y avisos a vecinos y socios (9)*: recibo por mail, aviso de cobro
  rechazado, link de pago por mail, acuse de solicitud recibida, acuse de pago de
  ingreso, solicitud de alta rechazada, pedido del socio resuelto, acuse de reporte,
  aviso de reporte presentado o tratado. Motivo: "La persona los espera o alguien los
  manda a propósito."
- *Ingreso y seguridad (7)*: verificación de email, invitación al portal, restablecer
  contraseña, verificación del nuevo mail de ingreso, aviso de cambio del mail de
  ingreso, enlace para retomar la solicitud, invitación de cuenta de administración.
  Motivo: "Llevan un enlace de acceso o son un aviso de seguridad: sin ellos la persona
  no puede entrar."
- *Re-empadronamiento y bajas (6)*: convocatoria, segunda instancia, constancia, pedido
  de corrección, presentación rechazada, baja declarada. Motivo: "Notificaciones del
  Art. 5° ter: de ellas corren plazos."

Cada entrada nombra su plantilla. Una prueba recorre las funciones exportadas de
`templates.ts` y falla si alguna no figura en el catálogo: una plantilla nueva obliga a
decidir en qué fila va.

Los horarios salen del crontab (`docs/11` Parte H), que el código no fija: se escriben
en el catálogo con un comentario que lo dice. Si después de traer el `main` de la
mudanza el crontab vive en un archivo del repo, una prueba ata los dos.

### 5.2 El estado de la pausa (`src/lib/email/pauses.ts`)

Una fila de `Configuration` por correo pausable, clave `correo_pausado:<kind>`, valor
booleano JSON. Quien la escribe deja `updatedBy`; `updatedAt` es "desde cuándo".

Una sola función pura decide, y la usan todos:

- `true` → pausado. `false` → activo.
- **Fila ausente o valor que no es booleano → el `pausedByDefault` del catálogo.**
- Lo que no está entre los cuatro pausables nunca está pausado, diga lo que diga la
  base, y no se lee.

Consecuencias: no hay siembra ni migración; una base nueva de desarrollo arranca igual
que producción; reanudar **escribe `false`**, nunca borra la fila.

Lector: `makeEmailPauses(db)` con `isPaused(kind)` (una lectura por envío, sin caché:
es una guarda) y `list()` (para la grilla y para Salud). Recibe el cliente de Prisma
inyectado; no importa `@/lib/config`.

### 5.3 El mailer (`src/lib/email/index.ts`) y las plantillas

- Las cuatro plantillas pausables devuelven su mensaje con `pauseKind`. Las demás no
  cambian.
- `MailerDeps` gana `pauses` (obligatorio). En `send`, antes del transporte: si el
  mensaje trae `pauseKind` y `isPaused` dice que sí, lanza un error con
  `code = EMAIL_PAUSED_CODE`. No toca el transporte y **no escribe ninguna fila** (ni
  `failed`).
- Si la lectura de la pausa falla, el error sube tal cual: **si no se puede saber, el
  correo pausable no sale**. Los 22 siempre activos no leen la configuración.
- `pauseKind` no se pasa al transporte.
- `EMAIL_PAUSED_CODE` y el predicado `isEmailPaused(e)` viven en `kinds.ts`, no en
  `@/lib/email`: 18 pruebas reemplazan ese módulo entero y la constante llegaría
  `undefined` al código bajo prueba.

### 5.4 Qué hace cada llamador cuando el correo está pausado

Regla común: se reconoce con `isEmailPaused(e)`; no es error, no se loguea como error,
no se sella nada, y donde hay cupo se devuelve.

| Correo | Dónde | Qué cambia |
|---|---|---|
| Recordatorio de vencimiento | `treasury/reminder.ts` | Contador `paused` en el resumen; `budget.refund()`; no entra en `errors`: la corrida cierra en verde. |
| Recordatorio a solicitudes | `applications/cron.ts` | Contador `paused`; no suma a `errors`; no persiste el enlace ni sella `remindedAt`. |
| Resumen diario | `admin/digest.ts` | Contador `paused`; no suma a `failed`. |
| Alerta de reporte | `reports/notify.ts` | Misma rama que la allowlist: sigue sin loguear error ni contar fallo. |

El criterio de `ok` de las rutas de cron no cambia y no mira `paused`. La dedupe del
recordatorio mensual no se toca: como la pausa no deja fila, después de reanudar
`?force=1` lo manda (`docs/11` Parte H).

Un texto del panel le dice al operador que el recordatorio sale solo: el estado vacío
de **Deudores → Gestión manual** ("…el recordatorio les llega solo"). Con el
recordatorio pausado pasa a decir que está pausado y que hoy no le llega a nadie. La
lista en sí no cambia.

### 5.5 La pantalla: Configuración → Avisos

Ver la maqueta. La pestaña pasa a tener dos bloques:

1. **Correos que manda el sistema** (nuevo, arriba): la grilla.
2. **Avisos internos**: los destinatarios del resumen diario, como hoy.

**Grilla.** Cuatro filas con interruptor (`role="switch"`, objetivo de 44 px). Cada una
muestra el nombre, cuándo sale y a quién, el estado en texto ("Activo" o "Pausado"),
y si está pausada "Pausado de fábrica" o "Pausado el DD/MM/AAAA por Fulano". El
recordatorio de vencimiento muestra además "Próximo envío: lunes 30/11/2026 a las
10:00" y, pausado, "no va a salir" (último día civil del mes, con los helpers de
`treasury/periods`). Debajo, un desplegable **Siempre activos (22)** con los tres
grupos y su motivo, sin interruptor.

**Interacción.** Los interruptores no son campos del formulario de 9 claves: son
botones `type="button"` que llaman a una action propia. Pausar aplica al instante.
Reanudar abre una confirmación: "Desde ahora vuelve a salir. Lo que no salió mientras
estuvo pausado no se manda." Al volver, la pantalla abre en Avisos con el cartel "Envío
pausado" o "Envío reanudado".

**Action** (`setEmailPauseAction`, en `configuracion/actions.ts`): `requireSuperadmin`
primero; valida que el `kind` sea uno de los cuatro; si el estado ya es el pedido no
escribe ni audita; si cambia, hace `upsert` de la fila con `updatedBy` y asienta
`email_pause` o `email_resume` (`entity: "configuration"`, `entityId` = la clave,
`detail: { kind, from, to }`, IP). `from` es el estado efectivo anterior, o sea el de
fábrica si no había fila.

**Tira de estado.** Sexta tarjeta "Correos pausados": "2 de 4" o "Ninguno", enlazada a
Avisos. Nunca en ámbar: pausado es una decisión, no una rotura.

### 5.6 Salud (`/admin/salud`)

- **Tareas:** el resumen de cada corrida muestra `paused: N` solo, sin tocar la
  pantalla.
- **Correo:** un renglón neutro arriba del panel de avisos, solo si hay alguno pausado:
  "2 correos pausados: recordatorio de vencimiento de cuota y recordatorio de pago a
  solicitudes. Cuántos no salieron lo dice cada tarea." Con enlace a Configuración →
  Avisos. No es un panel nuevo (la pantalla tiene siete y una prueba lo fija) y no
  genera alerta `act` ni `review`.
- Con algún correo pausado, el cartel verde y el vacío del panel de avisos dejan de
  afirmar que salió todo: dicen que no hubo fallos y nombran la pausa.
- `health.ts` lee la pausa por su `db` inyectado y el catálogo puro. `HealthDb` gana
  `configuration`.

## 6. Bordes y lo que NO cambia

- **No hay migración** ni cambio en `prisma/schema.prisma`. `prisma/` queda intacto.
- **Plata:** en `src/lib/treasury` cambia solo `reminder.ts` (contador y devolución del
  cupo). En `src/lib/mp` no cambia nada. Recibos, cobro rechazado, link de pago,
  imputación y conciliación quedan como están.
- **Lo pausado no se recupera solo.** Recordatorio de vencimiento: `?force=1` después
  de reanudar. Recordatorio a solicitudes: sale solo si la solicitud sigue en su
  ventana. Resumen y alerta de reporte: no se rehacen.
- **Sin rastro por persona.** No queda fila en `notifications`. El conteo vive en el
  resumen de cada corrida (`cron_runs` y el asiento del cron). La alerta de reporte no
  pasa por un cron: pausada, no queda contada en ningún lado (aceptado).
- **El resumen diario no menciona la pausa.** Si el propio resumen está pausado, su
  corrida lo dice (`paused` = destinatarios) y cierra en verde.
- **`EMAIL_ALLOWLIST` sigue igual.** La pausa se evalúa antes; un correo activo pasa por
  la allowlist como hoy.
- **Vuelta atrás:** sin pasos de base. Las filas `correo_pausado:*` que hayan quedado
  son inofensivas para el código anterior.
- **Los legales no se pueden pausar ni a mano:** aunque alguien escriba
  `correo_pausado:reregistration_call` en la base, nada lo lee.

## 7. Pruebas (en rojo primero; las guardas, por mutación)

- **Catálogo:** son exactamente cuatro pausables y dos nacen pausados; toda plantilla
  exportada figura; las claves de configuración entran en 64 caracteres.
- **Resolución de la pausa** (pura): `true`, `false`, ausente, basura, clave que no es
  de los cuatro.
- **Mailer:** pausado no toca el transporte, no escribe ninguna fila y lanza el código;
  un mensaje sin `pauseKind` no lee la configuración; si la lectura falla no sale;
  activo manda y escribe la fila `sent` como hoy. Costura con el lector real y un
  Prisma falso que honra el `where`.
- **Plantillas:** las cuatro traen su `pauseKind`; ninguna otra lo trae.
- **Por llamador** (§5.4): `reminder` (contador, cupo devuelto, `errors` vacío),
  `applications/cron` (`remindedAt` nulo, enlace sin persistir, `errors: 0`), `digest`
  (`failed: 0`), `reports/notify` (no cuenta fallo).
- **Action:** rechaza sin superadmin sin escribir ni auditar; rechaza un `kind` que no
  es de los cuatro; no asienta un no-cambio; asienta `from` de fábrica.
- **Salud:** el renglón no genera alerta; siguen siendo siete paneles.
- **Pantalla:** la grilla renderiza 4 + 22; un guardado de las 9 claves no cambia
  ninguna pausa.
- **Mutación:** borrar la guarda del mailer y la rama de pausa de `reminder` y de
  `applications/cron`, y ver cada prueba en rojo.

## 8. Documentación

`docs/manuales/`: M1 (§12 correos, Configuración, Salud), T3 (§3 Configuration, §6
crons, §8 salud), T5 (§8.1, §9), T7 (§9 auditoría). Captura nueva con datos inventados:
la pestaña Avisos. `npm run docs:build`. `docs/mapa/` 2, 6 y 9. `docs/05` §9, `docs/11`
Parte H. `CLAUDE.md`: el patrón de la pausa y "Prioridad actual".

## 9. Operativo

- Migración: no. Variables de entorno: ninguna. Crontab: no cambia.
- Despliegue según el `docs/10` que deje la mudanza (se relee al recibir el turno).
- Comprobación en producción, en solo lectura: la grilla muestra dos pausados y dos
  activos; `configuration` no tiene ninguna clave `correo_pausado:%`. El lunes 30/11
  después de las 10:00: la corrida `reminder` cerró en verde con `sent: 0` y `paused`
  igual a los candidatos con casilla.
- No se prueba ningún envío en producción.
- El plan pone primero el núcleo (catálogo, estado, guarda y los cuatro llamadores) y
  después la pantalla y Salud. Si el tiempo no alcanzara, se avisa temprano a la
  coordinadora; no se recorta verificación.

## 10. Hallazgos

Se corrigen al cerrar:

- `CLAUDE.md`, T3, T7 y `docs/07` dicen que `EMAIL_ALLOWLIST` sigue puesta en
  producción. Pasan a decir lo que muestran los contadores: no bloquea desde al menos
  el 30/09/2026 (deducido; el `.env` no se leyó).
- `docs/mapa/6` atribuye `loginEmail*` a `members/access.ts`; el emisor es
  `members/account-email-notice.ts`.

Quedan anotados para la coordinadora, sin tocar:

- `applications/cron.ts` cuenta un bloqueo de allowlist como error (207).
- `NOTIFICATION_TYPE_LABELS.board_digest` dice "Resumen para la cartelera" y es el
  resumen a la Comisión.
- El rojo de avisos fallidos de Salud no tiene ventana de tiempo.

## 11. Fuera de alcance

- Pausar cualquiera de los 22 siempre activos (decisión 1).
- Cola de envíos o reenvío en lote al reanudar (decisión 3).
- Rastro por persona, migración y conteo de retenidos en la grilla (decisión 4).

## 12. Archivos que toca (para auditar el `git diff --stat`)

Nuevos: `src/lib/email/kinds.ts`, `src/lib/email/pauses.ts`, el componente de la grilla
en `src/app/admin/configuracion/`, sus pruebas, la maqueta.

Cambian: `src/lib/email/{index,templates}.ts`; `src/lib/treasury/reminder.ts`;
`src/lib/applications/cron.ts` (y su ruta, por el valor por defecto del resumen);
`src/lib/admin/{digest,health,config-tabs}.ts`; `src/lib/reports/notify.ts`;
`src/components/admin/health-panels.tsx`;
`src/app/admin/configuracion/{page,actions,config-form,status-strip}`;
`src/app/admin/tesoreria/deudores/gestion-manual/{page,sheet}.tsx`; pruebas;
documentación.

En `src/lib/treasury`: **solo** `reminder.ts`. En `src/lib/mp` y en `prisma/`: nada.

## 13. Criterios de aceptación

1. Con la base tal como está hoy, sin ninguna fila de pausa, el recordatorio de
   vencimiento y el recordatorio de pago a solicitudes no salen, sus corridas cierran
   en verde y dicen cuántos quedaron pausados.
2. Todos los demás correos salen como hoy.
3. Pausar y reanudar desde la grilla tiene efecto en el envío siguiente, sin desplegar
   ni reiniciar, y queda en auditoría con quién y cuándo.
4. Ninguno de los 22 siempre activos se puede pausar, ni por la pantalla ni escribiendo
   la clave a mano en la base.
5. Salud no muestra rojo ni pendientes por una pausa.
6. `git diff --stat` contra `main`: en `src/lib/treasury` solo `reminder.ts`; vacío en
   `src/lib/mp` y en `prisma/`.
7. Lint, tipos, pruebas, integración y build en verde, con el conteo de pruebas
   comparado contra `main`.

## 14. Revisión independiente (28/11/2026)

Un revisor leyó contra el código la primera versión, de 13 correos pausables y con
migración. Sus hallazgos de fondo (la vuelta atrás rompía por el enum nuevo; el panel
de recibos de Salud se llenaba; el texto de ASOCIATE mentía tras reanudar) quedaron sin
objeto al achicar el alcance. De esa revisión sobreviven dos cosas: el texto de Gestión
manual (§5.4) y el orden de las tareas (§9).
