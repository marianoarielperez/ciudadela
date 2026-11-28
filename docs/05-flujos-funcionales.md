# 05 — Flujos funcionales

## 1. Sitio público

### Home
- **Hero**: `assets/hero-nuevo.jpg` (foto aérea del barrio) con overlay sutil en el tercio
  inferior para legibilidad, logo, nombre de la asociación y los dos botones:
  **ASOCIATE** y **REEMPADRONATE**.
  - `asociate_activo=false` o proceso de re-empadronamiento activo → ASOCIATE se
    muestra deshabilitado con banner: "Las asociaciones están suspendidas
    temporalmente durante el proceso de re-empadronamiento (hasta el DD/MM)".
  - REEMPADRONATE solo visible/activo si hay proceso en 1ª o 2ª instancia.
- **Cartelera digital**: últimas noticias publicadas (tarjetas con imagen, título,
  fecha; detalle en `/noticias/[slug]`).
- **Ubicación** (`/ubicacion`): mapa embebido de la sede (OpenStreetMap) +
  dirección + contacto (teléfono y email desde `Configuracion`).
- **Estatuto**: NO tiene página pública. Por decisión del 19/08/2026 se difiere al
  panel del socio (Módulo 5), como PDF servido detrás de autenticación.
- Footer: datos legales, "Sistema SIGeV", acceso al login (`/ingresar`).

Navegación pública: **Inicio · Noticias · Actividades · Ubicación** (más
"Ingresar", que en el celular vive dentro del menú colapsable).

Diseño: mobile-first (el público entra desde el celular), color primario #2E9BDF,
tipografía simple, accesible (población de todas las edades).

### Actividades (`/actividades`) — Módulo 2

Calendario semanal de los **cuatro espacios** de la sede (Salón Histórico, Salón
Vidriado, Cocina y Aulas) con selector de año — solo se listan los años que
tienen actividades visibles. La grilla se lee por día: **de lunes a sábado** (la
vecinal no abre los domingos), y en cada día las actividades ordenadas por hora
con su nombre, horario y espacio. En el escritorio son seis columnas, la semana
de un vistazo, con el día de hoy marcado; en el celular es un selector de día
—uno por vez— que abre en el día de hoy, o en lunes si se entra un domingo.

La carga es desde `/admin/actividades` (nombre, espacio, días de la semana,
horario, año, visible en el sitio público sí/no). El alta se rechaza cuando el
espacio ya no tiene lugar en esa franja, y eso depende de su **capacidad**:
Salón Histórico, Salón Vidriado y Cocina son un ambiente único y admiten **una**
actividad por vez, así que el rechazo nombra a la que ya estaba; Aulas son
**tres** aulas físicas sin identificar y admiten tres actividades en simultáneo,
así que recién la cuarta se rechaza, informando la franja horaria ocupada en
lugar de una actividad.

## 2. ASOCIATE (wizard público)

Precondición: `asociate_activo=true` y sin re-empadronamiento en curso. La rama
"En otro barrio" (colaborador) exige además `colaborador_habilitado=true`
(spec 2026-09-02).
Aceptación de términos + consentimiento de datos personales (textos en
`Configuracion`, **texto plano** editable por el superadmin) y **Turnstile
validado server-side en los pasos 1 y 4** — el 1 consulta el padrón con un DNI
suelto y el 4 es el que escribe en la base. Los pasos 2 y 3 no tocan la base;
los 5 y 6 ya operan sobre una solicitud creada y se autentican con el token de
retome.

**Arquitectura**: `/asociate` es una sola ruta con un componente cliente de 6
pasos. El paso 4 crea la `Application` y devuelve el **token de retome** (crudo
solo en el cliente; en la base vive su sha256). Un refresh antes del paso 4
pierde el progreso — son tres pantallas cortas, se aceptó a cambio de no escribir
filas basura. A partir del paso 4, `/asociate/retomar/[token]` rehidrata la
solicitud en el paso que corresponda; ese mismo enlace es el `back_url` del
checkout de MP y el que viaja en el email de recordatorio de pago.

**Paso 1 — Tu DNI** (chequeo temprano, spec 2026-08-27)
- Campo DNI + Turnstile. La action (`checkDniAction`) corre el orden de guardas
  de siempre —interruptor → proceso de re-empadronamiento → cupo (`allows`) →
  captcha → zod → cobro (`record`) → padrón— con un **limitador propio de
  5 intentos / 15 min por IP** (`asociateDniCheckLimiter`), separado del cupo
  de creación. **No audita** (misma doctrina que el lookup de REEMPADRONATE:
  un asiento por intento registraría qué DNI consultó cada IP).
- Los insumos y el juez son LOS MISMOS del envío del paso 4:
  `loadEligibilityInputs` + `checkEligibility`. El paso 1 es una cortesía de
  UX; la guarda real sigue en el POST del paso 4.
- Veredictos (la prosa la escribe la pantalla; el server manda códigos):
  - **DNI desconocido o ex-socio habilitado** → continúa al paso 2, y los dos
    casos son **indistinguibles**: que exista una ficha no se le dice a un
    visitante anónimo; el `memberId` se re-resuelve al crear.
  - **Vigente o suspendido** → "Ya estás asociado/a" con el **nombre
    enmascarado** ("N***** C.", la misma `maskedName` de REEMPADRONATE) y
    botón al panel de socio (`/ingresar`).
  - **Solicitud viva** → el reenvío del enlace de retome, ahí mismo.
  - **Deuda viva** → nombre enmascarado + **cantidad de cuotas pendientes**
    (sin pesos; decisión del operador, 27/08/2026) + "acercate a la sede".
  - **Expulsión ASENTADA como motivo** → texto propio, con todas las letras:
    "La ficha registra la expulsión de la asociación, ratificada por asamblea.
    Conforme al estatuto, un socio expulsado no puede reingresar." (decisión de
    Mariano, 27/08/2026, que revirtió para este único caso la
    indistinguibilidad del 20/08). Sólo el MOTIVO registrado lo habilita.
  - **Fallecimiento / anulación / `reentryBlocked` sin motivo asentado** → el
    literal genérico de sede de siempre, indistinguibles entre sí (el flag
    puede venir sucio del import: nunca se afirma una expulsión que la ficha
    no registra).
  - **Rechazo < 6 meses** → la fecha a partir de la cual puede reintentar.
- Superado el chequeo, el DNI queda **fijo**: viaja en el rastro de respuestas
  ("Cambiar" vuelve al paso 1 y re-verifica) y el paso 4 ya no tiene campo DNI
  (viaja como hidden).

**Paso 2 — ¿Dónde vivís?**
- Opción A: "En el Barrio Ciudadela" → buscador de calle con autocompletado sobre
  la tabla Calle (matchea `nombre_normalizado` y también `orden_carga` numérico;
  ej.: "hernandez", "Hernández", "1906" encuentran "Hernandez , Jose"). + campo altura.
- Opción B: "En otro barrio" → calle y barrio a mano (texto libre). Con la llave
  `colaborador_habilitado` apagada la tarjeta se muestra **deshabilitada** (radio
  nativo `disabled`) con el texto "Por ahora, la asociación en línea es sólo para
  quienes viven en el Barrio Ciudadela.", el mismo que devuelve
  `createApplicationAction` a un POST armado a mano (`categoryOfferedOnWeb`,
  que compone REG-01 con la llave; `categoryAllowedForResidence` queda intacta
  para el panel). La atenuación va por la superficie y el control, nunca por el
  texto: la línea del motivo es el único aviso que recibe el vecino y se queda a
  contraste pleno.

**Paso 3 — Categoría**
- Si Ciudadela: elegir **ACTIVO** ($X/mes obligatoria, voz y voto, puede ocupar cargos)
  o **ADHERENTE** (cuota voluntaria de $Y, voz sin voto en asambleas, vota en elecciones).
  Los montos se leen de los **dos** Planes de MP (caché de 24 h): "SOCIO ACTIVO"
  y "SOCIO ADHERENTE/COLABORADOR", que adherentes y colaboradores comparten. Si
  la API de MP no responde y no hay caché, el paso muestra un error y **no deja
  avanzar**: nunca se inventa un monto. Si eligió Adherente,
  sub-elección: "¿Querés adherir al débito automático de la cuota voluntaria?" Sí/No.
  Si el usuario adherente marca que SÍ va a pagar, mostrar aviso suave: "Sabías que
  por el mismo valor de compromiso podés ser socio ACTIVO con voz y voto? Podés
  cambiar tu elección acá." (no bloquear).
- Si otro barrio: única opción **COLABORADOR** ($Y/mes obligatoria). Aviso de que
  deberá acreditar vinculación con el barrio (inmueble, familiar residente, o
  comercio/actividad en la zona). Sólo alcanzable con
  `colaborador_habilitado=true`.

**Paso 4 — Tus datos**
- Nombre y apellido, fecha de nacimiento (validar 18+), estado civil,
  nacionalidad, ocupación, teléfono, email (con confirmación de tipeo). El **DNI
  no se vuelve a pedir**: quedó fijado en el paso 1 y viaja como campo oculto.
- Orden de las guardas al enviar: **interruptor de ASOCIATE → consulta del cupo
  → Turnstile → zod → consumo del cupo → bloqueos por DNI → creación**.
  - El **interruptor** (`asociate_activo`) se revalida en la server action, no
    sólo al renderizar la página: la pestaña que quedó abierta cuando la CD lo
    apagó, y un POST armado a mano, no vuelven a pasar por el render. Se lee
    **directo** contra `Configuration`, sin la caché de las páginas públicas: es
    una guarda de autorización y un valor viejo dejaría entrar solicitudes con
    las asociaciones ya cerradas. Va primero de todo por claridad, no por
    ahorro: la consulta del cupo es una lectura en memoria que no cobra nada
    (el cobro es el `record` posterior), así que ponerla antes o después no
    cambia lo que gasta nadie.

    **Ojo, el interruptor no frena lo ya empezado.** Suspende las altas
    NUEVAS. Una solicitud creada antes del apagado sigue su curso hasta
    vencer (7 días): puede subir documentos, y si es de las que van con
    débito, `startPaymentAction` va a crear igual la suscripción en MP y a
    cobrar la cuota de ingreso, que no es reembolsable. Es deliberado —el
    vecino que ya empezó tiene derecho a terminar— pero significa que apagar
    ASOCIATE no corta los cobros de inmediato: la cola se vacía sola en una
    semana. Si hace falta un corte inmediato (por ejemplo al abrir un
    re-empadronamiento), hay que rechazar a mano las solicitudes vivas desde
    la bandeja.
  - El **rate limit por IP (5/h) es de dos fases**: primero se *consulta* si
    queda cupo (sin gastarlo) y recién después del captcha y de zod se *consume*
    el intento. La separación es deliberada: así un captcha vencido —la ficha
    de Turnstile dura 5 minutos y el paso 4 puede llevar más— y los errores de
    tipeo (son ~16 campos y el formulario reporta uno por vez) no le queman al
    vecino los 5 intentos de la hora. El intento se cobra justo antes de la
    primera consulta al padrón, que es lo único que hay que racionar en este paso.
  - Validar la forma (zod) antes de consultar el padrón no debilita el
    anti-enumeración: la validez de FORMATO no depende del padrón (es zod sobre
    el POST, sin consulta), cada intento sigue costando un captcha resuelto —el
    token de Turnstile es de un solo uso— y todo lo que toca el padrón sigue
    detrás del captcha y del cupo ya consumido.
- La creación corre dentro de una transacción que revalida la invariante **"una
  sola solicitud viva por DNI"** (MySQL no tiene índices parciales).

**Bloqueos por DNI del paso 4** (regla pura y testeada, en este orden — desde el
paso "Tu DNI" es la SEGUNDA línea de defensa: el chequeo temprano ya mostró estos
mismos veredictos, pero un POST armado a mano no pasa por él):

| Condición | Qué ve el vecino |
|---|---|
| Ya tiene una solicitud viva con ese DNI | "Ya tenés una solicitud en trámite" + botón para reenviarse el enlace de retome **al email de aquella solicitud**, que nunca se muestra en pantalla |
| Socio `vigente` o `suspendido` | "Ya estás asociado/a a la vecinal" (al suspendido no se le revela la suspensión) |
| Baja por **expulsión asentada como motivo** (REG-04) | "La ficha registra la expulsión de la asociación, ratificada por asamblea. Conforme al estatuto, un socio expulsado no puede reingresar." (decisión de Mariano, 27/08/2026) |
| `reentryBlocked` **sin** la expulsión asentada | El mensaje genérico de sede: el flag puede venir sucio del import (`fix-withdrawal-reasons` pendiente) y nunca se afirma una expulsión que la ficha no registra como motivo |
| Baja por **fallecimiento** o **anulación por duplicado** | El **mismo** mensaje genérico de sede (decisión de Mariano, 20/08/2026): un DNI vivo contra una ficha de fallecido es error de datos o suplantación, y la ficha anulada tiene su gemela real en el padrón. Ninguna de las dos cosas se discute por un formulario web |
| **Deuda viva** en la cuenta corriente: una o más cuotas pendientes (REG-16) | "Tenés una deuda pendiente con tesorería. Acercate a la sede vecinal para regularizarla." |
| Rechazo de menos de 6 meses, sobre la ficha o sobre una solicitud anterior (REG-05) | "No podés presentar una nueva solicitud por el momento" + la fecha exacta a partir de la cual puede reintentar |
| Cualquier otra baja sin deuda viva (renuncia, mudanza, no re-empadronado, **y también el cesante por mora que ya saldó**) | **Continúa**: la solicitud guarda el `memberId` y el asiento será un **reingreso** sobre la ficha original, no un socio duplicado (REG-25) |
| DNI desconocido | Continúa (alta común) |

Los mensajes de "sede" genéricos no distinguen fallecimiento, anulación ni el
flag suelto entre sí. La **expulsión asentada es la única baja que se nombra**
(decisión de Mariano, 27/08/2026): quien golpea el formulario con DNIs ajenos
puede saber que ese socio fue expulsado, y ése es el costo aceptado a cambio de
que el propio expulsado no descubra la verdad recién en la sede.

**Cambio de la fase 4A (decisión del cliente, 22/08/2026):** lo que bloquea por
deuda es la **cuenta corriente viva**, no la marca histórica `debtAtWithdrawal` del
Libro 1. El motivo de baja `cesantia_mora` **dejó de bloquear por sí solo**: REG-16
dice que saldar la totalidad habilita el reingreso, así que el cesante que paga en
la sede queda habilitado solo, sin que nadie tenga que bajar un flag.

**Paso 5 — Documentación**
- Upload obligatorio: DNI frente y dorso (foto/imagen). Opcional/according: hasta 2
  anexos (factura de servicios a su nombre, certificado, boleta de inmueble…).
  Para Colaborador, al menos 1 anexo de vinculación es obligatorio.
- JPG, PNG, WebP o PDF, máximo 10 MB por archivo, validados por **magic bytes**
  (no por extensión). Se guardan en `UPLOADS_DIR/applications/{id}/` con nombre
  UUID.

**Paso 6 — Pago / envío**
- Ramas con débito (Activo, Colaborador, Adherente-con-débito):
  - Pantalla informativa ANTES de ir a MP: "El primer débito corresponde a la
    **cuota de ingreso** (equivale a un mes de cuota). **No es reembolsable**,
    cualquiera sea el resultado de tu solicitud. Luego se debitará la cuota mensual."
  - Se crea la suscripción por API (`/preapproval` con `external_reference` =
    solicitud, ver doc 06) y se redirige al checkout de MP para autorizar.
  - Al volver + webhook de autorización y primer pago OK → estado
    `approved_pending_minute` → pantalla y email: "¡Bienvenido/a! Tu solicitud fue
    **aceptada**. El alta formal se asentará en la próxima reunión de la Comisión
    Directiva y ahí quedará registrada tu fecha de ingreso."
    La aceptación llega **siempre por webhook**, nunca por el retorno del
    checkout: el `back_url` solo dice "estamos confirmando tu pago" y sondea el
    estado.
  - Abandono del checkout: la solicitud queda `pending_payment`; el cron manda
    **un** recordatorio con el enlace de retome y a los 7 días expira (§10).
- Rama sin débito (Adherente que no adhiere):
  - Envío directo → `pending_board` → email "Tu solicitud fue recibida y será
    tratada por la Comisión Directiva".

**Cuándo sale cada correo** (desvío acordado respecto de la versión original de
este documento): el **email de verificación del domicilio electrónico es
inmediato**, al crear la solicitud en el paso 4 (REG-08). La **invitación a crear
la contraseña NO se manda al aceptar sino al asentar en acta**, porque una cuenta
de acceso (`User`) no puede existir sin ficha de socio (`Member`): antes del
asiento no hay a qué colgarla. Ver §3.

## 3. Panel admin — Solicitudes (`/admin/solicitudes`)

Bandeja con filtros por estado y búsqueda por nombre/DNI, paginada a 50 como el
padrón. Badge **"Reingreso"** mientras la solicitud está viva y matcheó una ficha
existente (después del asiento el campo `memberId` lo tienen todas, así que deja
de ser señal: la distinción real la resuelve el detalle mirando el Movimiento).

Detalle `/admin/solicitudes/[id]`: todos los datos, estado de la suscripción MP,
visor de documentos e historial de auditoría. Los documentos se sirven por
`GET /api/admin/solicitudes/[id]/documentos/[docId]` con `requireAdmin`,
`Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff` y un
asiento de auditoría **por cada visualización** (Ley 25.326, `docs/08`).

Acciones:
- **Asentar en acta** (para `approved_pending_minute` y para aprobar `pending_board`):
  selección múltiple de solicitudes → elegir/crear Acta (tipo CD, número, fecha) →
  se crean Socio + Membresía (número siguiente del libro abierto) + Movimiento alta
  con `fecha_ingreso` = fecha del acta. Soporta alta masiva (N solicitudes, 1 acta),
  con el patrón anti-acta-huérfana del padrón: si el lote entero falla, el acta
  recién creada se descarta. Al asentar: se completa `MpSubscription.memberId`, la
  solicitud pasa a `completed`, se copia el domicilio declarado a la ficha
  (y a la cuenta de acceso, si tenía) y **recién ahí sale la invitación de
  acceso**, solo si el email quedó verificado.
- **Reingreso** (la solicitud traía `memberId`): no se crea socio nuevo. Se
  reactiva la ficha con la categoría solicitada, `fecha_ingreso` **intacta**
  (REG-11), Movimiento `reingreso` y reapertura de la cuenta de acceso si la
  tenía.
  **Domicilio electrónico**: si la ficha ya tenía **esa misma dirección** en
  estado `verificado`, la verificación **se conserva** aunque la solicitud nueva
  venga sin verificar (decisión de Mariano, confirmada el 20/08/2026). El
  domicilio electrónico ya estaba acreditado ante la vecinal (Art. 5° ter) y
  degradarlo a `declarado` por no volver a hacer clic dejaría al reingresante sin
  invitación al portal sin ningún motivo. Si la dirección **cambió**, manda la de
  la solicitud y hay que verificarla de nuevo.
- **Recategorizar**: cambia la categoría de la solicitud; si tiene suscripción MP
  y el monto de la categoría nueva difiere, actualiza la suscripción por API
  **antes** de tocar la fila local (si MP falla, la acción se corta entera) y
  sincroniza el `planId`.
  **No bloquea por residencia**: la Comisión puede apartarse del criterio de los
  Art. 5 y 5 bis —el caso caro es "vive fuera del barrio → activo", que da voto y
  elegibilidad—, pero no en silencio. La pantalla muestra el domicilio declarado y
  advierte antes de guardar, y la auditoría queda con `residenceMismatch`, para
  que el acta pueda reflejar que se decidió a sabiendas.
- **Rechazar**: exige acta y deja constancia (REG-13); si hubo cuota de ingreso
  debitada, se retiene (REG-12.b, y el email de rechazo lo dice) y se cancela la
  suscripción en MP por API — si la cancelación falla, la pantalla lo avisa para
  hacerlo a mano. El bloqueo de 6 meses (REG-05) sale de `rechazo_hasta` sobre la
  ficha cuando hay socio, y de la fecha de decisión de la propia solicitud
  rechazada cuando no lo hay.
- **Solicitud revivida por un pago tardío**: cuando un pago aprobado llega después
  del vencimiento, la solicitud vuelve a `approved_pending_minute` (ver `docs/06`
  §4) y queda **marcada**: aviso en el detalle y, cuando la suscripción figura
  cancelada, badge rojo **"Sin débito"** en la bandeja. Al expirar, el cron
  canceló la suscripción, así que hay que rehacerla a mano antes de asentar el
  alta: el sistema no la re-crea solo.

**Resumen para el acta** (`/admin/solicitudes/resumen?mes=YYYY-MM`): pantalla
imprimible + export Excel, con **tres** listas (no dos):

1. **Aceptadas pendientes de asiento** — todas las vivas, **sin filtrar por mes**.
2. **Pendientes de decisión de la CD** — ídem, todas las vivas.
3. **Asentadas en el mes** — estas sí filtradas, por la fecha real del asiento.

Las dos primeras van sin filtro a propósito: una solicitud aceptada no tiene
fecha de aceptación (no hay columna, y `updatedAt` se mueve con cualquier
escritura), y filtrarlas por mes escondería a la que entró en julio y todavía
espera acta — justo la que no hay que olvidar. El "mes" se calcula en hora
**argentina**, no UTC: a las 22:30 del 31/08 en Comodoro ya es septiembre en UTC
y el operador vería un acta vacía.

## 4. Panel admin — Socios (Libro)

- Listado del libro abierto: número, nombre, DNI, categoría, estado, email
  (con su estado de verificación), deuda (cuotas pendientes), débito automático sí/no.
  Filtros y búsqueda. Export Excel.
- Ficha de socio, en cuatro pestañas (`?tab=`): **Ficha** (datos personales),
  **Cuenta corriente** (ver §5.1), **Historial** (movimientos con sus actas y
  notificaciones cursadas) y **Acceso** (cuenta del socio, verificación de email).
  El encabezado —nombre, badges de categoría, estado y deuda viva, y las acciones
  societarias— es común a las cuatro.
- **Modo carga de fichas** (crítico para el arranque): edición rápida de los 160
  vigentes importados, con todos los campos en una pantalla, guardado con Ctrl+S /
  botón, y navegación "anterior / siguiente por número de socio". Al cargar un email:
  botón "enviar verificación + invitación de acceso".
- Acciones con acta: baja (motivo del catálogo), cambio de categoría, reingreso
  (si es cesante por mora, muestra deuda calculada a valor vigente, REG-16),
  suspensión (desde/hasta).
  Desde la fase 4A, **el cambio de categoría está bloqueado si el socio tiene
  cuotas pendientes** (REG-07), y el conteo se hace dentro de la misma transacción
  que el cambio. Y toda baja marca la deuda al momento de la baja si había cuotas
  pendientes, sea cesantía por mora, renuncia o mudanza.
- Export **Padrón electoral** (REG-31): parámetro fecha de elección → Excel/PDF.

## 5. Panel admin — Tesorería

`/admin/tesoreria` no tiene pantalla propia: redirige a la primera pestaña. Las
pestañas son **rutas**, no un componente de pestañas — así el filtro queda en la
URL, el botón atrás funciona y `aria-current` sale solo. El encabezado
("Tesorería") lo pone el layout de la sección; ninguna pestaña escribe el suyo.

**Implementadas (fase 4A)**

- **Deudores** (`/admin/tesoreria/deudores`) — la pantalla más grave del sistema:
  acá se expulsa gente. Lista los socios vigentes y suspendidos con cuotas
  pendientes, ordenados por deuda: N°, socio (link a su cuenta corriente),
  categoría, cuotas, deuda a valor vigente, último pago y situación
  ("Al día" / "1 cuota" / "En mora" / "Cesantía posible"). Filtros por nombre o DNI
  y por situación.
  Sólo las filas de **≥ 4 cuotas** (REG-15) tienen casilla que tildar; si no hay
  ninguna, la columna de selección ni siquiera existe. Se elige un acta y se pide
  "Declarar cesantía", y entonces aparece un **paso de confirmación con los nombres
  a la vista** (socios elegidos + cuotas adeudadas + acta) antes de ejecutar
  —decisión del cliente, 22/08/2026—; los datos de ese panel se resuelven en el
  servidor, así que un payload adulterado no puede mostrar un nombre y expulsar a
  otro. "Volver sin declarar" conserva la selección y el acta.
  Cada declaración deja baja con motivo `cesantia_mora`, fecha del acta, cuenta de
  acceso apagada, movimiento en el historial, la marca de deuda al momento de la
  baja y asiento de auditoría.
- **Efectivo** (`/admin/tesoreria/efectivo`) — buscar al socio por número, apellido
  o DNI → elegir concepto (**Cuotas sociales** / Aporte voluntario / Aporte
  extraordinario). **Los conceptos disponibles dependen de la categoría**
  (`cashConceptsFor`): sólo **activo y colaborador** —los que devengan cuota
  obligatoria— ven "Cuotas sociales"; el **adherente** ve aporte voluntario y
  extraordinario (su cuota es voluntaria, Art. 5), y **honorario, vitalicio y
  cadete** sólo aporte extraordinario. No es un detalle menor: de los 160 socios
  vigentes, 124 son adherentes, así que en la mayoría de las pantallas de cobro
  "Cuotas sociales" **no aparece**. Para cuotas se pide la **cantidad**, no el monto: el total es
  `n × valor vigente` y se muestra en pantalla antes de confirmar; para los aportes
  se pide el monto (pesos enteros, sin centavos). Nota opcional y casilla "enviar
  el recibo por email".
  "Registrar y emitir recibo" imputa las **cuotas más viejas** primero, emite el
  recibo con su número, escribe el PDF y manda el correo con el PDF adjunto. Si el
  correo no sale (sin email, casilla rebotada, allowlist del entorno, SMTP caído),
  el cobro **igual quedó asentado** y la pantalla del recibo lo dice.
- **Recibos** (`/admin/tesoreria/recibos`) — listado con filtros por número o
  socio, mes, medio de pago y estado (vigentes / anulados), paginado. Cada fila
  lleva al detalle (`/admin/tesoreria/recibos/[id]`): fecha, socio, **concepto
  congelado**, medio, importe, importe en letras, nota y quién lo registró; y las
  acciones **descargar PDF**, **enviar/reenviar por email** y **anular** (con
  motivo, detrás de un desplegable). Al anular, las cuotas del período corriente y
  anteriores vuelven a pendientes, y las de períodos **futuros se borran**: las
  había creado ese mismo cobro al imputar por adelantado, y dejarlas pendientes
  contaría como deuda antes de tiempo. El número **no se reutiliza**.
- **Valores de cuota** (`/admin/tesoreria/valores`) — pantalla de **lectura**: los
  dos montos vigentes (socio activo / adherente-colaborador), desde cuándo rigen y
  el historial completo con su acta. El valor nuevo se registra desde
  `/admin/configuracion`, que es de superadmin, con la fecha de vigencia y un acta
  opcional. No se edita nunca: se asienta otro encima.

**Agregadas en la fase 4B**

- **Sin conciliar** (`/admin/tesoreria/sin-conciliar`) — la plata de Mercado Pago que
  no se pudo atribuir a nadie. El encabezado de Pendientes muestra la **suma en
  pesos** sin asignar (el importe de las `open` más el resto de las `partial`).
  Pendientes = `open` + `partial`; Resueltos = aplicadas, ingresos no societarios y
  descartadas. Cada fila lleva a un detalle con **tres salidas**:
  1. **Repartir entre socios** (spec 2026-09-10): hasta 5 socios, que viajan en la
     URL (`?socios=`). Sugerencias ("Recomendados": los socios con el email del pagador) y buscador; una parte
     por socio con concepto según su categoría (la misma regla que Efectivo y la
     exención vigente), cantidad de cuotas e importe prellenado con n × valor
     vigente; la suma tiene que dar **exactamente** lo sin asignar. **Dos pasos**:
     el primero devuelve la confirmación resuelta en el servidor (qué cuotas se
     imputan a cada uno, importes y total), el segundo emite un recibo por socio
     en una sola transacción. Un solo socio es el caso de una parte.
  2. **Registrarlo como ingreso no societario**, con concepto en texto libre. **No
     emite recibo.** Sólo con la fila `open`.
  3. **Descartar**, con motivo. Sólo con la fila `open`.
  Anular el recibo de una parte deja la fila **Parcial** con el resto sin asignar,
  que se asigna desde la misma pantalla; anular todas la devuelve a Pendientes y se
  puede volver a aplicar. Cada recibo de un reparto lleva la leyenda "Parte de un
  pago de $ X cobrado por Mercado Pago el DD/MM/AAAA".
- **Suscripciones** (`/admin/tesoreria/suscripciones`) — dos bloques: **Sin
  vincular** (las que MP tiene y SIGeV no, con sugerencia de socio por email o
  apellido) y **Vinculadas** (desde la base, con monto y última sincronización). La
  vinculación va en **dos pasos**, con la evidencia resuelta en el servidor: tres
  renglones **Antes / Ahora / De acá en más** que dicen qué cobros previos quedan
  afuera, qué pagos están esperando en la bandeja (con fecha, monto e id) y qué va a
  pasar el mes que viene. Es acción de **superadmin**: crea un vínculo que después
  cobra solo.
- **Otros ingresos** (`/admin/tesoreria/otros-ingresos`) — lo que entró y no es de
  ningún socio. Se navega por **ejercicio anual** (1 de enero a 31 de diciembre, el
  de la asociación) con chips de año, tarjeta con el total, cinta de 12 meses que
  linkea a cada mes y desglose efectivo/MP. Los anulados se listan tachados y **no
  suman**. Se puede cargar también desde Efectivo.
- **Valores de cuota** suma el **lote REG-34** (superadmin): lista las suscripciones
  cuyo monto en MP difiere del valor vigente y les empuja el nuevo, de a 25, con
  estado por fila, reintento de las que fallan y un resumen honesto ("Actualizadas
  1. Quedaron 2 sin actualizar."). Escribe **MP primero y el espejo local después**:
  nada queda cambiado en Mercado Pago sin que alguien se entere. Si la suscripción
  es de alguien dado de baja, la confirmación lo advierte.
- **Generar link de pago** (`/admin/socios/[id]/link`) — Checkout Pro desde la cuenta
  corriente del socio: cantidad de cuotas, monto a valor vigente, enlace para copiar
  y envío por email opcional. **Vence a las 72 horas** y la pantalla lo dice con la
  fecha absoluta. Y **los pagos que llegan por webhook se aplican solos**: cuota,
  recibo y email, sin que nadie toque nada.

### 5.1 Cuenta corriente en la ficha del socio

La ficha (`/admin/socios/[id]`) tiene cuatro pestañas —**Ficha**, **Cuenta
corriente**, **Historial**, **Acceso**— que son paneles de la misma pantalla, no
rutas (van por `?tab=`, así que el enlace se comparte igual). El encabezado con el
nombre, los badges y las acciones societarias no se mueve al cambiar de pestaña, y
uno de esos badges es "Debe N cuotas", calculado sobre la deuda **viva**: el que
saldó en la sede deja de verse como deudor sin que nadie toque un flag.

La pestaña de cuenta corriente muestra:

- El resumen: "Debe N cuotas · $ X a valor vigente · desde marzo 2024", o "Está al
  día", o —si la categoría no devenga— "el aporte es voluntario". Más el valor
  vigente de la cuota.
- La **cinta de períodos**: una tabla con un año por fila y un mes por columna.
  Cada celda dice el estado de esa cuota y lo dice **dos veces**, con color y con
  glifo (`✓` pagada, `•` pendiente, `L` pendiente importada del Libro 1,
  `E` exenta, `A` anulada), porque
  los navegadores no imprimen fondos y la cinta salía en blanco en papel. Las
  celdas pagadas enlazan a su recibo. El rango arranca en el **primer año con
  cuota** —no en el año de ingreso, o un socio con un solo pago rendía ocho filas
  vacías— y llega hasta el año corriente.
- El **libro de pagos**: fecha, concepto, medio, importe y recibo. Los pagos
  anulados quedan tachados, no desaparecen — y el concepto que muestran es el
  **congelado del recibo**, no uno derivado de las cuotas: al revertir, las cuotas se
  sueltan del pago y la fila tachada decía "Cuota social" a secas, justo donde saber
  qué se había cobrado importa más.
- Desde la fase 4B, el **débito automático**: si el socio tiene una suscripción de
  Mercado Pago, la pestaña muestra su estado y su monto. Distingue cuatro
  situaciones, y cuando la única señal es el flag del padrón —que tiene tres
  escrituras y **ninguna lo baja**— la caja **pregunta** en vez de afirmar y manda a
  verificar en el panel de MP.
- Los accesos directos a "Registrar efectivo" (con el socio ya elegido) y "Ver
  recibos".

## 6. Panel admin — Noticias, Actividades, Actas, Configuración

- Noticias: ABM con editor visual básico e imagen de portada, borrador/publicada.
- Actividades: ABM del calendario de espacios (ver `/actividades` en §1).
- Actas: ABM (tipo, número, fecha, descripción) + vista de movimientos asociados.
- Configuración (solo superadmin): interruptor de ASOCIATE (`asociate_activo`),
  la llave de la categoría colaborador (`colaborador_habilitado`, spec
  2026-09-02; en la tira de estado sin advertencia porque apagada es lo esperado
  hasta la IGJ),
  datos de contacto (teléfono y email que muestra el sitio público), los **textos
  legales del wizard** (términos y consentimiento de datos) y los **ids de los dos
  planes de Mercado Pago**.
  Los textos legales se guardan y se renderizan como **texto plano** (con saltos
  de línea respetados), no como HTML: es un desvío deliberado de la spec del
  Módulo 3 —menos superficie de XSS, y un pliego de condiciones no necesita
  marcado—. El seed carga un borrador inicial y **no lo repone** si alguien lo
  vacía a mano: el precio de no pisar las ediciones del superadmin.
  Pendientes de módulos posteriores: `elecciones_en_curso`, feriados, usuarios y
  roles, salud del sistema.

## 7. Panel de socio (`/mi`)

Login email + contraseña (Auth.js). Recupero por email.

Desde la **fase 5A** (24/08/2026) el panel tiene shell propio: pestañas por URL
—Inicio, Mi cuenta, Mis datos, Documentos (entonces "Estatuto")— con skip link y
foco al `<main>`, config declarativa en `src/lib/mi/nav.ts` (mismo patrón que la
lateral del admin) y
fronteras `error.tsx`/`not-found.tsx` propias. El **Inicio** abre con la
credencial de socio —franja con la foto aérea del barrio, número de socio del
libro abierto, categoría, antigüedad y estado electoral REG-31 (reutiliza la
lógica del padrón electoral de la fase 4C)— seguida del estado de cuenta y los
accesos a las demás secciones.

- **Mis datos** (`/mi/datos`, implementada en la fase 5A): el socio ve su ficha
  completa y edita teléfono, domicilio y email. El domicilio nuevo queda
  "pendiente de constatación" (columna `Member.addressPendingReview`) hasta que
  el admin lo marca constatado desde la ficha; el email pasa a `declarado` y
  dispara la re-verificación REG-08 por el mismo circuito
  `ActionToken`/`/verificar/[token]` del resto del sistema.
- **Mi cuenta** (`/mi/cuenta`, implementada en la fase 4A, restyleada en la 5A,
  **solo lectura**): la misma sección que ve el admin en la ficha —resumen y
  libro de pagos— con el tratamiento cambiado ("Debés", no "Debe") y sin los
  botones de cobro. El adherente lee "Tu aporte es voluntario", no "estás al
  día". Los recibos se descargan por `/api/mi/recibos/[id]`: pedir uno ajeno
  devuelve **404**, no 403, con el mismo cuerpo que un id inexistente. La página
  se autoriza a sí misma: el layout de `/mi` corre en paralelo y no la protege.
  **Enmienda (fase 5A, 24/08/2026):** se sacaron los chips de filtro por año que
  estaban previstos para la cinta de períodos y el libro de pagos —
  `AccountSection`, el componente que esta pantalla comparte con la ficha de
  tesorería del admin, arma los links a recibo desde la lista completa de pagos,
  y filtrarla por año dejaba celdas pagadas sin link. Detalle técnico en la spec
  del Módulo 5, §3.3.
- **Documentos** (`/mi/documentos`, implementada en la fase 5A como **Estatuto**
  y reemplazada el 30/08/2026 por el módulo de documentos institucionales): la
  biblioteca del socio, detrás de autenticación. Arriba, la **norma vigente
  destacada** (la fila `featured` de `institutional_documents`) con su CTA para
  abrir el PDF; debajo, **secciones por tipo** —Normas, Memorias, Balances,
  Otros documentos— donde cada documento es una fila-link entera. Sin ningún
  documento, un `EmptyState`. **El PDF no sale del repo**: cada documento se
  abre por su **ruta autenticada** `GET /api/mi/documentos/[id]`, que lee la
  fila y sirve el archivo desde `UPLOADS_DIR/institucional/`. La ruta anterior
  `GET /api/mi/estatuto` (que servía `datos/estatuto.pdf`) **se eliminó**;
  `/mi/estatuto` quedó como `redirect` a `/mi/documentos` para no romper
  marcadores. El estatuto lo carga en la base el script one-shot
  `scripts/import-estatuto.ts` (paso del despliegue, `docs/10` §4.7).
- **Pagar**: si hay pendientes, botón que genera el link de Checkout Pro por los
  períodos seleccionados. Si es adherente sin débito: botón "hacer un aporte
  voluntario" y/o "adherir al débito automático" — **queda para la fase 5B**.
- **Solicitar baja** (REG-19) y **solicitar cambio de categoría** (REG-07):
  formulario con motivo opcional → texto formal generado y timestampeado →
  aviso de que la CD debe aceptarla → estado visible en una bandeja propia —
  **queda para la fase 5B**. Las categorías ofrecidas salen de
  `requestableCategories(llave)`: con `colaborador_habilitado` apagada no se
  ofrece ni se acepta Colaborador ("Por ahora no se puede pedir el pase a socio
  colaborador.").
- **Suspendidos**: desde la fase 5A, el suspendido ve su panel completo, su
  cuenta y sus recibos, y **puede pagar** sus cuotas pendientes — saldar deuda lo
  acerca a la rehabilitación. Un banner permanente (`FormMessage kind="warning"`)
  muestra desde/hasta de la suspensión. Ninguna otra acción del panel está
  disponible mientras dure (adherir o cancelar débito, editar datos, solicitar
  baja o cambio de categoría); el cesante sigue totalmente bloqueado, como
  siempre. Ver la aclaración de implementación en `docs/02` REG-20.

## 8. REEMPADRONATE (wizard público, Art. 9° bis)

Precondición: proceso en `primera_instancia` o `segunda_instancia`.
**El wizard no tiene ningún paso de pago** (decisión del operador, 25/08/2026): a
diferencia de ASOCIATE, acá no se ofrece pagar, ni adherir débito, ni cambiar monto.
El adherente sólo se re-empadrona.

**Paso 1 — Identificación** (privacidad primero):
- Input: **DNI solo** (+ Turnstile). Si el DNI corresponde a un adherente vigente
  convocado en ESTE proceso, muestra el nombre enmascarado "¿Sos M****** P.?" para
  que el socio se reconozca sin que el sistema le revele el nombre de un tercero;
  al confirmar, sigue al paso 2. Cualquier otro caso —DNI inexistente, no adherente,
  no convocado, baja— da **el mismo cartel genérico** que lo invita a acercarse a la
  sede: el veredicto negativo es uno solo y no lleva motivo ni id, así que quien
  tipea un DNI ajeno no puede deducir nada del padrón.
  Rate limit propio (5 intentos/15 min por IP) + Turnstile, en el mismo orden de
  guardas que ASOCIATE (cupo → captcha → formato → cobro del intento → padrón).
- Quien **ya se presentó** no vuelve a entrar por acá: va a la pantalla de estado de
  su propia presentación —que no muestra ningún dato cargado— y puede pedir que le
  reenviemos el enlace. Una presentación **observada** se subsana siempre por el
  enlace del correo: entrar por el paso 1 acuña una llave nueva y rota la anterior,
  y el DNI no es una contraseña.
- Nota operativa: el DNI es la única llave, así que los DNI de los adherentes
  vigentes tienen que estar cargados ANTES de convocar (el padrón importado los trae
  completos). El sistema **no** valida esa precondición al activar: un adherente sin
  DNI queda igual en la cohorte y no puede identificarse por la web — su vía es la
  carga presencial en la sede.

**Paso 2 — Datos** (la ficha completa, sin el nombre): fecha de nacimiento, estado
civil, nacionalidad, ocupación, domicilio (calle del catálogo + altura; el **barrio
no se elige**: es "Ciudadela" y se muestra como texto, porque el paso 4 hace jurar el
domicilio completo y nadie debería jurar un dato que la pantalla no le mostró),
teléfono y **email obligatorio** (dispara verificación). El nombre y el DNI no se
editan: son el ancla de identidad y se corrigen en la sede. **Precarga: únicamente el
email si la ficha ya lo tenía**; todo lo demás se tipea de cero, porque el DNI no es
autenticación y precargar expondría datos ajenos.

**Paso 3 — Documentación**: DNI frente y dorso obligatorios + hasta 2 anexos
(factura de servicios, etc.) para acreditar domicilio.

**Paso 4 — Envío**: declaración jurada de veracidad → Presentacion `presentada`
con timestamp (lo que prueba el cumplimiento del plazo) → email de constancia.

**Panel admin — Re-empadronamiento**:
- Activación: elegir libro, fecha de convocatoria, acta de convocatoria, fecha de
  oficialización IGJ (REG-27, muestra cuenta regresiva de 90 días), fecha estimada
  de elecciones (REG-26, advierte si <180 días). Al activar: se notifica a todos
  los adherentes vigentes por email (los sin email o rebotados quedan en lista
  "vía cartelera" con generación del PDF para imprimir y fijar, y registro de
  fechas de cartelera).
- Tablero: totales por estado, días restantes de cada instancia.
- Validación de presentaciones: ver datos + documentos → `validada` / `observada`
  (con nota; el socio recibe email y puede subsanar mientras el proceso esté abierto)
  / `rechazada`.
- Al vencer 1ª instancia: botón "iniciar 2ª instancia" → notifica a los no
  presentados (+10 días, REG-22).
- Al vencer 2ª instancia: botón "preparar cierre" → genera borrador de acta de
  bajas (REG-23) con el detalle de notificaciones de cada uno.
- **Cierre de libro** (transaccional, REG-28): con acta de cierre confirmada →
  bajas `cesantia_no_reempadronado` (con `recurso_hasta`) → se cierra el libro →
  se abre el siguiente → migran vigentes no adherentes + adherentes validados →
  renumeración por `fecha_ingreso` ascendente (empate: número anterior ascendente)
  → Movimientos `migracion_libro` → pantalla resumen + export del nuevo padrón.
  Vista previa obligatoria antes de confirmar (mostrar el resultado completo).
  Reversible solo restaurando backup (avisar en pantalla).

## 9. Reglas transversales de notificación

Cada email estatutario crea una Notificacion; los webhooks de Brevo actualizan
`entregada`/`rebotada`; un rebote en notificación estatutaria genera tarea admin
"pasar a cartelera" (REG-10) con impresión del aviso y registro de fechas.

**Guarda de pruebas (`EMAIL_ALLOWLIST`)**: mientras la variable esté definida,
un transporte envolvente bloquea todo envío a direcciones que no estén en la
lista y lo registra sin escribir la dirección completa en el log. La guarda está
en el **transporte**, no en cada llamador: cubre wizard, panel y cron por igual,
y no hay forma de esquivarla agregando una pantalla nueva. En producción
los contadores de producción muestran que no bloquea nada desde al menos el 30/09/2026 (deducido de las corridas; el `.env` no se leyó):
confirmar que esté borrada es un paso del checklist de lanzamiento de `docs/07`.

**Pausa de correos por tipo (28/11/2026)**: cuatro correos se pueden pausar desde
Configuración → Avisos (superadmin): el recordatorio de vencimiento de cuota, el
recordatorio de pago a solicitudes, el resumen diario a la Comisión y la alerta de
reporte nuevo. Los dos recordatorios **nacen pausados**; los otros veintidós son
siempre activos. La guarda vive en el **mailer** y es anterior al transporte: un correo
pausado lanza `EMAIL_PAUSED` y **no escribe ninguna fila** (ni enviada ni fallida), así
que no cuenta como notificación ni como fallo. No hay cola: lo que no salió mientras
estuvo pausado no se manda al reanudar. Cada cron dice cuántos quedaron pausados
(`paused` en su resumen) y cierra en verde. Después de reanudar el recordatorio de
vencimiento, `?force=1` manda el aviso del mes (`docs/11` Parte H). Pausar y reanudar
quedan en la auditoría (`email_pause`, `email_resume`).

## 10. Mantenimiento automático de solicitudes (cron diario)

`POST /api/cron/applications`, protegido por `Authorization: Bearer
${CRON_SECRET}` (comparación timing-safe; sin la variable el endpoint responde
503). Lo dispara el crontab del usuario `sigev`, no la app (`deploy/cron/sigev.crontab`;
cómo se instala y cómo se corre a mano: `docs/infra/runbook.md`, 4.7). Cada corrida:

1. **Recordatorio de pago** — solicitudes en `pending_payment` creadas hace 3 días
   o más y sin recordatorio previo: email con el enlace de retome, y se sella la
   fecha para no repetirlo nunca.
2. **Expiración** — solicitudes en `started` o `pending_payment` **creadas hace 7
   días o más**: pasan a `expired` y, si tenían suscripción, se cancela en MP
   best-effort (si MP falla queda contado, no bloquea la corrida). El corte es
   por `createdAt`, **no** por última actividad: el vecino que retoma el trámite
   el día 6 y sube documentos vence igual en la corrida del día 7. Es
   deliberado —el plazo es del trámite, no de la sesión— pero conviene tenerlo
   presente al leer los contadores.
   `approved_pending_minute` y `pending_board` **no vencen nunca**: ahí la pelota
   la tiene la Comisión Directiva, y al vecino no se le puede caer una solicitud
   por una demora que no es suya.
3. Devuelve `{reminded, paused, expired, errors}` (`paused`: recordatorios que no salieron
   porque ese correo está pausado, que es su estado de fábrica; no son errores y la
   solicitud queda sin marcar, así que si se reanuda mientras sigue en su ventana el
   recordatorio le sale) y deja asiento de auditoría de la
   corrida — incluso si falló a la mitad, porque ese asiento es el único registro
   consultable de qué alcanzó a hacer.

**Desde la fase 4C** este cron dejó de ser el único que corría en producción sin
dejar huella: escribe una fila en `cron_runs` como los otros cuatro, y por lo tanto
aparece en `/admin/salud`. Con eso llegó también su código de estado: **200** si no
hubo ningún error por ítem, y **207** si la corrida terminó entera pero alguna
solicitud falló (misma semántica que la conciliación de MP; `docs/11` Parte H). El
crontab del VPS usa `curl -s` **sin `--fail`**, así que el 207 no cambia nada de lo
que ya corría: es una señal para quien lee el log o el tablero. La guarda del
`Authorization` vive desde la 4C en un módulo compartido por los cinco crons —503
sin `CRON_SECRET`, 401 con bearer que no coincide, comparación timing-safe—, así
que no puede divergir entre endpoints.

La ventana efectiva del recordatorio es **de 3 a 7 días**: quien entra al sistema
recién al sexto día y medio recibe el aviso y expira en la corrida siguiente, con
menos de 24 h de margen. Es correcto (nunca expira antes de avisar), pero apretado.

## 11. Reportes (wizard público, panel de socio y bandeja admin)

Módulo 7. Dos tipos en un solo wizard: **Reclamo** (un problema en la vía pública)
e **Iniciativa** (una propuesta). Los dos están abiertos a socios y a vecinos sin
cuenta (Art. 2 inc. g). El copy cambia por tipo en todas las superficies: un reclamo
se **presenta ante un organismo**, una iniciativa la **trata la Comisión Directiva**.

### 11.1 Vecino (público, `/reportes`)

1. **Landing `/reportes`** (ISR, 1 h). Silueta del barrio, dos contadores del año
   civil argentino —"Recibidos" (todo lo enviado en el año) y "Presentados"
   (`filed`)— y dos puertas: Reclamo / Iniciativa, que entran al wizard con `?tipo=`.
   Sólo números: ningún reporte de otro vecino es público.
2. **Paso 1 — Empezar.** Tipo (preseleccionado por `?tipo=`) y **reserva de
   identidad** en la misma pantalla: "Con mi nombre" o "De forma reservada — la
   Asociación siempre sabe quién reporta; lo reservado es la presentación ante el
   organismo". Es el único paso con **Turnstile**. Al enviarlo nace el **borrador**
   en la base y se acuña una **llave** de un solo uso; la URL pasa a
   `/reportes/nuevo/<llave>` por `history.replaceState`. De ahí en más la llave es
   la credencial: no hay captcha en los pasos siguientes.
3. **Paso 2 — Tus datos.** Nombre y apellido, DNI, teléfono, email, y las **dos caras
   del DNI, obligatorias**. Cada ranura es un formulario propio que sube el archivo
   contra la llave; la imagen se re-codifica con sharp antes de tocar el disco.
   "Continuar" no pasa si falta una de las dos caras.
4. **Paso 3 — Tu reporte.** Mosaico de categorías (y tipo, en los reclamos); si el
   tipo es de los que atiende la SCPL, un aviso con el WhatsApp del bot
   (+54 9 2975 26-0760) y un campo opcional "N° de reclamo SCPL"; descripción; mapa
   con el límite del barrio, pin arrastrable y "Usar mi ubicación", más calle del
   catálogo y altura o referencia —la calle en texto es la **alternativa accesible**
   al mapa—; hasta dos fotos opcionales; y el consentimiento de datos personales.
   Un punto fuera del polígono avisa y **deja enviar igual**: la Comisión decide si
   lo canaliza. La ubicación es obligatoria en un reclamo, salvo la categoría "Otro
   reporte".
5. **Envío.** El borrador pasa a `received`, y después del commit salen el **acuse al
   vecino** y el **aviso inmediato a la Comisión** (con identidad completa, aunque el
   reporte sea reservado: la asociación siempre sabe quién reporta). Si el acuse no
   sale, el reporte igual quedó enviado.
6. **Confirmación.** Línea de tiempo (Recibido → La Comisión le da curso → Presentado
   ante el organismo / Tratada por la Comisión), el N° en monoespaciada y "Te avisamos
   por email cuando lo presentemos".
7. **Retome.** `/reportes/nuevo/[llave]` rehidrata el borrador donde quedó; si ya se
   envió, muestra la confirmación; una llave desconocida, vencida o ajena da siempre
   el mismo cartel ("No encontramos ese reporte"). La ruta es `noindex` y está en el
   `disallow` del `robots.txt`. Los borradores no enviados se borran a las 48 h.

### 11.2 Socio (`/mi/solicitudes/reportes`)

- `/mi/solicitudes` tiene sub-pestañas por URL **Institucional | Reportes**, y el home
  de `/mi` un atajo "Solicitudes y reportes".
- La lista muestra los reportes del socio con su N°, tipo, categoría, fecha y estado.
  Vacía, ofrece "Nuevo reporte".
- El wizard del socio es el **mismo**, en modo socio: **2 pasos** (no hay paso de
  identidad: nombre, DNI, teléfono y email se copian de la ficha al nacer el
  borrador), sin Turnstile, y con un cupo propio de 5 reportes cada 24 h por socio.
- Un **socio suspendido puede reportar**: reportar es un derecho del vecino (Art. 2
  inc. g), no un beneficio de estar al día.
- Una llave del wizard público no abre nada en `/mi` y una llave de socio no abre nada
  en `/reportes`: la página de retome del socio exige además que el reporte sea suyo.

### 11.3 Admin (`/admin/solicitudes` → pestaña Reportes)

Reportes es una **pestaña** de Solicitudes, no una sección de la lateral. La pestaña
lleva el contador de la cola (`received`) y el tablero de `/admin` suma "N reportes
sin presentar" al desglose de su tarjeta.

1. **Cola.** Chips *Sin presentar · Presentados · Desestimados · Todos*, cada uno con
   su contador; cada chip cuenta exactamente lo que lista. Un borrador no aparece en
   ninguna vista: no es trabajo de nadie. Filtros por tipo, categoría y texto (busca
   en la descripción, la calle, el nombre de quien reporta y el N°), paginado de a 50,
   más nuevos primero. Cada tarjeta trae el N°, los badges de tipo y estado, el asunto
   ("Categoría › Tipo"), la ubicación —la calle, o "Punto en el mapa" cuando sólo hay
   coordenadas—, las marcas de aviso (Reservado, Fuera del barrio, Socio N° 12, N°
   SCPL) y una tira de hasta dos miniaturas de las **fotos** (nunca del DNI).
2. **Ficha.** Todo el reporte: identidad (con el aviso de que una reserva no la
   oculta al panel, sólo al PDF), las dos caras del DNI y las fotos servidas por la
   ruta autenticada, el mini-mapa de sólo lectura, la línea de tiempo, y el botón
   **Descargar PDF**.
3. **Marcar presentado** (en una iniciativa, "Marcar tratada"). Organismo —
   preseleccionado por el catálogo: un reclamo de la SCPL sugiere SCPL, el resto MCR—,
   fecha (no futura), expediente opcional y, **sólo en iniciativas**, un acta opcional
   (`MinutePicker`, con "Asentar con acta" apagado por default). Antes de confirmar,
   una frase viva dice exactamente qué se va a asentar: "Se va a asentar como
   presentado ante SCPL el 01/09/2026" / "…como tratada por la Comisión Directiva, sin
   acta". Al confirmar: sale el aviso al vecino y el reporte deja la cola.
4. **Desestimar.** Motivo de 5 a 300 caracteres. **No se manda ningún correo** y el
   motivo **no viaja a la auditoría** (el asiento dice que se desestimó, no qué se
   escribió). Hoy el motivo tampoco se le muestra al vecino.
5. **Mapa** (`/admin/solicitudes/reportes/mapa`). Los mismos chips y filtros, con un
   pin por reporte con coordenadas, coloreado por estado, y el límite del barrio.
6. **PDF** (`/api/admin/reportes/[id]/pdf`). Se genera a pedido: membrete, N°,
   categoría, quién reclama —**omitida entera si el reporte es reservado**—,
   descripción, ubicación con un mini-mapa compuesto en el servidor con tiles del IGN,
   estado y pie. Si el IGN no responde en 4 s, el PDF sale igual, sin mapa. Cada
   descarga queda auditada (con los conteos, nunca con el texto del vecino).

### 11.4 Correos, resumen diario y retención

- Al vecino: **acuse** al enviar y **aviso** al presentar o tratar. Al desestimar no
  se le avisa.
- A la Comisión: un **correo inmediato por cada reporte nuevo** a los destinatarios
  del resumen, con la identidad completa y el enlace al panel, **y** un renglón en el
  resumen diario ("Reportes: 3 recibidos ayer (2 reclamos, 1 iniciativa) · 7 sin
  presentar"). La cola sin novedades no dispara un correo sola.
- El cron del resumen diario **purga antes de contar**, todos los días, incluso los
  tranquilos: borra las imágenes del DNI de los reportes cerrados hace más de 360 días
  y los borradores de más de 48 h. La retención es una obligación legal y no puede
  depender de que haya novedades que contar.
