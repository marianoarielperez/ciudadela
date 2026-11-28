---
title: Instalación, despliegue y operación
subtitle: Entorno local, producción, crons, backups y diagnóstico
series: Serie técnica — Documento 3 de 7
docx: SIGeV-T3-Instalacion-despliegue-operacion
version: 1.3
date: 28/11/2026
---

# Para quién es y qué da por sabido

Este documento es el manual de operaciones de SIGeV. Está escrito para quien tenga que
levantar el proyecto en una máquina nueva, desplegarlo en el servidor, entender qué corre
solo todas las noches y diagnosticar un problema sin ayuda del equipo que lo construyó.

Da por sabido: línea de comandos POSIX, Git, Docker, Node.js y npm, nociones de MariaDB y
de SQL de lectura, y qué es un proxy inverso. No da por sabido nada del proyecto: los
nombres propios del script de despliegue, de la tabla de corridas y de la pantalla de salud
se explican al aparecer. La arquitectura del código —cómo está organizado el árbol de
fuentes, qué capa hace qué— es el documento T2 de esta serie; acá sólo se opera.

## Cómo leer este documento

Los capítulos 1 a 3 son la instalación local y la configuración: se leen una vez, de
corrido, el primer día. Los capítulos 4 y 5 son producción y despliegue: se leen antes del
primer deploy y después se consultan. Los capítulos 6 a 9 —crons, backups, la pantalla de
salud, el diagnóstico— están pensados para abrirse ante un síntoma concreto. El capítulo 10
son runbooks: recetas cortas para las tareas que se piden de vez en cuando.

Dos advertencias que valen para todo el documento:

- **Hay un solo entorno desplegado**, `vecinalciudadela.ar`. El staging
  `sigev.redaccion.ar` se dio de baja el 20/08/2026. Lo que digan `docs/03`, `docs/09` y
  `docs/10` sobre dos entornos es historia.
- **Los comandos de servidor no se improvisan.** Viven en `docs/infra/runbook.md`, y los
  pocos que aparecen acá se copiaron de ahí, de `docs/10` o de los archivos de `deploy/`. Un
  comando inventado contra una base con 278 socios reales es un incidente.

---

# 1. Entorno local

## 1.1 Requisitos

Medidos en la máquina de desarrollo: Node.js v24.14.1 y npm 11.11.0; el servidor corre
Node v22.22.0 según `docs/09` (17/08/2026). Docker Desktop sólo para la base de datos, y
Git. No hay `engines` en `package.json` ni `.nvmrc`: esas versiones son las efectivamente
usadas, no un mínimo declarado.

## 1.2 Clonar y configurar

```bash
git clone <url-del-repo> ciudadela
cd ciudadela
cp .env.example .env
```

`.env.example` está comentado variable por variable y es la referencia canónica; el
capítulo 2 la resume. Para desarrollo alcanza con:

```bash
DATABASE_URL="mysql://sigev:sigev_dev@localhost:3306/sigev"
SHADOW_DATABASE_URL="mysql://root:devroot@localhost:3306/sigev_shadow"
AUTH_SECRET=<cadena larga>
AUTH_URL=http://localhost:3000
ALLOW_LOCALHOST_BASE_URL=1
SEED_SUPERADMIN_PASSWORD=<a elección>
SEED_ALLOW_TEST_USERS="true"
SEED_TEST_PASSWORD=<a elección>
EMAIL_ALLOWLIST=<la casilla propia>
NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
CRON_SECRET=<cadena larga>
```

Tres detalles que cuestan tiempo si se pasan por alto. Las dos claves de captcha de arriba
son las **claves dummy de Cloudflare** que siempre aprueban: sin claves el widget no monta
y no se entra al panel ni se completa el alta. `ALLOW_LOCALHOST_BASE_URL` habilita un build
con la base en localhost y **en el servidor no puede existir**. Y definir
`EMAIL_ALLOWLIST` con la casilla propia es lo que evita que una prueba mande correo a un
vecino real.

Sin credenciales de Brevo el sistema no envía: cae al transporte de consola, que en
desarrollo es lo deseable. Sin `MP_ACCESS_TOKEN` no se puede ejercitar el circuito de
Mercado Pago, que se prueba con una cuenta de prueba propia (`docs/11` Parte J).

## 1.3 Base de datos

```bash
docker compose up -d
```

Levanta MariaDB 10.11 —la misma versión mayor que el servidor— en el contenedor `sigev-db`,
con el puerto publicado **sólo en loopback** (`127.0.0.1:3306:3306`): sin ese prefijo Docker
lo expone a toda la red local. `docker/mariadb-init/01-shadow-db.sql` se monta como script
de inicialización y crea la base sombra con el mismo juego de caracteres que la real; si
difiere, las migraciones se validan contra algo que no se parece a producción. Credenciales
de desarrollo: root `devroot`, usuario `sigev` con contraseña `sigev_dev`, base `sigev`.

## 1.4 Dependencias, esquema y semilla

```bash
npm ci
npx prisma migrate dev
npx prisma generate
npx prisma db seed
```

`npm ci` dispara `postinstall`, que genera el cliente. La llamada explícita de la tercera
línea no siempre sobra: medido el 10/09/2026 en este repositorio, `npx prisma migrate dev`
**no regeneró el cliente**, y sin regenerar, TypeScript falla por un campo que ya está en
la base (`docs/10` §4.10). La semilla la resuelve `prisma.config.ts` — Prisma 7 ignora la
entrada `prisma.seed` de `package.json` cuando ese archivo existe.

Qué crea la semilla: los roles, la cuenta de superadmin, los borradores de los textos
legales y las claves de configuración que estrena cada módulo. Es idempotente —todos sus
`upsert` llevan una actualización vacía— y por eso nunca pisa lo editado desde el panel.
Dos invariantes que conviene conocer antes de confiar en ella: **nunca pisa la contraseña
de un usuario existente** y **no vuelve a otorgar roles** (corre en cada despliegue, y
re-otorgarlos haría que una revocación deliberada volviera sola; si no queda ningún
superadmin lo avisa en el log y no lo arregla).

Las **cuentas de prueba** son un opt-in explícito: sin `SEED_ALLOW_TEST_USERS` en verdadero
no se crean, pase lo que pase con el entorno; con el opt-in puesto, `SEED_TEST_USERS` en
falso gana; y con el opt-in más el entorno de producción la semilla **lanza y rompe el
despliegue**. La guarda vive en `prisma/seed-guard.ts`, aparte del archivo de semilla,
porque éste ejecuta su función principal al importarse. El diseño es deliberado:
`admin.prueba@sigev.local` es una cuenta con rol de administrador y contraseña conocida, y
sembrarla sobre el padrón real sería una puerta trasera.

## 1.5 Cargas fundacionales

Cinco scripts llenan la base con datos reales del barrio, más uno que sólo genera
imágenes. Los cinco que tocan la base empiezan importando la configuración de entorno como
primer import, porque `tsx` no carga el archivo por su cuenta.

```bash
npx tsx scripts/import-calles.ts
npx tsx scripts/import-padron.ts
npx tsx scripts/import-deuda.ts
npx tsx scripts/seed-holidays.ts
npx tsx scripts/import-estatuto.ts
npx tsx scripts/generate-assets.ts
```

| Script | Qué hace | Cuidados |
|---|---|---|
| `import-calles.ts` | Las 40 calles catastrales, para el autocompletado de domicilios | Idempotente; valida el encabezado exacto del archivo |
| `import-padron.ts` | El Libro N° 1: 278 fichas | Por defecto **sólo crea lo que falta**. Con `--update-existing` pisa las fichas con el Excel y borra documento, domicilio, correo, teléfono y nacimiento cargados a mano; con `--prune --yes` borra fichas que salieron del Excel, sólo si no tienen nada colgando y si los totales de control dan. Ante cualquier ambigüedad aborta |
| `import-deuda.ts` | 3076 cuotas impagas | Ancladas a `DEBT_SNAPSHOT_DATE`, la fecha de la foto (21/08/2026), y **no** al reloj de la corrida. Idempotente por socio; aborta si una fila no coincide por número **y** por documento |
| `seed-holidays.ts` | Feriados nacionales de la Ley 27.399 | No carga los días no laborables turísticos ni el Jueves Santo: alargarían plazos sin fundamento legal |
| `import-estatuto.ts` | Copia el estatuto a la carpeta de subidas y crea la norma destacada | Idempotente. En producción **no es opcional** y va en la misma sesión del despliegue |
| `generate-assets.ts` | Ícono, logo del encabezado e imagen de Open Graph | Los resultados **se commitean**: no es parte del build |

Para ver la bandeja de cobros sin conciliar con una fila de ejemplo hay además
`scripts/dev/seed-unmatched.ts`, que es **sólo local**.

## 1.6 Levantar y probar

```bash
npm run dev                 # http://localhost:3000
npm test                    # suite unitaria
npm run test:integration    # necesita MariaDB real
```

La suite unitaria son 293 archivos que corren y unos 4169 casos, y **no requiere un archivo de
entorno**: el patrón dominante es mockear el cliente de base de datos. Esa garantía la
sostienen dos tests de pureza, y un módulo nuevo que importe el cliente desde una cadena
que algún test toca rompe la suite entera en una máquina sin configurar, con un síntoma que
no apunta al culpable.

La suite de integración son 4 archivos y 14 casos que hablan con MariaDB de verdad. Exige
`DATABASE_URL_TEST` apuntando a una base real y migrada —la de Docker sirve—; sin esa
variable los cuatro se saltean enteros. Cada archivo usa un año propio (1997 o 1999) para
no pisarse, y la configuración desactiva el paralelismo entre archivos: dos que toquen la
serie de recibos del mismo año producen un hueco en la numeración sin que haya ningún bug.

**No hay integración continua.** No existe ningún pipeline en el repositorio: los tests y
el linter se corren a mano, y nada impide desplegar con la suite en rojo, porque
el script de despliegue no los ejecuta.

## 1.7 Volver la base a una línea de base conocida

Es el procedimiento que se usó al terminar el simulacro del Módulo 6, y el que conviene
usar antes y después de cualquier prueba destructiva en local. Saltear el primer paso o el
último es lo que convierte una restauración en un incidente.

```bash
# 1. Dump del estado actual, por si hay que volver.
docker exec sigev-db mysqldump -usigev -p'<clave>' \
  --single-transaction --routines --triggers --events --hex-blob \
  sigev > sigev-actual.sql
tail -2 sigev-actual.sql        # tiene que cerrar con "Dump completed on …"

# 2. Restaurar. El dump trae DROP TABLE IF EXISTS por tabla.
docker exec -i sigev-db mysql -usigev -p'<clave>' sigev < <dump-elegido>.sql
echo "exit=$?"                  # tiene que ser 0

# 3. El cliente sigue con el pool viejo: forzar la recarga del servidor de desarrollo.
touch next.config.ts
```

Que el cliente de MySQL salga con código 0 no prueba que la restauración sea correcta. Lo
que da certeza es comparar contenidos: cargar el dump en una base auxiliar del mismo
contenedor y cotejar tabla contra tabla con `CHECKSUM TABLE … EXTENDED`. El bloque completo
está en `.superpowers/sdd/simulacro/etapas-5-6.md` §16, que es donde se midió que las 33
tablas quedaban idénticas.

## Dónde está en el código

`docker-compose.yml`, `docker/mariadb-init/01-shadow-db.sql`, `.env.example`,
`package.json`, `prisma/seed.ts`, `prisma/seed-guard.ts`, `prisma.config.ts`,
`scripts/*.ts`, `vitest.config.mts`, `vitest.integration.config.mts`.

---

# 2. Variables de entorno

Referencia completa y comentada: `.env.example`. Esta tabla la resume y agrega qué pasa si
falta.

| Variable | Requerida | Producción | Si falta |
|---|---|---|---|
| `DATABASE_URL` | sí | MariaDB local del servidor | El cliente de Prisma **lanza al evaluarse**, con mensaje explícito |
| `SHADOW_DATABASE_URL` | sólo dev | no existe | La migración de desarrollo no puede validar |
| `DATABASE_URL_TEST` | sólo tests | no | Los 4 archivos de integración se saltean enteros |
| `AUTH_SECRET` | sí | cadena larga | No se firma la sesión |
| `AUTH_URL` | sí | la dirección del sitio con esquema | **Se hornea en el build**: de ahí salen las URLs canónicas, el archivo de robots y el sitemap |
| `ALLOW_LOCALHOST_BASE_URL` | no | **prohibida** | Escotilla que desactiva la guarda anterior |
| `SEED_SUPERADMIN_PASSWORD` | al crear | sí | Sólo se usa para crear la cuenta; si ya existe, ni se mira |
| `SEED_ALLOW_TEST_USERS` | no | **prohibida** | Ausente, las cuentas de prueba no se crean (falla cerrado) |
| `SEED_TEST_USERS` | no | `"false"` o ausente | En falso **gana** sobre el opt-in anterior. La contraseña de esas cuentas va en `SEED_TEST_PASSWORD`, que es sólo de desarrollo |
| `MP_ACCESS_TOKEN` | sí | **productivo desde el 22/08/2026** | Sin él no hay cobros ni conciliación |
| `MP_WEBHOOK_SECRET` | sí | del panel productivo | Si no coincide con el panel de Mercado Pago, la ruta responde 401 sin persistir el aviso; la única señal es el contador de firmas rechazadas de la pantalla de salud, con ventana de 24 h |
| `BREVO_SMTP_HOST` · `_PORT` · `_USER` · `_KEY` y `MAIL_FROM` | para enviar | sí | Sin las cuatro de Brevo más el remitente, cae al transporte de consola. La dirección remitente tiene que estar verificada en Brevo |
| `EMAIL_ALLOWLIST` | no | **borrada** | Definida, ningún correo sale fuera de la lista. Los contadores de producción muestran que no bloquea nada desde al menos el 30/09/2026 (deducido de las corridas; el archivo de entorno no se leyó): confirmar que esté borrada |
| `MAIL_BATCH_CAP` | no | `50` | Tope de **correos** por corrida. Vacío, cero o basura caen a 50 |
| `UPLOADS_DIR` | sí en producción | `/var/sigev/uploads`, del usuario `sigev` | La aplicación caería **en silencio** dentro del árbol del repositorio, fuera del backup. Por eso el script de despliegue la exige y frena antes de cambiar nada |
| `RECEIPTS_DIR` | sí en producción | `/var/sigev/recibos`, del usuario `sigev` | Misma falla silenciosa, y la misma guarda del script de despliegue |
| `BACKUP_DIR` | sí en producción | `/var/sigev/backups`, de root; `sigev` solo la lee | La pantalla de salud diría "sin configurar". El script de despliegue la exige |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` | sí | reales | La pública **se hornea en el bundle del cliente** y sin ella no entra nadie al panel ni se asocia; la secreta se lee en tiempo de ejecución |
| `CRON_SECRET` | sí | fuerte | Los cinco endpoints de tareas programadas responden **503** |

Cinco se hornean en el build o fallan en silencio y llevan su propio paso de verificación:
la dirección pública del sitio y su escotilla de localhost, las dos carpetas de archivos y
la clave pública del captcha. Y dos cosas **no** son variables de entorno, porque cambiarlas
no puede depender de un archivo que no se versiona: el puerto y la dirección de producción,
que viven en `deploy/ecosystem.config.cjs` y en el script de arranque de `package.json`, y
las claves de configuración del capítulo siguiente.

## Dónde está en el código

`.env.example`, `src/lib/prisma.ts`, `src/lib/auth/`, `src/lib/email/`,
`src/lib/cron/auth.ts`, `next.config.ts`.

---

# 3. La tabla `Configuration`

Es un almacén de clave y valor JSON: guarda lo que el superadmin tiene que poder cambiar
sin tocar el servidor. Las claves las crea la semilla en cada despliegue; los valores se
editan desde **Configuración** (`/admin/configuracion`) salvo donde se indique.

| Clave | Quién la edita | Efecto | Si falta |
|---|---|---|---|
| `asociate_activo` | Configuración → Sitio público | Abre o cierra el alta pública | Cuenta como apagada |
| `colaborador_habilitado` | Configuración → Sitio público | Ofrece la categoría de socio colaborador en el alta y en las solicitudes del socio | **Ausente cuenta como apagada** |
| `contact_phone` · `contact_email` | Configuración → Sitio público | Datos de contacto del sitio | No se muestran |
| `terms_text` · `privacy_consent_text` | Configuración → ASOCIATE | Textos legales del alta, en texto plano | El formulario queda vacío |
| `mp_plan_active_id` · `mp_plan_shared_id` | Configuración → ASOCIATE | Los dos planes de Mercado Pago. **Opcionales**: su único uso vivo es el aviso de divergencia entre plan y valor | Ese aviso no corre |
| `digest_recipients` | Configuración → Avisos | Quién recibe el resumen diario | Vacío significa "nadie": el resumen no sale y la corrida igual cierra bien |
| `correo_pausado:fee_reminder` | Configuración → Avisos (interruptor, sólo superadmin) | Pausa el recordatorio de vencimiento de cuota | **El valor de fábrica: pausado** |
| `correo_pausado:application_payment_reminder` | Ídem | Pausa el recordatorio de pago a solicitudes | **El valor de fábrica: pausado** |
| `correo_pausado:board_digest` | Ídem | Pausa el resumen diario a la Comisión | El valor de fábrica: activo |
| `correo_pausado:report_board_alert` | Ídem | Pausa la alerta de reporte nuevo a la Comisión | El valor de fábrica: activo |
| `elecciones_en_curso` | Padrón electoral | Bloquea cambios de categoría durante el acto eleccionario | Cuenta como apagada |
| `reempadronamiento_proceso_id` | El propio proceso, al convocarse | Cuál es el proceso de re-empadronamiento vivo | El alta pública no queda suspendida y el botón del re-empadronamiento no aparece; el tablero lo denuncia en rojo |

El lector de configuración compara de forma **estricta** contra el valor booleano
verdadero: la cadena `"true"`, el número `1` y el valor nulo cuentan como apagado.

Las cuatro claves `correo_pausado:*` son la excepción a "si falta, apagada" y se leen con
otra función (`resolvePause`, en el catálogo de correos). **Una fila ausente, o con un
valor que no es booleano, vale lo que dice el catálogo**: pausado para los dos
recordatorios, activo para los otros dos. Por eso no hay siembra ni migración, y una base
nueva de desarrollo arranca igual que producción. **Reanudar escribe `false`; nunca borra
la fila**, porque borrarla devolvería el correo a su valor de fábrica. Cada fila guarda
quién la tocó y cuándo, y cada cambio deja un asiento de auditoría (T7, capítulo 9). El
mailer lee la clave **sin caché y en cada envío**, así que pausar o reanudar rige desde el
envío siguiente, sin desplegar ni reiniciar. Quien escriba una clave `correo_pausado:*` de
cualquier otro correo no consigue nada: ninguna parte del código la lee.

La división que atraviesa el archivo: las páginas públicas leen con caché —etiqueta
`config`, invalidada por las acciones que escriben— y **toda guarda lee directo, sin
caché**, porque un valor verdadero viejo dejaría crear solicitudes después de apagar la
llave.

Hay una cuarta forma de configuración que no vive acá: el **valor de la cuota**. Desde el
Módulo 4 la tabla `fee_values` es la única fuente de montos y los planes de Mercado Pago
son referencia. Un valor nuevo se registra desde Configuración → Tesorería y **nunca se
edita**: se asienta otro encima, como un acta (capítulo 10.1).

## Dónde está en el código

`src/lib/config-keys.ts` (módulo puro, sin un solo import), `src/lib/config.ts`,
`src/lib/cache-tags.ts`, `src/app/admin/configuracion/actions.ts`; para la pausa de
correos, `src/lib/email/kinds.ts` (el catálogo) y `src/lib/email/pauses.ts` (el lector).

---

# 4. Producción

## 4.1 El servidor

Es un servidor compartido con otros sistemas. SIGeV corre como un usuario propio del
sistema, `sigev`, sin contraseña y sin acceso por SSH: su carpeta es `/srv/sigev`, la
aplicación está en `/srv/sigev/app` y la mantiene su propio PM2 (servicio `pm2-sigev`),
con el proceso `sigev` atendiendo solo en `127.0.0.1:3006`. MariaDB corre en el host, no
en contenedor, y es compartida. El dominio es `vecinalciudadela.ar`. Al servidor se entra
por SSH al puerto 2222 como root, y todo lo de la aplicación se corre como `sigev`: root
no ejecuta nada de `/srv/sigev`, porque lo que está ahí lo puede cambiar el usuario de la
aplicación.

El puerto y la dirección **viven en `deploy/ecosystem.config.cjs`**
(`start -p 3006 -H 127.0.0.1`) y en el script `start` de `package.json`, no en el archivo
de entorno: ninguna variable los gobierna, una prueba exige que los dos coincidan, y si
alguien cambia el puerto, Nginx pasa a proxear hacia un puerto muerto. La dirección es
`127.0.0.1` literal a propósito: Next arma con ese valor el origen al que se pide a sí
mismo la página de destino de una acción de servidor que redirige, como el ingreso.

**PM2 corre una sola instancia, y no se toca.** El proyecto asume un único proceso: los
candados por documento y los limitadores de frecuencia viven en memoria. Subir `instances`
los multiplicaría y cada réplica tendría su propio conteo. El servicio `pm2-sigev` está
habilitado en systemd, así que la aplicación levanta sola tras un reinicio del servidor.
Tiene un tope de memoria de 1 GB: si lo pasa, PM2 la reinicia.

Dónde queda cada cosa en el servidor, con su dueño y sus permisos, está en
`docs/infra/runbook.md`, sección 1.

## 4.2 Nginx

Nginx 1.18.0 —no soporta la directiva `http2 on;`, hay que usar la forma vieja en la línea
de escucha—. Tres bloques de servidor: el puerto 80 redirige a HTTPS, el subdominio `www`
redirige a la raíz, y el real proxea a `http://127.0.0.1:3006`. Cinco piezas que no son
opcionales:

- Un cuerpo máximo de 15 MB, por las portadas, los documentos y los anexos.
- La cabecera `X-Forwarded-Proto` en `https`: sin ella Auth.js cree que la petición es HTTP
  y rompe las cookies de sesión.
- Las **22 líneas de rangos de Cloudflare** con la cabecera de IP real, **dentro del bloque
  de servidor**, no globales. Sin eso la dirección remota es el borde de Cloudflare, todos
  los visitantes comparten una IP y cinco intentos fallidos de cualquiera dejan afuera al
  barrio entero. Es además la única fuente de dirección IP del proyecto: los asientos de
  auditoría la leen de `X-Real-IP`, que Nginx sobrescribe.
- Vaciar la cabecera de IP que manda el cliente antes de proxear, para que sólo valga la que
  resolvió el módulo de IP real.
- La regla que devuelve **404 a todo `/api/cron/`**: las tareas programadas llaman a la
  aplicación desde el mismo servidor, y desde internet esa ruta no existe.

El archivo vive en el repositorio, `deploy/nginx/vecinalciudadela.ar.conf`, y se instala
desde una copia de root, con `nginx -t` y **recarga, nunca reinicio**: hay otros sistemas en
producción en el mismo servidor. El procedimiento está en `docs/infra/runbook.md`, 4.9.

## 4.3 Cloudflare

Plan gratuito, con proxy activo. Ahí viven el DNS, el certificado de origen propio del
dominio y el encabezado de transporte estricto, que se prende en SSL/TLS → Edge
Certificates. Tres consecuencias operativas:

1. **Corta la conexión al origen a los ~100 segundos y devuelve 524**, a cualquier pedido
   que entre desde internet. Las tareas programadas ya no pasan por ahí: llaman a la
   aplicación por `127.0.0.1` (capítulos 6.1 y 6.2).
2. **El firewall de aplicación puede bloquear una subida sin dejar rastro en el servidor.**
   Es el capítulo 9.3.
3. Las portadas de noticias se sirven por una ruta pública con caché inmutable, así que el
   borde las cachea; es contenido público y así está previsto.

## 4.4 Servicios externos

**Brevo** entrega el correo transaccional por SMTP. El dominio autenticado es el mismo del
sitio, y la dirección remitente tiene que estar verificada en Brevo o el envío se rechaza.

**Turnstile** protege los formularios públicos anónimos: el alta y el reenvío de su enlace
de retome, el ingreso, la recuperación de contraseña, el primer paso del re-empadronamiento
y el primer paso de los reportes. Los formularios que se abren con un token de un solo uso
no lo llevan: el token ya es la barrera.

**Mercado Pago** corre con credenciales **productivas desde el 22/08/2026**. Dos cosas que
cuesta caro no saber: el panel de webhooks tiene **dos solapas**, prueba y producción, y un
token de aplicación de una cuenta de prueba dispara por la productiva, así que con una sola
configurada el silencio es total y nada se encola; y **nunca se prueban cobros en
producción**, porque ahí la plata es de un vecino. El circuito se ejercita en local con
cuenta de prueba y túnel (`docs/11` Parte J).

## 4.5 Lo que se hornea en el build

El build fija en el artefacto dos variables: la dirección pública del sitio (`AUTH_URL`) y
la clave pública del captcha. Cambiar cualquiera de las dos exige **volver a construir**: un
reinicio de PM2 no alcanza, hay que volver a desplegar.
Si el build sale con el dominio equivocado, el sitio publica sus URLs canónicas hacia otra
dirección y se desindexa solo.

## Dónde está en el código

`package.json` (script `start`), `deploy/ecosystem.config.cjs`, `deploy/scripts/deploy.sh`,
`deploy/nginx/vecinalciudadela.ar.conf`, `next.config.ts`, `src/lib/turnstile.ts`,
`src/lib/mp/gateway.ts`, `src/lib/email/transport.ts`. Cloudflare no vive en el
repositorio: está en `docs/10` §1.

---

# 5. Desplegar

## 5.1 El script

El despliegue es basado en Git: se empuja a GitHub, se trae en el servidor, se construye y
se recarga el proceso. Lo hace `deploy/scripts/deploy.sh`, que corre como el usuario
`sigev` —se niega a correr con otro— y de a un despliegue a la vez. Los comandos para
lanzarlo están en `docs/infra/runbook.md`, 4.1: primero el backup previo, y después el
script desprendido de la sesión, con su salida en un archivo de log, para que un corte de
luz o de la conexión no lo deje a la mitad.

| Paso | Por qué |
|---|---|
| Revisar el archivo de entorno | Las tres carpetas (`UPLOADS_DIR`, `RECEIPTS_DIR` y `BACKUP_DIR`) tienen que ser rutas absolutas de carpetas que existen. Si no, frena **antes de cambiar nada** |
| `git pull --ff-only` | Nunca un merge en el servidor. Con el repositorio parado en un commit anterior, que es una vuelta atrás, no trae nada |
| `npm ci` | **A secas**, sin podar las dependencias de desarrollo: el `postinstall` genera el cliente con el CLI de Prisma y la semilla corre con `tsx`. Las dos son dependencias de desarrollo, y podarlas rompe el despliegue |
| `npx prisma migrate deploy` | Aplica lo que falte. **Nunca `db push`** |
| `NODE_ENV=production npx prisma db seed` | Crea las claves de configuración que estrena cada módulo. Va **antes** del build porque el alta pública se prerenderiza leyendo los textos legales |
| Borrar `.next/cache/fetch-cache` | La caché de datos del sitio público sobrevive a la compilación y no tiene vencimiento: se borra para que las páginas se armen leyendo la base |
| `npm run build` | Acá se hornean las dos variables del capítulo 4.5 |
| `pm2 startOrReload` y `pm2 save` | Recarga el proceso en el PM2 de `sigev` con el entorno nuevo, y lo deja registrado para el próximo reinicio del servidor |
| Verificación | Espera a que la aplicación conteste y exige: la portada y el ingreso en 200, la guarda de las tareas programadas en 401 sin secreto y en 400 con la cabecera, y el puerto escuchando solo en `127.0.0.1` |

La variable de entorno de producción se pone **sólo en la línea de la semilla**, sin
exportar: exportarla haría que el `npm ci` de arriba dejara de instalar las dependencias de
desarrollo. Es cinturón y tirantes sobre la guarda real, que es el opt-in explícito de las
cuentas de prueba.

El script termina con una línea que empieza con `Listo:` y dice el commit desplegado. Tres
cosas que conviene saber:

- Corre de principio a fin **la versión que había antes** de traer el código. Si un cambio
  trae un script de despliegue nuevo, primero se trae el código y después se despliega.
- Mientras compila, de uno a tres minutos, la aplicación vieja sigue corriendo pero ya sin
  sus archivos: el sitio puede dar errores. Se despliega en un horario tranquilo.
- Lo que cambie en `deploy/` fuera del código de la aplicación —el crontab, los scripts de
  backup, el archivo de Nginx— **no se aplica con el despliegue**: son pasos aparte del
  runbook.

## 5.2 El backup previo

**Backup primero, siempre, haya o no migración.** Lo hace `/etc/sigev/backup-predeploy.sh`,
la copia de root de `deploy/backup/sigev-backup-predeploy.sh`: vuelca sólo la base del
sistema, la comprime y la cifra con la misma clave del backup nocturno, la vuelve a abrir y
exige que la última línea del volcado empiece con `-- Dump completed`. **Si no, ese archivo
no cuenta como backup y no se sigue.** Guarda los últimos diez en
`/var/backups/sigev-predeploy/`, una carpeta de root que está fuera de la del backup
nocturno a propósito: la limpieza y la subida de cada noche recorren aquella. Y nunca pisa
un backup que ya existe: si ya hay uno de ese mismo minuto, frena antes de volcar.

Después, el despliegue normal: `migrate deploy` aplica las migraciones que falten, en
orden, en el mismo script de siempre.

## 5.3 Verificación post-despliegue

El script ya verifica lo suyo. Desde afuera, vale para cualquier despliegue (`docs/10`
§4.6):

```bash
curl -sI https://vecinalciudadela.ar | grep -i 'content-security-policy'
curl -sI https://vecinalciudadela.ar | grep -i 'strict-transport-security'
curl -s  https://vecinalciudadela.ar/robots.txt | tail -2
```

La política de seguridad de contenido tiene que llegar **entera**: la emite Next y tiene que
sobrevivir a Nginx y a Cloudflare. Si el encabezado de transporte estricto vuelve vacío,
falta prenderlo en Cloudflare. Y la última línea del archivo de robots apunta al sitemap:
**si dice otro dominio, el build se hizo con la base equivocada** y hay que rehacerlo. El
cuarto paso no es un comando: entrar a `/ingresar` desde el navegador, porque las dos claves
del captcha cierran el panel entero y la pública se hornea en el build.

Cada fase tuvo además su verificación propia, y sirven de modelo. El **Módulo 7** (§4.9)
trajo tres migraciones, la última con un relleno que **renumera** lo ya enviado, y cierra
con una consulta que comprueba que ningún reporte enviado quedó sin número. La **fase 4D**
(§4.10) trajo una migración aditiva y una verificación **por pantalla**. El arreglo de
**pagos ajenos** (§4.11) no trajo migración y se verifica con una corrida manual de la
conciliación. El patrón es siempre el mismo: qué migra, qué se mira en la base, qué se mira
en una pantalla.

## 5.4 Volver atrás

Son dos cosas distintas, y casi siempre alcanza con la primera.

**Volver atrás el código** es desplegar un commit anterior con el mismo script: se para el
repositorio del servidor en ese commit y se corre el despliegue, que en ese estado no trae
código nuevo (`docs/infra/runbook.md`, 4.2). No deshace las migraciones: si el despliegue
malo traía una, se consulta antes.

**Volver atrás la base** es restaurar un backup, y reemplaza la base entera
(`docs/infra/runbook.md`, 4.8). El riesgo real **no** es tipear mal el nombre del backup —un
archivo inexistente frena el procedimiento— sino **elegir el backup equivocado**: uno viejo
que sí existe se restaura sin chistar y se lleva puesto todo lo posterior. Por eso son tres
tiempos y no uno: **listar** los candidatos con su fecha y elegir mirando; **comprobar** que
el elegido descifra y que su última línea trae la fecha esperada; y recién ahí
**restaurarlo**, en un bloque que antes guarda el estado actual, detiene la aplicación,
carga el volcado y la vuelve a arrancar. Si la comprobación no dice lo esperado, se frena
ahí: todavía no se tocó nada.

Hay una trampa anotada al volver atrás el código: volver a un commit previo a los cuatro
espacios de actividades sólo es seguro mientras no exista ninguna actividad en los dos
espacios nuevos; con filas así en la base, el código viejo devuelve 500 en la página pública
de actividades.

## 5.5 Reglas que no se rompen

De `docs/10` §4.3 y del runbook: nunca un borrado o una actualización con un marcador de
posición dentro de un bloque copiable; nunca `prisma db push`; nunca un backup sin
verificar; no tocar `instances` de PM2; no se prueban cobros en producción; PM2 siempre como
el usuario `sigev` y nunca como root; y root no ejecuta ni compila nada de `/srv/sigev`.

> Corolario operativo, medido: tras un cambio de `next.config.ts` hay que **reiniciar el
> servidor de desarrollo antes de medir cabeceras**. Una configuración vieja en el proceso
> mostró la política global en una ruta que tiene la suya y pareció un error de código que
> no existía.

## Dónde está en el código

`deploy/scripts/deploy.sh`, `deploy/ecosystem.config.cjs`,
`deploy/backup/sigev-backup-predeploy.sh`, `prisma/migrations/`, `next.config.ts` y
`tests/deploy-files.test.ts`, que vigila esos archivos y el runbook. Los comandos están en
`docs/infra/runbook.md`; el diario de cada fase, en `docs/10` §4.

---

# 6. Tareas programadas

## 6.1 Las cinco tareas y el backup

Las cinco tareas de la aplicación están en el crontab del usuario `sigev`, y su fuente es
`deploy/cron/sigev.crontab`. El backup es la única línea del crontab de root, porque vuelca
también las bases de otros dos sistemas del servidor.

| Hora AR | Qué | Qué hace | Cuándo saltea |
|---|---|---|---|
| 00:30 | `/api/cron/accrual` | Devenga las cuotas del mes vencido | Todos los días salvo el 1° |
| 03:17 | `/api/cron/reconcile` | Conciliación de cinco pasos con Mercado Pago | Nunca |
| 04:00 | `/etc/sigev/backup.sh` | Backup (no es un endpoint; crontab de root) | Nunca |
| 07:30 | `/api/cron/digest` | Purga de retención de reportes y resumen diario a la Comisión | Sin novedades |
| 08:05 | `/api/cron/applications` | Recordatorio de pago a los 3 días y expiración a los 7 de una solicitud de alta | Nunca |
| 10:00 | `/api/cron/reminder` | Recordatorio de vencimiento de la cuota del mes | Todos los días salvo el último del mes |

Las expresiones horarias, en el mismo orden: `30 0 * * *`, `17 3 * * *`, `0 4 * * *`,
`30 7 * * *`, `5 8 * * *` y `0 10 * * *`.

Cada corrida efectiva escribe una fila en `cron_runs` con su resumen y deja un asiento de
auditoría. El devengo y el recordatorio llevan siempre el campo de forzado en el resumen,
también en falso: si sólo apareciera al forzar, la pantalla no podría separar una corrida
automática de una fila vieja sin el campo.

**El resumen de tres tareas trae un contador `paused`**: el recordatorio de vencimiento
(`reminder`), el mantenimiento de solicitudes (`applications`) y el resumen diario
(`digest`). Cuenta los correos que **no salieron porque ese tipo está pausado** en
Configuración → Avisos. No es un error: la corrida cierra en 200 y la pantalla de salud no
se pinta. Como los dos recordatorios **nacen pausados**, en una base sin tocar es lo normal
que `reminder` diga `sent: 0` y `paused` con tantos como socios con deuda y casilla, y que
`applications` diga `reminded: 0` y `paused` con las solicitudes que estaban en su ventana.
La alerta de reporte nuevo se pausa también, pero no la dispara ninguna tarea: queda sin
contar en ningún lado.

Forma de cada línea del crontab de `sigev`:

```bash
17 3 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/reconcile --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-reconcile.log 2>&1
```

Cuatro decisiones que se leen en esa línea:

- **Llama a la aplicación desde el mismo servidor**, por `127.0.0.1:3006`. No pasa por
  Cloudflare ni por Nginx, que desde internet contesta 404 a `/api/cron/`.
- **El secreto no está en la línea de comandos**, donde cualquier usuario del servidor lo
  vería mientras corre: `curl` lee la cabecera entera del archivo `/srv/sigev/.cron-header`,
  que sólo puede leer `sigev`.
- **Cada corrida deja dos líneas en su propio log**: la fecha, y la respuesta con su código
  entre corchetes. Sin la opción que hace fallar a `curl` ante un error, a propósito: el
  cuerpo de un 207 o de un 500 tiene que quedar escrito.
- **El signo de porcentaje va escapado y fuera de las comillas.** En un crontab, un
  porcentaje sin escapar corta el comando. Una prueba controla eso, las cinco horas y que
  cada ruta exista.

El minuto 17 y no en punto es deliberado: el rechazo por frecuencia de Mercado Pago es
cuota compartida entre clientes y a las horas redondas se amontonan las tareas de todo el
mundo. El tiempo máximo generoso también: la primera corrida de mantenimiento arrastra el
atraso y cada expiración con suscripción cancela en serie contra la API. **Un timeout no es
un fallo**: la corrida siguiente termina lo que quedó, y no hay que relanzar en bucle. El
crontab se instala entero desde el archivo del repositorio, mostrando antes la diferencia
con el instalado (`docs/infra/runbook.md`, 4.7).

## 6.2 Cómo se leen las respuestas

Los cuatro códigos significan lo mismo en los cinco endpoints: **200** es corrida sin
errores; **207** es que corrió entera pero algún paso falló, y es la **única señal** de que
la red de seguridad se rompió (no es "casi 200"); **401** es que el secreto de la cabecera
no coincide con el del archivo de entorno; **503** es que `CRON_SECRET` no está definida.

Dos reglas de lectura del log:

- **Un salteo es una corrida sana.** Las tres respuestas de salteo —no es día 1, no es el
  último día del mes, no hay novedades— **no escriben fila**, a propósito: la pantalla de
  salud muestra la última corrida **efectiva**, y 29 filas vacías por mes taparían la única
  que importa.
- **Lo que pasó de verdad está en la tabla de corridas.** Hasta la mudanza al usuario `sigev` las
  tareas se llamaban por el dominio, y Cloudflare cortaba a los ~100 segundos con un 524
  aunque la corrida siguiera en el servidor. Llamando por `127.0.0.1` ese corte ya no
  existe.

Todas las tareas abren su fila **antes** de trabajar: si el proceso muere, queda sin fecha
de fin y la pantalla la muestra como "Quedó colgada", que es distinto de haber corrido mal.
Los asientos de auditoría van **sin datos personales**.

## 6.3 Las dos escotillas y la sonda

El devengo y el recordatorio actúan un solo día del mes. Si esa corrida se pierde, sin
escotilla el devengo recién se recuperaba al mes siguiente y el aviso de ese mes no salía
nunca. Las dos viajan detrás del **mismo secreto**: no hay barrera nueva. Se disparan en el
servidor, como el usuario `sigev`, con los comandos de `docs/infra/runbook.md`, 4.7; desde
afuera ya no se puede.

Qué esperar y qué cuidar:

- **Una corrida forzada sí es una corrida**: deja fila y se ve en la pantalla de salud, y
  volver a correr el devengo no duplica nada (la segunda vez crea cero cuotas).
- El tope de mes tiene rango derivado —piso en el primer mes que la foto de deuda no cubre,
  techo en el mes vencido— y fuera de rango es un **400 con el rango en el cuerpo**, no un
  silencio ni un 500. Los parámetros se validan antes de mirar el calendario.
- Sólo se aceptan los valores `1` y `true`; cualquier otro es 400, y un parámetro mal
  escrito se ignora en silencio. La lista blanca es deliberada: leer un cero como "forzar"
  sería lo contrario de lo que escribió el operador.
- El recordatorio **adapta el texto por calendario, no por el parámetro**, y avisa por el
  período que corresponde al día en que se lo corre: perdido el aviso de septiembre y
  forzado en octubre, avisa octubre.
- **Pausar no cuenta como haber avisado.** Un correo pausado no deja fila en
  `notifications`, y la dedupe del recordatorio mensual mira esas filas: después de
  reanudar, `?force=1` manda el aviso del mes aunque la corrida del día ya haya pasado
  (`paused` en lugar de `sent`). Lo que no salió mientras estuvo pausado **no se recupera
  solo**.

De esa validación sale una **sonda que no corre nada**: con un valor que la aplicación no
acepta, el devengo responde 400 si el secreto de la cabecera es el correcto y 401 si no,
cualquier día y sin tocar la base. El script de despliegue la manda al final de cada
despliegue, y así se entera si la cabecera y el archivo de entorno dejaron de coincidir.

El resumen diario **no tiene escotilla**: corre todos los días y su ventana es el día
anterior, así que forzarlo sería remandar lo mismo.

## Dónde está en el código

`src/app/api/cron/*/route.ts`, `src/lib/cron/auth.ts` (la guarda común, con comparación de
tiempo constante), `src/lib/treasury/accrual.ts`, `src/lib/treasury/reminder.ts`,
`src/lib/mp/reconcile.ts`, `src/lib/reports/retention.ts`, `deploy/cron/sigev.crontab` y
`tests/deploy-files.test.ts`. Qué responde cada tarea está en `docs/11` Parte H; los
comandos, en `docs/infra/runbook.md`, 4.7.

---

# 7. Backups

## 7.1 Qué hacen los scripts

Hay dos, y los dos los corre root desde copias propias en `/etc/sigev`: root no ejecuta
nada de la carpeta de la aplicación, que el usuario `sigev` puede modificar.

**El nocturno** (`deploy/backup/sigev-backup.sh`, instalado como `/etc/sigev/backup.sh`)
corre a las 04:00. Todo lo que crea nace legible sólo por root, e instala una trampa de
error que dice **en qué línea** se cortó —sin ella un fallo a mitad de camino sale mudo
salvo por el código de salida—. Vuelca **tres bases** (la del sistema y las de otras dos
aplicaciones del mismo servidor, que no tienen ningún otro backup) en una carpeta privada
que se borra siempre al salir, las cifra con GPG simétrico AES256 y las sube a Google
Drive. Recién después empaqueta las subidas y los recibos, los cifra y los sube. Poda local
y remota a **30 días**, la remota **acotada a los archivos cifrados**, porque sin ese filtro
barrería cualquier archivo del destino. Y escribe el sello `LAST_OK` con la fecha y hora
UTC, legible por la aplicación.

Tres decisiones del script que conviene conocer:

- **Las bases van primero y se respaldan siempre.** Si falta la carpeta de subidas o la de
  recibos, termina con error después de haber subido las bases y **sin** escribir el sello:
  la pantalla de salud lo marca cuando pasan 26 horas sin un backup completo.
- **No crea ninguna carpeta.** Como root, una carpeta nueva quedaría de root y la aplicación
  perdería la escritura.
- **En la carpeta de trabajo sólo quedan archivos cifrados.** La aplicación puede leer esa
  carpeta, por el sello. Los volcados sin cifrar de las tres bases existen sólo mientras dura
  la corrida, en una subcarpeta `.trabajo-*` de root que la aplicación no puede abrir y que
  se borra siempre al salir.

No tiene candado: dos corridas a la vez pisarían los mismos archivos. A mano se corre lejos
de las 04:00. **El previo a cada despliegue** es el del capítulo 5.2.

Ese sello es lo que lee la pantalla de salud, y por eso `BACKUP_DIR` tiene que apuntar
exactamente a la carpeta que el script escribe. Si no está, el panel dice "sin configurar";
si apunta a otra carpeta, dice "sin rastro", que es peor porque parece un backup roto.

## 7.2 Restaurar

Para restaurar la base del sistema desde un backup —el previo a un despliegue o el de una
noche— y para recuperar archivos subidos, los procedimientos están en
`docs/infra/runbook.md`, 4.8. El criterio es el del capítulo 5.4.

Para una restauración completa hay un antecedente con una lección cara: el rearmado de la
base del 22/08/2026 **perdió las actividades cargadas a mano**. De todas las tablas, sólo
seis sobreviven a un rearmado desde los archivos de datos: configuración, usuarios, roles,
asignación de roles, actividades y noticias. Las dos últimas son contenido cargado desde el
panel y **no hay ningún archivo que las reponga**. El procedimiento está en `docs/10` §4.2
y arranca por apagar el alta pública y no usar el panel hasta terminar.

Con datos reales cargados —278 socios, 3076 cuotas, recibos emitidos— el rearmado **no se
vuelve a correr nunca**: no hay forma de des-importar.

## Dónde está en el código

`deploy/backup/sigev-backup.sh`, `deploy/backup/sigev-backup-predeploy.sh`,
`src/lib/admin/health-backup.ts` (el lector del sello) y `tests/deploy-files.test.ts`, que
corre los dos scripts con programas de mentira.

---

# 8. La pantalla de salud

`/admin/salud` es de **superadmin**; un administrador común ni siquiera tiene la sección en
la barra lateral. Tiene un banner de veredicto arriba y cuatro pestañas: **Tareas** (las
cinco tareas programadas), **Infraestructura** (el backup y el estado de Mercado Pago),
**Dinero** (la bandeja de cobros sin conciliar, divergencias de monto y débitos vivos de
socios dados de baja) y **Correo** (avisos fallidos, recibos pendientes de envío y accesos
trabados).

## 8.1 Dos niveles de veredicto y una categoría aparte, historia

Es la decisión de diseño que hace que la pantalla sirva. El veredicto tiene **dos** niveles.
**Actuar** es algo roto **con una salida concreta que lo apaga**: es el único rojo, y lo
único que cuenta para el punto rojo de cada pestaña. **Revisar** son ausencias, colas
normales y cruces sanos. Fuera del veredicto queda una tercera categoría, **historia**: los
contadores acumulativos —total histórico de la bandeja, de divergencias, de fallidos—,
redactados como contexto y **nunca como trabajo pendiente**: un contador sin ventana ni
acción que lo baje enseña a ignorar el tablero, y el proyecto ya lo corrigió tres veces.

## 8.2 Las varas de cada tarea

El período esperado **no es el intervalo del crontab**, porque tres de las cinco tareas
corren todos los días y actúan uno solo: 24 horas para la conciliación y el mantenimiento
de solicitudes, **24 × 31 horas** para el devengo y el recordatorio, y 24 × 7 para el
resumen diario. Una tarea se marca "Hace mucho que no corre" recién al **doble** de su
período. Medir a
las cinco con la misma vara pintaría de rojo tres tareas sanas 29 días de cada 30.

Los cinco estados, con el texto que muestra la pantalla: **Al día**, **Terminó con
errores**, **Hace mucho que no corre**, **Quedó colgada** (empezó y no terminó, a partir de
las dos horas abierta) y **Nunca corrió**.

## 8.3 Si se ve X, hacer Y

| Lo que dice la pantalla | Qué significa | Qué hacer |
|---|---|---|
| Devengo en "Nunca corrió" y ya pasó un día 1 | La línea del crontab de `sigev` falta o falló | Mirar el crontab y el log de la tarea; correr la escotilla (capítulo 10.2) |
| Una tarea en "Terminó con errores" | Cerró en 207 | Abrir el resumen de la corrida, que dice qué ítem falló |
| Una tarea en "Quedó colgada" | Empezó y el proceso murió | Revisar el log de la aplicación de esa hora; volver a correrla si tiene escotilla |
| Backup "sin configurar" | Falta `BACKUP_DIR` | Agregarla y volver a desplegar: el script de despliegue la exige |
| Backup "sin rastro" | La variable apunta a otra carpeta, o el script instalado es anterior al sello | Comprobar a mano que el archivo de sello exista antes de sacar conclusiones |
| Backup "no se puede leer" | El sello está pero la aplicación no tiene permiso | Lo roto son los permisos de la pantalla, **no** el backup: la carpeta tiene que ser legible por el grupo `sigev` y el sello, por todos |
| Bandeja con filas pendientes | Cobros que no se pudieron imputar | Resolverlos desde Tesorería → Sin conciliar; es trabajo normal, no una falla |
| Firmas rechazadas en 24 h | El secreto del webhook no coincide con el panel de Mercado Pago | Cotejar las dos solapas del panel contra el archivo de entorno |
| Avisos fallidos o recibos sin enviar | Fallos reales de envío, con su **código**, o envíos diferidos por el tope de correos | Reenviar desde la propia pantalla o desde el recibo (capítulo 10.5) |
| "N correos pausados" en la pestaña Correo, o `paused` en el resumen de una tarea | Ese tipo de correo está pausado, por decisión o por su valor de fábrica; no es una rotura | Nada. Para reanudar, Configuración → Avisos; para recuperar el recordatorio, capítulo 10.2 |

Un punto que ahorra un susto: **un bloqueo por lista blanca de correo no es un fallo**. Se
cuenta aparte y no escribe fila roja. Si contara, en un entorno con la lista puesta una sola
corrida dejaría unas 160 filas rojas y la pantalla nacería inservible. (Los contadores de
producción muestran que ahí no bloquea nada desde al menos el 30/09/2026: deducido de las
corridas, el archivo de entorno no se leyó.)

**Un correo pausado tampoco es un fallo**, y la pantalla lo trata igual de neutro. En la
pestaña **Correo**, arriba del panel de avisos, aparece una línea sin color de alerta:
"N correos pausados: … Cuántos no salieron lo dice cada tarea.", con un enlace a
Configuración → Avisos. No es un panel nuevo —la pantalla tiene siete— y no genera ni
"actuar" ni "revisar". Con algo pausado, el cartel verde deja de decir que no quedó ningún
email sin salir y dice que ninguno **falló** y que hay correos pausados; lo mismo el vacío
del panel de avisos fallidos. La cuenta de lo que no salió está en el contador `paused` del
resumen de cada tarea, en la pestaña **Tareas**. Como la pausa no escribe fila en
`notifications`, no hay nada por vecino.

## Dónde está en el código

`src/app/admin/salud/`, `src/lib/admin/health.ts`, `src/lib/admin/health-alerts.ts`,
`src/lib/admin/health-backup.ts`, `src/lib/admin/salud-tabs.ts`,
`src/components/admin/health-panels.tsx` (la línea de correos pausados).

---

# 9. Logs y diagnóstico

## 9.1 Dónde mirar

| Fuente | Comando o pantalla | Qué trae |
|---|---|---|
| Aplicación | `sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 50 --nostream'` | Errores y avisos del servidor |
| Tareas programadas | Los archivos `cron-*.log` de `/srv/sigev/logs/`, uno por tarea | Dos líneas por corrida: la fecha, y la respuesta con su código |
| Backup nocturno | `/var/log/sigev-backup.log` | Por noche, `[backup] OK` con la fecha; si se cortó, `[backup] FAILED at line …`, con el motivo o el error del paso que falló |
| Despliegues | Los archivos `sigev-deploy-*.log` de `/root/` | La salida entera de cada despliegue |
| Corridas | Pantalla de salud, o la tabla `cron_runs` | Cada corrida efectiva con su resumen |
| Webhooks | Tabla `webhook_events` | **Todo** aviso crudo recibido, con asunto, cuerpo, resultado y error |
| Avisos por correo | Tabla `notifications` | Estado de cada correo y el código del fallo |
| Auditoría | Tabla `audit_log` | Acciones sensibles: actor, entidad y detalle |

El PM2 de `sigev` tiene su propio rotador de logs (10 MB por archivo, diez archivos). Los
logs de las tareas no rotan: son dos líneas por corrida. No hay panel de espacio en disco.
Todos los comandos están en `docs/infra/runbook.md`, 4.4.

## 9.2 Qué no va a aparecer en los logs

Por Ley 25.326 el sistema enmascara antes de escribir. No es una omisión sino una decisión,
y conviene saberlo para no buscar lo que no está:

| Punto | Qué se guarda |
|---|---|
| Log de la aplicación | Mensaje con las direcciones enmascaradas y cortado a 200 caracteres: los errores de Nodemailer traen la dirección en claro dentro del mensaje |
| Fallo de un aviso | **Sólo el código** del fallo, nunca la dirección. Se escribe en un único lugar y cubre los doce puntos de llamada |
| Bloqueo por lista blanca y errores de disco | El motivo o el código del error; nunca la dirección ni la ruta absoluta |
| Auditoría de documentos y resúmenes de tareas | Identificadores, tipo, contadores, períodos y códigos: ni nombres, ni documentos, ni rutas |
| Búsquedas públicas por documento | El nombre enmascarado, del estilo "M****** P." |

Los errores de Mercado Pago pasan además por un formateador propio, porque el SDK **no lanza
objetos de error**.

## 9.3 El 403 que no deja rastro

**Síntoma**: una subida falla con un mensaje genérico de respuesta inesperada y un 403 en la
consola del navegador, y en el servidor **no aparece nada**: el log de la aplicación ni registra el
pedido.

**Reconocerlo en diez segundos**: las cabeceras traen el servidor de Cloudflare y su
identificador de traza, y el cuerpo es HTML de unos 3 kB. La clave es que **el código del
proyecto no produce 403 en una acción de servidor**: las acciones devuelven un error con
código 200 y el proxy redirige con 302.

**Caso real, 30/08/2026**: una regla administrada del firewall de aplicación bloqueó una
subida de 1,2 MB al panel de documentos, por un falso positivo. El arreglo en el plan
gratuito es una regla propia que saltea el conjunto administrado para esos envíos, con el
registro de coincidencias encendido. El costo, dicho con todas las letras: en ese plan **no
se puede saltear sólo esa regla**, se apaga el conjunto entero. Es aceptable en una ruta que
exige sesión de administrador; **no automáticamente aceptable en una ruta pública**.

Las cinco rutas que suben archivos son el alta, el re-empadronamiento, documentos, noticias
y la carga presencial de presentaciones. **Las dos primeras son públicas**, y ahí está el
pendiente anotado: revisar en el panel de seguridad de Cloudflare si esa regla bloqueó
alguna vez un envío del alta. Si lo hizo, hay un vecino que quiso asociarse y no pudo, y
**no hay otra forma de enterarse**.

Un síntoma vecino, en el otro extremo: el **rechazo por frecuencia** de Mercado Pago es
cuota compartida entre clientes, no un límite propio, y se dispara en las horas redondas. La
mitad del arreglo fue mover la conciliación al minuto 17; la otra mitad, el reintento
endurecido del módulo de reintentos. Verificado en producción el 30/08/2026.

## 9.4 Consultas de sólo lectura

```sql
SELECT id, topic, received_at, processed_at, result, error
FROM webhook_events ORDER BY id DESC LIMIT 20;
SELECT id, type, status, error, sent_at
FROM notifications WHERE status = 'failed' ORDER BY id DESC LIMIT 20;
SELECT id, created_at, user_id, action, entity, entity_id, detail
FROM audit_log WHERE entity = 'receipt' AND entity_id = 123 ORDER BY id DESC;
```

Responden, en ese orden: si llegó el aviso de Mercado Pago y qué se hizo con él; si salió el
correo y con qué código falló; y quién hizo qué sobre una entidad. En local van prefijadas
por `docker exec -i sigev-db mariadb …`.

## Dónde está en el código

`src/lib/log-safe.ts`, `src/lib/email/index.ts`, `src/lib/mp/retry.ts`, `src/lib/audit.ts`
y `src/lib/members/masked-name.ts`; el bloqueo de Cloudflare, en `docs/10` §4.8.

---

# 10. Runbooks

## 10.1 Registrar un valor de cuota nuevo

1. Entrar como **superadmin** a Configuración (`/admin/configuracion`), pestaña Tesorería.
2. Cargar el importe y la fecha desde la que rige; el acta es opcional. Guardar.
3. **El valor nunca se edita**: si el importe está mal, se registra otro encima, como un
   acta.
4. Verificar en Tesorería → Valores que la fila nueva aparezca con su vigencia.
5. Si hay suscripciones de Mercado Pago con importe divergente, esa misma pantalla ofrece el
   lote de actualización, que es de superadmin y pide confirmación explícita.

La vigencia se guarda al mediodía del día civil argentino y la lectura del valor vigente
compara contra el mediodía civil de hoy. Sin eso, un valor no regiría hasta las 09:00 y un
devengo de madrugada abortaría por falta de monto.

## 10.2 Correr un devengo o un recordatorio perdido

Los comandos son las dos escotillas de `docs/infra/runbook.md`, 4.7. Se corren en el
servidor, como el usuario `sigev`: desde afuera, Nginx contesta 404 a `/api/cron/`.

1. Esperar 200 y un resumen con el forzado en verdadero, en el log de la tarea.
2. Comprobar en la pantalla de salud que el devengo pasó de "nunca corrió" a su última
   corrida.
3. Volver a correrlo no duplica nada: la segunda vez crea cero cuotas.
4. Para el recordatorio, la otra escotilla. Avisa por el período que corresponde **al día
   en que se lo corre**: un aviso perdido de un mes no se recupera al mes siguiente.
5. Si el recordatorio estaba **pausado** cuando le tocó, la corrida cerró en verde con
   `sent: 0` y `paused` distinto de cero, y no dejó fila: no se recupera solo. Después de
   reanudar en Configuración → Avisos, la escotilla del recordatorio manda el aviso del mes.
   Con el correo todavía pausado, la escotilla corre igual y vuelve a decir `paused`.

## 10.3 Correr la conciliación a mano

El comando está en `docs/infra/runbook.md`, 4.7 ("Correr una tarea a mano").

1. **200** con la lista de errores vacía es lo esperado; **207** significa que corrió entera
   pero algo falló.
2. El resumen trae los contadores de cada paso, entre ellos el de pagos ajenos.
3. Un pago recuperado por esta vía queda **idéntico** a uno aplicado por el aviso que se
   perdió: la conciliación reutiliza el mismo procesador.
4. Si aparecen filas nuevas en la bandeja, se resuelven desde Tesorería → Sin conciliar.

## 10.4 Reenviar una invitación y dar de alta un usuario de gestión

1. Entrar como **superadmin** a Usuarios (`/admin/usuarios`). Los estados accionables son
   "invitado" e "invitación vencida"; el reenvío está en la ficha, sección Invitación, y
   deja asiento de auditoría.
2. **Un bloqueo por lista blanca de correo no cuenta como fallo**: si la lista estuviera
   definida, el correo no saldría aunque la pantalla no muestre un error. (En producción
   no bloquea nada desde al menos el 30/09/2026, deducido de las corridas.) La invitación
   es uno de los correos que **no se pueden pausar**.
3. Para un alta, Usuarios → Nuevo con nombre y correo. La cuenta nace con una contraseña
   aleatoria que **nadie conoce**: el acceso se obtiene canjeando el enlace de la
   invitación, que es de un solo uso.
4. Los roles se otorgan desde la ficha y son acumulables. Si la cuenta está desactivada al
   momento del canje, el canje se deshace para conservar el enlace.
5. Para quitar un rol hay dos guardas: nadie puede auto-degradarse de superadmin, y no se
   puede dejar al sistema sin ningún superadmin.

## 10.5 Regenerar o reenviar un recibo

1. Abrir el recibo en Tesorería → Recibos y su ficha. El PDF se sirve por una ruta
   autenticada que **audita cada visualización**.
2. El botón de reenvío manda el PDF por correo y deja asiento con el resultado, **salga o
   no**.
3. Si el archivo no está —porque se escribió en la carpeta equivocada, o porque el proceso
   murió después del commit—, el PDF es **regenerable**: el cobro ya quedó asentado en la
   base y el archivo se rehace al pedirlo.
4. Anular un recibo **no borra** el identificador del pago de Mercado Pago: si se borrara,
   un reenvío de la pasarela volvería a cobrar.

## 10.6 Correr el arreglo de motivos de baja

Pendiente operativo anotado del Módulo 6.

1. En el servidor, como el usuario `sigev` y desde la carpeta de la aplicación, primero en
   seco. Los dos comandos están en `docs/infra/runbook.md`, 4.10; root no corre scripts del
   repositorio.
2. Leer el informe: toca **dos columnas** y sólo de socios ya dados de baja, no cambia el
   estado societario de nadie —lo reporta como discrepancia— y **nunca apaga** un bloqueo de
   reingreso.
3. Aplicar con `--apply`, con el backup previo antes.
4. Por qué importa: un socio expulsado con motivo "mora" pasaría la puerta del alta pública.

## 10.7 Lanzar al público

**Borrar la lista blanca de correo es un paso manual** y no ocurre solo. Los contadores de
producción muestran que ya no bloquea nada desde al menos el 30/09/2026 (deducido de las
corridas; el archivo de entorno no se leyó).

1. **Confirmar que `EMAIL_ALLOWLIST` esté borrada** del archivo de entorno del servidor
   (`docs/infra/runbook.md`, 4.6); si no lo está, borrarla y volver a desplegar. Definida,
   ningún correo sale fuera de la lista, y pesa también sobre los recordatorios y el resumen
   diario.
2. **Cargar `digest_recipients`** en Configuración → Avisos con la dirección de la Comisión.
   Vacío significa que el resumen no se manda a nadie y la corrida igual cierra en verde.
3. **Reanudar, o decidir dejar pausados, los dos recordatorios** (el de vencimiento de cuota y
   el de pago a solicitudes) en Configuración → Avisos. **Nacen pausados** y la pantalla de
   salud es neutra con la pausa por diseño: nada va a avisar que siguen sin salir. Reanudar
   pide confirmación y no manda lo que no salió mientras estuvieron pausados.
4. **Prender `colaborador_habilitado`** el día que la Inspección General de Justicia
   oficialice el estatuto reformado. Hasta entonces, apagada.
5. Verificar que el archivo de entorno del servidor no pida las cuentas de prueba, con la
   comprobación de `docs/infra/runbook.md`, 4.6: no debe aparecer el opt-in, y a lo sumo la
   otra variable en falso (`docs/10` §4.0).
6. Correr la verificación post-despliegue del capítulo 5.3.

## Dónde está en el código

`src/app/admin/configuracion/actions.ts`, `src/app/admin/usuarios/actions.ts`,
`src/app/admin/tesoreria/recibos/[id]/actions.ts`, `src/lib/treasury/fee-values.ts`,
`scripts/fix-withdrawal-reasons.ts`.

---

# Documentos relacionados

**De esta serie:** T1 visión y panorama; T2 arquitectura y código; T4 modelo de datos; T5
tesorería y Mercado Pago; T6 módulos de dominio; T7 seguridad, privacidad y calidad. Y los
manuales de usuario M1 (operador de la Comisión), M2 (socio) y M3 (vecino).

**Documentación de proyecto**, en `docs/`: `docs/03` es el diseño original de
infraestructura, y lo que dice de dos entornos y de la tabla de tareas programadas es
historia; `docs/07` trae los módulos con sus criterios de aceptación y el checklist de
lanzamiento; `docs/09` es el relevamiento del servidor del 17/08/2026, con varios puntos
pendientes sin confirmación posterior.

`docs/infra/runbook.md` es **la fuente de todos los comandos de servidor de este
documento**: dónde queda cada cosa, desplegar, volver atrás, los logs, el archivo de
entorno, las tareas programadas, los backups y Nginx. `docs/10-runbook-dominio-produccion.md`
conserva la historia del dominio y lo propio de cada despliegue: §3 variables, §4.2 el
rearmado, §4.3 las reglas, §4.4 a §4.11 las verificaciones por fase, §4.6 la verificación
general y §4.8 el bloqueo de Cloudflare. Y `docs/11-preparacion-mp-sandbox-turnstile.md`:
Parte H, qué responde cada tarea programada; Parte J, el entorno de prueba de Mercado Pago.
