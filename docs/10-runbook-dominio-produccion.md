# 10 — Runbook: poner el sitio en `vecinalciudadela.ar`

Cómo se publicó SIGeV en el dominio productivo, y lo propio de cada despliegue
que vino después. Es historia y explicación: **los comandos para operar el
servidor están en `docs/infra/runbook.md`**, y se copian de ahí.

Desde la mudanza al usuario `sigev` (`docs/infra/runbook.md`, sección 3) la app ya
no corre como root: corre como el usuario `sigev`, vive en **`/srv/sigev/app`** y
la mantiene su propio PM2 (servicio `pm2-sigev`), solo en **`127.0.0.1:3006`**. Al
servidor se entra con `ssh vps-ciudadela` (root, puerto **2222**, IP
**167.86.71.102**). Donde este documento cuenta un paso hecho como root en la
carpeta vieja (`/root/dev/ciudadela`), cuenta cómo se hizo en su momento.

> **Antes de empezar, decidir si corresponde.** `docs/07-plan-de-etapas.md` ata el
> lanzamiento público a la oficialización de la IGJ. Todo lo de este runbook se
> puede dejar preparado antes (el dominio puede apuntar y el sitio quedar
> accesible con ASOCIATE apagado), pero publicarlo es una decisión de la Comisión,
> no un paso técnico. Todo despliegue —éste y los que sigan— va a
> `vecinalciudadela.ar` con el procedimiento de la sección 4: **el staging
> `sigev.redaccion.ar` se dio de baja el 20/08/2026** y hay un solo entorno.

---

## 0. Punto de partida (verificado por DNS el 20/08/2026)

Buena parte del trabajo ya está hecha. Lo que **ya funciona** y no hay que tocar:

| Ítem | Estado |
|---|---|
| Delegación en NIC.ar | ✅ `jocelyn.ns.cloudflare.com` / `logan.ns.cloudflare.com` |
| Zona en Cloudflare | ✅ activa y resolviendo |
| Brevo (correo saliente) | ✅ dominio autenticado, DKIM `b1`/`b2.vecinalciudadela-ar.dkim.brevo.com` resolviendo |
| SPF | ✅ `v=spf1 include:_spf.mx.cloudflare.net include:spf.brevo.com ~all` |
| DMARC y `brevo-code` | ✅ publicados |
| Envío real | ✅ verificado el 19/08/2026 desde `notificaciones@vecinalciudadela.ar` |

Lo que **falta**, y es todo lo que cubre este runbook:

1. El registro **A** de la raíz y de `www` — hoy el dominio **no resuelve a
   ninguna IP**, así que la web no apunta a ningún lado (sección 1).
2. La configuración de **SSL/TLS** y el **certificado de origen** (sección 1).
3. El **server block de Nginx** en el VPS (sección 2).
4. `AUTH_URL` y las credenciales productivas de MP en el `.env` del VPS, más el
   **re-build** que eso obliga (secciones 3 y 4).

---

## 1. Cloudflare

### 1.1 Registros DNS

La zona ya tiene 9 registros (correo). **Hay que agregar exactamente dos**, los
del web, en **DNS → Records → Add record**:

| Tipo | Nombre | Contenido | Proxy | TTL |
|---|---|---|---|---|
| A | `vecinalciudadela.ar` (o `@`) | `167.86.71.102` | **Proxied** 🟠 | Auto |
| A | `www` | `167.86.71.102` | **Proxied** 🟠 | Auto |

**No tocar los 9 que ya están** (los CNAME `brevo1`/`brevo2._domainkey`, los tres
MX de `route*.mx.cloudflare.net`, y los TXT de SPF, DMARC, `brevo-code` y
`cf2024-1._domainkey`): son los que sostienen el correo, que hoy funciona.

### Por qué proxied y no «DNS only», como cbinfraestructura.ar

`cbinfraestructura.ar` corre en el mismo VPS con la nube **gris**, y es una
configuración válida — pero SIGeV **no** debe copiarla, porque los dos sitios
resuelven el TLS de manera distinta:

| | cbinfraestructura.ar | SIGeV |
|---|---|---|
| Proxy | DNS only 🔘 | **Proxied 🟠** |
| Certificado | Let's Encrypt (Certbot) en el VPS | **Cloudflare Origin** |
| Quién termina el TLS público | el VPS | Cloudflare |

Tres razones por las que SIGeV va proxied:

1. **El certificado de origen de Cloudflare solo sirve proxied.** No lo valida
   ningún navegador: lo valida Cloudflare. Con la nube gris el visitante recibe
   un certificado no confiable. Si se prefiriera la nube gris, habría que usar
   Certbot como cbinfraestructura y saltear el paso 1.3.
2. **El staging funcionaba así** (`sigev.redaccion.ar`, con el Origin wildcard de
   `redaccion.ar`), y el server block de producción es el mismo patrón. Ese entorno
   se dio de baja el 20/08/2026; queda como referencia de la configuración, no como
   un lugar al que desplegar.
3. **HSTS la emite Cloudflare, no la app** — decisión tomada en el Módulo 2 y
   escrita en `next.config.ts`. Con la nube gris nadie la emite.

De yapa: el proxy oculta la IP del origen, que además hospeda otras cinco
aplicaciones.

> ⚠️ El proxy naranja **obliga** al bloque `set_real_ip_from` de la sección 2.
> Sin él, `$remote_addr` es el edge de Cloudflare, todos los visitantes comparten
> IP y el limitador de intentos del login deja afuera a cualquiera después de
> cinco fallos de otro. No es opcional.

`google-site-verification` no hace falta: es específico de cbinfraestructura.ar.

### 1.2 SSL/TLS

1. **SSL/TLS → Overview → Full (strict)**. No usar «Flexible»: rompe el circuito
   HTTPS y deja a Auth.js viendo las peticiones como HTTP.
2. **SSL/TLS → Edge Certificates**:
   - **Always Use HTTPS**: ON.
   - **HSTS**: ON (`max-age` 6 meses, incluir subdominios). La app **no** emite
     HSTS a propósito: la termina Cloudflare, que es quien ve el TLS.
   - **Minimum TLS Version**: 1.2.

### 1.3 Certificado de origen

**SSL/TLS → Origin Server → Create Certificate**, con los hostnames
`vecinalciudadela.ar` y `*.vecinalciudadela.ar`, validez 15 años. Cloudflare
muestra el certificado y la clave **una sola vez**: copiarlos ahora.

En el VPS:

```bash
mkdir -p /etc/ssl/cloudflare
nano /etc/ssl/cloudflare/vecinalciudadela.ar.pem   # pegar el Origin Certificate
nano /etc/ssl/cloudflare/vecinalciudadela.ar.key   # pegar la Private Key
chmod 600 /etc/ssl/cloudflare/vecinalciudadela.ar.key
```

---

## 2. Nginx en el VPS

El archivo es `/etc/nginx/sites-available/vecinalciudadela.ar`, y su copia vive en
el repo: **`deploy/nginx/vecinalciudadela.ar.conf`**. Es el mismo patrón del server
block de staging, con el certificado propio del dominio. Tres cosas que conviene
saber antes de leerlo:

- **Manda la cabecera `X-Robots-Tag: noindex, nofollow`**, y es temporal: se quita
  el día del lanzamiento (`docs/07`). El `robots.txt` que emite la app ya bloquea
  `/admin`, `/mi` y `/api`.
- **El bloque `set_real_ip_from` es obligatorio** con el proxy naranja y va dentro
  del `server`, no es global: sin él `$remote_addr` es el borde de Cloudflare,
  todos los visitantes comparten IP y el limitador del ingreso no distingue a
  nadie.
- **`location /api/cron/` devuelve 404**: las tareas programadas llaman a la app
  desde el mismo servidor, por `127.0.0.1:3006`, y desde internet esa ruta no
  existe.

Cómo se cambia ese archivo (copia, diferencias, `nginx -t`, recarga y vuelta
atrás): `docs/infra/runbook.md`, 4.9.

`X-Forwarded-Proto https` es **obligatorio**: sin él Auth.js detrás del proxy
cree que la petición es HTTP y rompe el circuito de sesión.

Así se activó el 20/08/2026 (hoy un cambio de Nginx se hace con
`docs/infra/runbook.md`, 4.9):

```bash
ln -s /etc/nginx/sites-available/vecinalciudadela.ar /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx   # reload, NUNCA restart
```

---

## 3. Variables de entorno

El `.env` del servidor es `/srv/sigev/app/.env` (`600`, del usuario `sigev`) y lo
edita Mariano: `docs/infra/runbook.md`, 4.6. Lo que tiene que decir:

```bash
AUTH_URL=https://vecinalciudadela.ar
MP_ACCESS_TOKEN=<credenciales PRODUCTIVAS>
MP_WEBHOOK_SECRET=<productivo>
UPLOADS_DIR=/var/sigev/uploads
RECEIPTS_DIR=/var/sigev/recibos
MAIL_FROM="Asoc. Vecinal del Barrio Ciudadela <notificaciones@vecinalciudadela.ar>"
```

Cuatro cosas que no avisan si están mal:

- **`AUTH_URL` se hornea en el build.** De ahí salen `metadataBase`, las URLs
  canónicas, el `robots.txt` y el `sitemap.xml`. Cambiarla exige **re-buildear**;
  reiniciar PM2 no alcanza. Si el build sale con el dominio viejo, el sitio
  publica canonicals a otra dirección y se desindexa solo.
- **`ALLOW_LOCALHOST_BASE_URL` no puede estar activa.** Es una escotilla para el
  build local que desactiva la guarda que impide justamente ese error.
  La comprobación (`docs/infra/runbook.md`, 4.6, corrida como `sigev`) tiene que dar 0.
- **`UPLOADS_DIR` tiene que estar.** Si falta, la app cae en silencio a
  `./uploads` dentro del directorio del repo: las portadas de noticias se
  escriben ahí y se pierden en el próximo deploy, sin ningún error.
- **`RECEIPTS_DIR` tiene que estar** (fase 4A), por el mismo motivo y con la misma
  falla silenciosa: sin ella los PDFs de los recibos caen en `./recibos` dentro del
  repo, quedan fuera del backup y se pierden en el próximo deploy. El cobro no se
  pierde —el recibo vive en la base y el PDF es regenerable—, pero el archivo sí.

---

## 4. Despliegue en el VPS

Esta sección se reescribió el **23/08/2026** (fase 4B). Antes era el diario de un
despliegue puntual —el de la fase 4A, con su limpieza de datos de prueba y sus dos
imports fundacionales— y no servía para el siguiente. Ahora tiene el **procedimiento
real**: el deploy normal, el rearmado de la base desde cero, las reglas, y lo
específico de cada fase.

> **El diario completo del despliegue de la fase 4A** (limpieza paso a paso,
> `--prune`, import de deuda, las consultas de control) sigue disponible en el
> historial:
> `git show 61d1b11:docs/10-runbook-dominio-produccion.md`.
> No se repite acá porque **corrió una sola vez** y ya no se puede volver a correr:
> hoy la base tiene datos reales.

### 4.0 Antes del PRIMER `deploy.sh` sobre una base con socios reales

`deploy/scripts/deploy.sh` corre `npx prisma db seed` en cada despliegue. Antes de
que eso pasara por primera vez sobre la base con los socios reales se verificó a
mano que el `.env` del servidor no pidiera las cuentas de prueba. La comprobación
sigue valiendo y hoy está en `docs/infra/runbook.md`, 4.6: el `grep` de
`SEED_TEST_USERS` y `SEED_ALLOW_TEST_USERS`, corrido como `sigev`.

**Lo que tiene que devolver**: nada, o a lo sumo `SEED_TEST_USERS="false"`.
`SEED_ALLOW_TEST_USERS` no debe aparecer.

Por qué importa: `admin.prueba@sigev.local` es una cuenta **con rol admin y
contraseña conocida**. Sembrarla en producción es un backdoor de administrador
sobre el padrón real. Hoy el código ya falla cerrado —las cuentas de prueba exigen
el opt-in explícito `SEED_ALLOW_TEST_USERS="true"` (`prisma/seed-guard.ts`) y
`deploy/scripts/deploy.sh` corre el seed con `NODE_ENV=production`, que las prohíbe aunque el
opt-in estuviera—, así que el `grep` es la tercera capa, no la única. Se hace igual:
diez segundos contra el peor resultado posible.

### 4.1 Despliegue normal (cambios de código + migraciones)

Es lo que se hace **siempre**. Es repetible y no destruye nada. **Los comandos
están en `docs/infra/runbook.md`**:

| Qué | Dónde |
|---|---|
| Desplegar: qué va a entrar, el backup previo, `deploy/scripts/deploy.sh` y la comprobación | runbook, 4.1 |
| Volver atrás a un commit anterior | runbook, 4.2 |
| Si `deploy.sh` falla | runbook, 4.3 |
| Restaurar la base desde un backup | runbook, 4.8 |

Lo que no cambió con la mudanza, y por qué:

- **Backup primero, siempre**, aunque la migración parezca inofensiva. Hoy lo hace
  `/etc/sigev/backup-predeploy.sh`, que además comprueba que el volcado termine en
  `-- Dump completed`. Si falla, no se despliega.
- **Restaurar**: la falla peligrosa **no** es tipear mal el nombre —un archivo que
  no existe frena el bloque— sino **elegir el backup equivocado**. Uno viejo que sí
  existe se restaura sin chistar sobre la base viva y se lleva puesto todo lo
  posterior. Por eso el procedimiento del runbook primero **lista** los candidatos,
  después comprueba el elegido, y recién al final toca la base.

Paso por paso, lo que corre `deploy/scripts/deploy.sh`:

| Paso | Por qué |
|---|---|
| `git pull --ff-only` | nunca un merge en el servidor |
| `npm ci` | **sin** `--omit=dev`: `prisma` y `tsx` son devDependencies |
| `prisma migrate deploy` | aplica lo que falte. **Nunca `db push`** |
| `db seed` | claves nuevas de `configuration`; es idempotente y no pisa lo cargado |
| borrar `.next/cache/fetch-cache` | la caché de datos sobrevive a la compilación y no tiene vencimiento |
| `npm run build` | acá se **hornean** `AUTH_URL` y `NEXT_PUBLIC_TURNSTILE_SITE_KEY` |
| `pm2 startOrReload … --update-env` | recarga la app en el PM2 de `sigev`, con el `.env` nuevo |
| verificación | `/` e `/ingresar` en 200, la guarda de las tareas, y el puerto solo en `127.0.0.1` |

Hasta la mudanza al usuario `sigev` este apartado traía el backup, la línea de
despliegue y la restauración como bloques para pegar como root en la carpeta
vieja. Quedaron en el historial:
`git show 2fddbac:docs/10-runbook-dominio-produccion.md`.

> **Ojo con volver el código atrás desde el calendario de actividades.** Volver
> a un commit anterior a los cuatro espacios sólo es seguro **mientras no exista
> ninguna actividad de Cocina ni de Aulas**. En cuanto se cargue la primera, el
> código viejo arma la grilla con `historic` y `glass` nada más y esa fila le
> hace devolver **500 a `/actividades`**; el enum tampoco se revierte limpio con
> filas así en la base. Si ya hay actividades en esos dos espacios y necesitás
> volver atrás igual, primero borralas (o pasalas a un salón) desde
> `/admin/actividades`.

### 4.2 Rearmar la base desde cero (lo que se hizo el 22/08/2026)

**Cuándo se usa**: sólo para la **carga fundacional**, cuando lo que hay en el VPS
son datos de prueba y el padrón de verdad viene del Excel. **Ya se hizo una vez.**
Con datos reales cargados —278 socios, 3076 cuotas, recibos emitidos— **esto no se
vuelve a correr nunca**: no hay "des-importar".

Lo único que sobrevive son **seis tablas**: `configuration`, `users`, `roles`,
`user_roles`, `activities` y `news`. Las dos últimas son contenido cargado a mano
desde el panel — no hay archivo en `datos/` que las reponga, y así se perdieron las
actividades de prueba en el rearmado del 22/08/2026. Todo lo demás se rehace desde
los archivos de `datos/`. La suscripción del piloto **no** se rescata a propósito:
vuelve a aparecer en "Sin vincular" y se vincula desde el panel, que es el camino
que la fase 4B dejó hecho.

> **Quién corre cada bloque de este apartado.** Los de `mysql` y `mysqldump` se
> corren como root, que entra a la base sin contraseña desde su consola. Los que
> empiezan con `sudo -u sigev -H` corren como el usuario de la app, desde
> `/srv/sigev/app`: root no ejecuta nada de esa carpeta (`docs/infra/runbook.md`,
> 1.2). Este procedimiento se corrió una sola vez, el 22/08/2026, cuando la app
> todavía vivía en la carpeta de root.

**Antes de tipear nada**: apagá ASOCIATE desde `/admin/configuracion` y no uses el
panel hasta terminar. Una solicitud que entre en el medio es de un vecino de verdad
y se la lleva puesta el rearmado.

**Paso 1 — Backup cifrado, verificado.** Como el backup previo de entonces, más el tar de archivos, que el previo no cubre:

```bash
export STAMP=$(date +%F)

mysqldump --single-transaction --routines --databases sigev \
  | gzip \
  | gpg --batch --yes --symmetric --cipher-algo AES256 \
        --passphrase-file /root/.sigev_backup_pass \
        -o /root/backup-pre-rearmado-$STAMP.sql.gz.gpg

gpg --batch --quiet --decrypt --passphrase-file /root/.sigev_backup_pass \
    /root/backup-pre-rearmado-$STAMP.sql.gz.gpg | gunzip | tail -1

tar czf /root/backup-archivos-$STAMP.tar.gz -C /var/sigev uploads recibos
tar tzf /root/backup-archivos-$STAMP.tar.gz | wc -l
```

El `tail -1` tiene que decir `-- Dump completed on …` y el `wc -l`, un número mayor
que 0. **Si alguna de las dos falla, frená acá.**

**Paso 2 — Copiar las seis tablas a una base de rescate.** Abrí una sesión
interactiva (`mysql`) y dejala abierta hasta el paso 10: los pasos 2, 3, 5 y 10 son
SQL de la misma secuencia, y conviene correrlos de a uno con los conteos a la vista
para poder **frenar** en cuanto un número no dé.

```sql
CREATE DATABASE IF NOT EXISTS sigev_rescate
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE sigev_rescate.configuration LIKE sigev.configuration;
CREATE TABLE sigev_rescate.users         LIKE sigev.users;
CREATE TABLE sigev_rescate.roles         LIKE sigev.roles;
CREATE TABLE sigev_rescate.user_roles    LIKE sigev.user_roles;
CREATE TABLE sigev_rescate.activities    LIKE sigev.activities;
CREATE TABLE sigev_rescate.news          LIKE sigev.news;

INSERT INTO sigev_rescate.configuration SELECT * FROM sigev.configuration;
INSERT INTO sigev_rescate.users         SELECT * FROM sigev.users;
INSERT INTO sigev_rescate.roles         SELECT * FROM sigev.roles;
INSERT INTO sigev_rescate.user_roles    SELECT * FROM sigev.user_roles;
INSERT INTO sigev_rescate.activities    SELECT * FROM sigev.activities;
INSERT INTO sigev_rescate.news          SELECT * FROM sigev.news;

SELECT (SELECT COUNT(*) FROM sigev_rescate.configuration) AS config,
       (SELECT COUNT(*) FROM sigev_rescate.users)         AS usuarios,
       (SELECT COUNT(*) FROM sigev_rescate.roles)         AS roles,
       (SELECT COUNT(*) FROM sigev_rescate.user_roles)    AS user_roles,
       (SELECT COUNT(*) FROM sigev_rescate.activities)    AS actividades,
       (SELECT COUNT(*) FROM sigev_rescate.news)          AS noticias;
```

**Anotá esos seis números.** Son los que tienen que volver en el paso 5.

**Paso 3 — Base nueva.** Recién con los números anotados:

```sql
DROP DATABASE sigev;
CREATE DATABASE sigev CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

**Paso 4 — Esquema.** Sólo migraciones; el seed va **después** de restaurar, para
que reponga las claves nuevas sin pisar las cargadas:

```bash
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx prisma migrate deploy'
```

**Paso 5 — Restaurar las seis tablas.** El orden respeta las claves foráneas
(`user_roles` cuelga de las otras dos, y `news` de `users` por su `author_id`;
`activities` no cuelga de nada). **No hay `TRUNCATE` ni
`SET FOREIGN_KEY_CHECKS = 0`**: el paso 3 dejó la base vacía y ninguna migración
inserta filas, así que vaciarlas sería redundante — y un bloque copiable que borra
`users` y `configuration` es exactamente lo que no queremos que ande dando vueltas
en el documento por si alguien lo corre fuera de orden. Si acá algún `INSERT` se
queja de una clave duplicada, **frená**: significa que no estás sobre la base que
creaste en el paso 3.

```sql
INSERT INTO sigev.roles         SELECT * FROM sigev_rescate.roles;
INSERT INTO sigev.users         SELECT * FROM sigev_rescate.users;
INSERT INTO sigev.user_roles    SELECT * FROM sigev_rescate.user_roles;
INSERT INTO sigev.configuration SELECT * FROM sigev_rescate.configuration;
INSERT INTO sigev.activities    SELECT * FROM sigev_rescate.activities;
INSERT INTO sigev.news          SELECT * FROM sigev_rescate.news;

SELECT (SELECT COUNT(*) FROM sigev.configuration) AS config,
       (SELECT COUNT(*) FROM sigev.users)         AS usuarios,
       (SELECT COUNT(*) FROM sigev.roles)         AS roles,
       (SELECT COUNT(*) FROM sigev.user_roles)    AS user_roles,
       (SELECT COUNT(*) FROM sigev.activities)    AS actividades,
       (SELECT COUNT(*) FROM sigev.news)          AS noticias;
```

Los seis números tienen que ser los del paso 2.

> **Si un `INSERT … SELECT *` falla por cantidad de columnas**, es que una migración
> nueva le agregó una columna a esa tabla y el rescate tiene el esquema viejo. No es
> un problema del backup: enumerá las columnas comunes en las dos puntas
> (`SHOW COLUMNS FROM sigev.users;` y `SHOW COLUMNS FROM sigev_rescate.users;`) y
> repetí el `INSERT` con la lista explícita. Las columnas nuevas quedan con su
> default, que es lo correcto.

**Paso 6 — Seed.** Ahora sí, para que aparezcan las claves de `configuration` que
los módulos nuevos agregaron y el valor de cuota inicial si la tabla está vacía:

```bash
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && NODE_ENV=production npx prisma db seed'
```

**Paso 7 — Datos fundacionales**, en este orden (las calles primero: el padrón las
referencia):

```bash
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/import-calles.ts'
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/import-padron.ts --prune --yes'
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/import-deuda.ts'
```

`--prune --yes` borra del libro las fichas que **no** están en el Excel. Sobre una
base recién rearmada no hay ninguna para borrar, pero el flag se deja porque el
script exige que el Excel sea la verdad completa para poder podar, y esa
verificación de totales es la que queremos que corra.

**Paso 8 — Controles.** Los números tienen que dar exactamente esto:

```bash
mysql sigev -e "SELECT COUNT(*) AS socios FROM members;
SELECT COUNT(*) AS calles FROM streets;
SELECT COUNT(*) AS cuotas_import FROM fees WHERE origin='import';
SELECT COUNT(DISTINCT member_id) AS deudores FROM fees WHERE status='pending';
SELECT COUNT(*) AS usuarios FROM users;
SELECT COUNT(*) AS recibos FROM receipts;
SELECT COUNT(*) AS solicitudes FROM applications;
SELECT COUNT(*) AS actividades FROM activities;
SELECT COUNT(*) AS noticias FROM news;"
```

Esperado: **278 socios**, **40 calles**, **3076 cuotas**, **118 deudores**,
0 recibos y 0 solicitudes. `usuarios` no tiene un número fijo: tiene que dar **el
que anotaste en el paso 2**. `actividades` y `noticias` tampoco tienen un número
fijo: tienen que dar los que anotaste en el paso 2.

En el panel: `/admin/tesoreria/deudores` lista a los socios con deuda ordenados por
monto, y `/admin/tesoreria/valores` muestra los dos montos vigentes. Si dice
"Todavía no rige ningún valor", el seed no corrió: sin valor vigente no se puede
cobrar nada.

**Paso 9 — Volvé a prender ASOCIATE** en `/admin/configuracion` y confirmá en la
home pública que el botón volvió. Es fácil dejarlo apagado y enterarse por un
vecino.

**Paso 10 — Recién ahora, la limpieza.** Con los números dados y el panel mirado:

```sql
DROP DATABASE sigev_rescate;
```

y los backups del paso 1 se borran con `shred -u` cuando estés seguro, no antes.

### 4.3 Reglas que no se rompen

- **Nunca un `DELETE` o un `UPDATE` con un placeholder adentro de un bloque
  copiable.** Toda variable va arriba, en su propio `SET @var := …` o
  `export VAR=…`, antes de la sentencia que la usa.
- **Nunca `prisma db push`.** Migraciones siempre, y sólo `migrate deploy`.
- **Nunca un backup sin verificar.** Un `.sql.gz.gpg` que no se puede descifrar y
  cuya última línea no dice `-- Dump completed on …` no es un backup.
- **NO tocar `instances` de PM2** (`deploy/ecosystem.config.cjs`). El sistema asume
  **un solo proceso**: mutex por DNI, mutex por socio y rate limiters viven en
  memoria (`docs/03`).
- **PM2, siempre como `sigev`.** Todo comando de PM2 de SIGeV va con
  `sudo -u sigev -H bash -lc '...'`. Nunca `pm2` como root (el PM2 de root es de CB
  Infra, Hydro y sir), y nunca `pm2 kill`, `pm2 delete all`, `pm2 stop all` ni
  `pm2 update`. La lista completa está en `docs/infra/runbook.md`, 1.2 y 4.11.
- **Root no ejecuta nada de `/srv/sigev`, ni compila ahí.** Los scripts del repo se
  corren como `sigev` (`docs/infra/runbook.md`, 4.10).
- **No se prueban cobros en producción.** Desde el 22/08/2026 el dominio corre con
  credenciales productivas de Mercado Pago: ahí la plata es de un vecino. El
  circuito de pagos se prueba en el sandbox local (`docs/11` Parte J).

### 4.4 Específico de la fase 4B (Mercado Pago)

Es un **despliegue normal** (4.1): dos migraciones, nada destructivo, ningún import.
Lo que tiene de propio es lo de después.

**1. Migraciones que trae**: `20260822230724_add_module_4b_mercadopago` (columnas
nuevas de `mp_subscriptions` y `mp_unmatched_payments`; `plan_id` y `payer_email`
pasan a nullable) y `20260823132536_add_other_income` (tabla `other_incomes`, enum
`IncomeMethod`, cuarto valor `other_income` en `UnmatchedStatus`). Ninguna de las
dos toca `payments`, `fees`, `receipts` ni `receipt_sequences`.

**2. Variables de entorno**: **ninguna nueva**. Pero verificá dos cosas del panel de
Mercado Pago, porque de ellas depende que los débitos avisen (`docs/11` Parte D):

- El webhook productivo apunta a `https://vecinalciudadela.ar/api/webhooks/mp` y
  tiene tildados **"Planes y suscripciones" + "Pagos (legacy)"**. En una aplicación
  de tipo Suscripciones el panel **no ofrece "Pagos" a secas**: "Pagos (legacy)" es
  el tópico `payment` y manda el POST moderno firmado.
- **`MP_WEBHOOK_SECRET` del `.env` es la clave de la solapa productiva.** Si no
  coincide, MP entrega igual y **todo** muere en 401 sin que nada lo diga. Cómo se
  diagnostica: `docs/11` Parte I §8.

**3. Segunda línea del crontab** — la conciliación diaria. Sin ella no hay red si un
aviso de MP se pierde. Al desplegar la 4B se agregó al crontab de root, con el
secreto leído de un archivo de root; al desplegar la 4C las líneas pasaron a ser
seis (§4.5). **Desde la mudanza al usuario `sigev` las cinco tareas están en el
crontab de `sigev`** (`deploy/cron/sigev.crontab`): llaman a la app por
`127.0.0.1:3006` con el secreto en `/srv/sigev/.cron-header`, y el backup quedó
como única línea del crontab de root. Cómo se instala y cómo se comprueba:
`docs/infra/runbook.md`, 4.7.

**4. Vincular las dos suscripciones preexistentes**, desde
`/admin/tesoreria/suscripciones` (hace falta **superadmin**):

- `a69d4b7c9e65472bb46c0489897880af` → socio **14**
- `fa4a1ba0102c4c0d9fc772920154ed5c` → socio **306**

Verificación: el bloque "Vinculadas" muestra $6.000 y $3.000, sin badge de
divergencia. Es un paso del checklist de lanzamiento de `docs/07`.

**5. Correr la conciliación una vez a mano** y leer el resumen. Hoy se corre desde
el servidor, como `sigev`: `docs/infra/runbook.md`, 4.7 ("Correr una tarea a
mano", con `TAREA=reconcile`).

- **HTTP 200** = sin errores. **HTTP 207** = corrió entera pero algo falló, y el
  motivo está en `errors[]`. 207 no es "casi bien".
- **El `524` de Cloudflare ya no aplica.** Hasta la mudanza las tareas se llamaban
  por el dominio, y Cloudflare cortaba la conexión a los ~100 s con un 524
  **mientras la corrida seguía del lado del servidor**. Desde que se llaman por
  `127.0.0.1:3006`, el único tope es el `--max-time 900` del `curl`. Lo que pasó
  de verdad en una corrida está siempre en `cron_runs`.
- **Esto además cierra el único punto que no se pudo verificar en sandbox**: que
  `GET /v1/payments/search` **indexe** (en sandbox devuelve `total=0` aun sin
  filtros). Si el paso 1 responde sin error y con totales coherentes, el paso 1 de
  la conciliación queda confirmado. Anotalo.

**6. Mirar las pantallas nuevas**: `/admin/tesoreria` tiene ahora **Sin conciliar**,
**Suscripciones** y **Otros ingresos** además de Deudores, Efectivo, Recibos y
Valores; y la ficha de un socio con débito muestra su suscripción viva en la pestaña
Cuenta corriente.

**7. Lo que NO hay que hacer**: probar un cobro. El débito del socio 14 del
**10/09** es la verificación real, y tiene que entrar solo: `Payment.debit` + cuota
2026-09 + recibo + email. Si el webhook no llega, el reconcile de las 03:17 del
11/09 lo registra igual — para eso está.

### 4.5 Específico de la fase 4C (crons, notificaciones, salud, padrón electoral)

Es un **despliegue normal** (4.1): una migración aditiva, dos variables opcionales,
ningún import y ningún dato que se toque. Lo que tiene de propio es lo de después
— y una fecha.

> **La fecha dura: el cron de devengo tiene que estar arriba antes del
> 01/10/2026.** (Cumplida: la línea está en el crontab, confirmada con `crontab -l`
> el 11/09/2026.) Hasta esa fecha no hay ningún mes devengable (la foto de deuda
> cubre hasta agosto y septiembre recién vence el 01/10), así que desplegar antes
> **no crea nada** y es lo correcto. Desplegar **después** tampoco rompe nada: la
> primera corrida backfillea sola desde el piso de cobertura, así que un deploy del
> 05/11 crea septiembre **y** octubre en una sola pasada. Lo que sí es un problema
> es no desplegarlo: mientras el cron no esté en el crontab, los socios al día se
> muestran "al día" debiendo septiembre, porque no hay fila que contar.

**1. Migración que trae**: `20260824101648_add_module_4c_notifications`. Es
**estrictamente aditiva** —una columna nullable (`notifications.period CHAR(7)`) y
cuatro índices—, sin un solo `DROP` ni `MODIFY`. Verificada contra la base local por
`information_schema`, no sólo por `migrate status`. No toca `payments`, `fees`,
`receipts` ni `receipt_sequences`.

**2. Variables de entorno**: dos. Se agregaron al `.env` del servidor antes del
build, con estos valores: `BACKUP_DIR=/var/sigev/backups` y `MAIL_BATCH_CAP=50`.
Hoy el `.env` lo edita Mariano (`docs/infra/runbook.md`, 4.6).

- **`BACKUP_DIR`** tiene que ser **la misma carpeta que escribe el backup nocturno**
  (`deploy/backup/sigev-backup.sh`, que en el servidor corre desde su copia
  `/etc/sigev/backup.sh`; su carpeta de trabajo es `/var/sigev/backups`), porque lo
  que la pantalla lee es el sello `LAST_OK` que ese script deja ahí. Si no está,
  `/admin/salud` dice **"Sin configurar"**; si apunta a otra carpeta, dice **"Sin
  rastro"**, que es peor porque parece un backup roto. Desde la mudanza
  `deploy/scripts/deploy.sh` la exige: frena antes de cambiar nada si falta o si
  `sigev` no puede leer esa carpeta.
- **`MAIL_BATCH_CAP`** es el tope de correos **por corrida** (default 50; un 0 o
  basura cae al default). No es un tope de cobros: el presupuesto se consume siempre
  río abajo de la escritura del dinero.
- **`digest_recipients` NO es una variable de entorno.** Se carga desde
  `/admin/configuracion` (paso 4), como los ids de plan de Mercado Pago: cambiar
  quién recibe el resumen no puede exigir un deploy ni un `pm2 restart`.

**3. El deploy**, que es el de 4.1 sin nada agregado (backup previo primero).

Después del restart, **en este orden**:

**4. `/admin/salud` por primera vez** (hace falta **superadmin**; un admin común ve
una pantalla de bloqueo y ni siquiera tiene la sección en la lateral). Lo que tiene
que verse recién desplegado:

- `reconcile` y `applications` con su última corrida — `applications` empieza a
  escribir `cron_runs` en esta fase, así que su primera fila aparece recién con la
  corrida de las 08:05 del día siguiente;
- `accrual`, `reminder` y `digest` en **"Nunca corrió"**: es lo correcto antes de
  agregar las líneas del crontab;
- el backup en **"Al día"**. Si dice "Sin configurar", faltó `BACKUP_DIR` (paso 2);
  si dice "No se puede leer", el sello está pero el proceso de la app no tiene
  permiso sobre la carpeta — ahí lo roto son los permisos de la pantalla, no el
  backup. Si dice **"Sin rastro"**, comprobalo a mano antes de sacar conclusiones:
  `ls -l /var/sigev/backups/LAST_OK`. El sello lo escribe la versión del script que
  está en el repo desde el 17/08/2026; si el VPS quedó con una copia anterior, el
  archivo no existe y hay que actualizar el script, no el backup.

**5. Cargar `digest_recipients`** en `/admin/configuracion` (superadmin) con la
dirección de la Comisión. **Vacío = el resumen no se manda a nadie**, y la corrida
igual cierra en verde: `recipients: 0` no es un fallo.

**6. Las líneas del crontab.** Al desplegar la 4C quedaron **seis** en el crontab
de root: `reconcile` 03:17, backup 04:00, `applications` 08:05, `accrual` 00:30,
`digest` 07:30 y `reminder` 10:00. Desde la mudanza son cinco en el crontab de
`sigev` y la del backup en el de root (`docs/infra/runbook.md`, 4.7 y 4.8).

**7. Prueba en seco de los tres endpoints nuevos**, sin esperar al horario. Se
hizo con un `curl` a cada uno. La forma de hoy está en `docs/infra/runbook.md`,
4.7: la sonda que prueba el secreto sin correr nada, y "Correr una tarea a mano"
para `digest`.

`accrual` y `reminder` van a responder `{"skipped":"not_first_day"}` y
`{"skipped":"not_last_day"}` cualquier día que no sea el suyo, y **eso es lo
correcto**: prueban que el endpoint existe, que el secreto es el bueno y que la
guarda del día funciona. Los dos `skipped` no escriben en `cron_runs`, así que no
ensucian `/admin/salud`.

**`digest` es la excepción y conviene saberlo antes de tocarlo**: no tiene guarda de
calendario. Si el día anterior hubo alguna novedad, esta llamada **manda el resumen
de verdad** a lo que haya en `digest_recipients` y deja su fila en `cron_runs`. No
es un problema —es el correo que iba a salir a las 07:30 igual—, pero si preferís
una prueba inocua, corré este paso **antes** del paso 5, con la clave todavía vacía:
sin destinatarios cierra en verde con `recipients: 0`.

En los tres, sin la cabecera `Authorization` tiene que dar **401**; si `CRON_SECRET`
no está en el `.env`, **503**.

**8. La verificación que cerró la fecha dura.** El 01/10/2026, después de las
00:30, el devengo tenía que tener su corrida: la del día 1 **no** dice `skipped`,
dice el summary con `feesCreated`, y en `/admin/salud` el job "Devengo de cuotas"
pasa de "Nunca corrió" a su última corrida. Hoy el log del devengo es
`/srv/sigev/logs/cron-accrual.log` (`docs/infra/runbook.md`, 4.4). Si un día 1 no
corre, la escotilla está en el runbook, 4.7 ("Las dos escotillas"):
`POST /api/cron/accrual?force=1`, que se puede disparar cualquier día del mes y
**volver a correr sin duplicar nada**. Qué responde cada una: `docs/11` Parte H.

**9. Ojo con `EMAIL_ALLOWLIST`.** Mientras siga definida en producción, el
recordatorio y el resumen se bloquean para toda dirección que no esté en la lista.
Eso **no** ensucia `/admin/salud` —un bloqueo de allowlist se cuenta aparte y no
escribe `failed`, justamente para que el tablero no nazca en rojo— pero tampoco le
llega a nadie. Borrarla sigue siendo un paso del checklist de lanzamiento de
`docs/07`. El **devengo no manda correos**, así que es el único de los tres que
anda completo con la allowlist puesta.

**10. Lo que NO hay que hacer**: probar un cobro, como siempre (4.3). Y no hace
falta tocar nada de Mercado Pago: la fase no cambió credenciales, webhooks ni planes.

### 4.6 Verificación post-deploy (cualquier despliegue)

```bash
curl -sI https://vecinalciudadela.ar | grep -i 'content-security-policy'
curl -sI https://vecinalciudadela.ar | grep -i 'strict-transport-security'
curl -s  https://vecinalciudadela.ar/robots.txt | tail -2
```

- La CSP tiene que llegar entera (la emite Next y tiene que sobrevivir a Nginx y a
  Cloudflare).
- Si el HSTS vuelve vacío, falta prenderlo en Cloudflare (paso 1.2).
- La última línea del `robots.txt` es `Sitemap: https://…`: **si dice otro dominio,
  el build se hizo con el `AUTH_URL` equivocado** y hay que rehacerlo.

Y entrá a `/ingresar` desde el navegador: las dos claves de Turnstile cierran el
panel entero, y `NEXT_PUBLIC_TURNSTILE_SITE_KEY` se hornea en el build. `npm run
build` falla a propósito si falta alguna (guarda de `next.config.ts`), pero un
reinicio de la app con el `.env` mutilado sigue siendo posible.

### 4.7 Específico del módulo de documentos institucionales (estatuto, memorias, balances)

Es un **despliegue normal** (4.1): una migración aditiva, ninguna variable de
entorno nueva y ningún cron. Lo que tiene de propio es **un paso posterior que no
es opcional**.

> **El estatuto hay que importarlo, y en la misma sesión del deploy.** Entre el
> despliegue y la corrida del script, `/mi/documentos` se ve **vacía** para
> todo socio y el estatuto queda **inaccesible**: la ruta vieja
> (`GET /api/mi/estatuto`, que servía `datos/estatuto.pdf`) se **eliminó** en
> este módulo. Anotarlo como tarea suelta no alcanza — el proyecto ya tiene un
> script pendiente hace semanas justamente por no estar en este runbook
> (`scripts/fix-withdrawal-reasons.ts`, de la 6A).

**1. Migración que trae**: `20260830130453_add_institutional_documents`. Es
**estrictamente aditiva** —una tabla nueva, `institutional_documents`, con su
enum de tipo—, sin un solo `DROP` ni `MODIFY` sobre lo existente. No toca
`payments`, `fees`, `receipts` ni `members`.

**2. El deploy**, que es el de 4.1 sin nada agregado (backup previo primero).

**3. Importar el estatuto — INMEDIATAMENTE después del deploy.** Una sola vez (se
corrió el 30/08/2026). Los scripts del repo se corren como `sigev`
(`docs/infra/runbook.md`, 4.10):

```bash
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/import-estatuto.ts'
```

Copia `datos/estatuto.pdf` (viene en el repo) a `UPLOADS_DIR/institucional/` con
nombre `{uuid}.pdf`, crea la fila como **norma vigente** ("Estatuto social",
`featured`) y deja su asiento de auditoría. La primera vez imprime
`Estatuto importado como documento N (…, NNNNN bytes).`

Es **idempotente**: si ya hay una norma vigente no hace nada y lo dice
(`Ya existe una norma vigente ("…", id N). No se hace nada.`), así que
re-correrlo por error no duplica ni pisa nada. Si aborta con `ENOENT`, lo que
falta es el PDF fuente en el checkout — no se inventa nada: se revisa el
`git pull`.

**4. Verificación post-deploy.** Además de la de 4.6, dos cosas propias:

```bash
curl -sI https://vecinalciudadela.ar/api/mi/documentos/1 | grep -i 'content-security-policy'
```

Tiene que devolver **exactamente**:

```
content-security-policy: default-src 'none'; sandbox; frame-ancestors 'none'
```

Sin cookie de sesión la ruta responde **403**, y está bien: la cabecera la pone
`headers()` de `next.config.ts` y viaja igual, así que el id da lo mismo. **Éste
es el único lugar donde esa CSP se puede medir de verdad**: el handler la emite
en su `Response`, pero Next copia las cabeceras de `headers()` con `setHeader`,
que **REEMPLAZA**, y sin la entrada específica de la ruta lo que llega es la CSP
larga del sitio (la que nombra `script-src`, Mercado Pago y Turnstile). Si ves
ésa, la entrada específica no entró en el build.

Y entrá a **`/mi/documentos`** con una cuenta de socio: arriba tiene que verse
"Estatuto social" como norma vigente destacada, y el CTA tiene que abrir el PDF.
Una pantalla vacía con el `EmptyState` significa que faltó el paso 3.

**5. Lo que NO hay que hacer**: borrar `datos/estatuto.pdf` del repo. Queda como
fuente histórica; el sistema deja de leerlo, pero el script lo necesita si alguna
vez hay que reimportar sobre una base rearmada (4.2).

### 4.8 Cloudflare bloquea una subida y no queda rastro en el servidor

**Síntoma**: al subir un archivo desde el panel, la pantalla falla con
`An unexpected response was received from the server` y en la consola del
navegador se ve un **403** contra la URL de la página. En el servidor **no aparece
nada**: el log de la app (`docs/infra/runbook.md`, 4.4) no registra el request,
porque nunca llegó a la aplicación.

**Cómo se reconoce, en 10 segundos.** En la pestaña Red del navegador, cabeceras
de respuesta del request que falló:

- `server: cloudflare` y un `cf-ray` → lo cortó Cloudflare en el borde.
- `content-type: text/html` con ~3 kB → es la página de bloqueo, no una respuesta
  de Next (la app habría devuelto `text/x-component`).

**Nuestro código no produce 403 en una server action**: las actions devuelven
`{ error }` con 200, y el proxy de autenticación **redirige** (302). Un 403 crudo
sobre una ruta de página es siempre de una capa anterior.

**Cómo saber qué regla fue.** Panel de Cloudflare → **Security → Events**,
filtrando por el `cf-ray` del request. El evento nombra la regla.

**El caso del 30/08/2026** (`cf-ray a335aa9628afaf5f`): la regla administrada
**"React - Leaking Server Functions - CVE:CVE-2025-55183"** bloqueó la subida de
un balance de 1,2 MB. Era **falso positivo**: los parches de ese CVE salieron en
react 19.0.4 / 19.1.5 / 19.2.4, el proyecto corre 19.2.8, y el runtime RSC que
Next 16.3.1 empaqueta es `19.3.0-canary-…-20260731`. No somos vulnerables.
Cloudflare subió el límite de inspección de cuerpo a 1 MB en diciembre de 2025 y
eso disparó una ola de falsos positivos: cuanto más binario viaja en un POST, más
chances de que una secuencia matchee la firma. Por eso fallaba **ese** archivo y
no los balances más chicos.

**El arreglo, en plan Free.** El ruleset administrado no se edita (el botón dice
"Upgrade plan"), pero se puede saltear desde una **custom rule**, que corre antes:

- **Security rules → Custom rules → Create rule**
- Expresión:

```
http.request.method eq "POST" and starts_with(http.request.uri.path, "/admin/documentos")
```

- Acción **Skip**, marcando **solo** `All managed rules`. Las otras tres
  (`All remaining custom rules`, `All rate limiting rules`,
  `All Super Bot Fight Mode Rules`) van **sin marcar**.
- `Log matching requests` **encendido**: es como se comprueba que la regla trabaja.

Aplicado así el 30/08/2026 (regla `docs-subida`), la subida entró sin modificar el
archivo.

**Lo que esto cuesta, dicho con todas las letras.** En Free no hay forma de
saltear *solo* la regla del CVE: se apaga el ruleset administrado **entero** para
esos POST. Es aceptable en `/admin/documentos` porque exige sesión de admin y
porque el CVE está descartado; **no es automáticamente aceptable en las rutas
públicas**.

**Las cinco rutas que suben archivos** (las dos primeras son **públicas**):

| Ruta | Formulario |
|---|---|
| `/asociate` | foto del DNI del alta web |
| `/reempadronate` | documentación de la presentación |
| `/admin/documentos` | documentos institucionales |
| `/admin/noticias` | portada de la noticia |
| `/admin/reempadronamiento/presencial` | carga presencial |

**Pendiente asociado**: revisar en Security → Events si esa regla bloqueó alguna
vez un POST a `/asociate`. Si lo hizo, hay un vecino que intentó asociarse y no
pudo, y **no hay ninguna otra forma de enterarse**: el request no llega a la app,
así que no deja ni log ni asiento de auditoría.

---

### 4.9 Específico del Módulo 7 (Reportes)

Es un **despliegue normal** (4.1): ninguna variable de entorno nueva, ninguna línea
nueva de crontab, ninguna dependencia nueva y ningún cambio en Nginx. Lo que tiene de
propio son **tres migraciones**, una carpeta que nace sola, y una verificación de
cabeceras que sólo se puede hacer contra el servidor.

**1. Las migraciones que trae — son TRES.** Las dos primeras salieron con el módulo
(desplegadas el 03/09/2026); la tercera vino después y **renumera**.

- `20260901212840_add_reports` — **estrictamente aditiva**: dos tablas nuevas
  (`reports`, `report_files`), una columna nullable en `notifications` (`report_id`) y
  tres valores **al final** del enum `NotificationType`. No toca `payments`, `fees`,
  `receipts` ni `members`.
- `20260902112958_report_minute_restrict` — cambia una sola FK: `reports.filed_minute_id`
  pasa a `ON DELETE RESTRICT`, para que no se pueda borrar el acta con la que se asentó
  el tratamiento de una iniciativa. Es un `DROP`+`ADD` del constraint sobre una tabla
  que en ese momento estaba **vacía**.
- `20260903203910_report_public_number` — el **N° público** del reporte (columna
  `reports.number`, única, NULL en los borradores) y la tabla `report_sequences` (una
  fila; misma disciplina que `receipt_sequences`, REG-33). Hasta acá el N° que veía el
  vecino era el `id`, y como la fila nace como borrador en el paso 1 del wizard, cada
  wizard abandonado se llevaba un número: el primer reporte real de producción salió
  como "N° 16". Trae un **backfill**: renumera lo ya enviado (`status <> 'draft'`) como
  1..N en orden de `submitted_at`, y deja la secuencia en N. **Consecuencia visible**:
  el reporte que la web mostraba como N° 16 pasa a ser el **N° 1** en la ficha, en el
  PDF, en la lista del socio y en cualquier correo que salga desde entonces. Si ese
  número ya se le comunicó a alguien, cambió; decidirlo antes, no descubrirlo cuando un
  vecino llame.

`deploy/scripts/deploy.sh` aplica las que falten, en orden (corre `npx prisma migrate deploy` como `sigev`).
No hay nada que correr a mano. Después de la tercera, **una verificación de
dos líneas** que cierra la única rama silenciosa del backfill (que la variable de
sesión no sobreviva entre sentencias y el `sql_mode` no sea estricto):

```bash
mysql sigev -e "SELECT COUNT(*) AS sin_numero FROM reports WHERE status <> 'draft' AND number IS NULL; SELECT last FROM report_sequences;"
```

`sin_numero` tiene que ser **0** y `last` igual a la cantidad de reportes no-borrador.
Si `sin_numero` no es 0, parar: el backfill no corrió como debía y el próximo envío
chocaría contra el índice único.

Ojo con la búsqueda del panel: el texto todo dígitos busca el **N° público**, no el
`id`. Un id anotado en un papel dejó de servir como término de búsqueda.

**2. El deploy**, que es el de 4.1 sin nada agregado (backup previo primero).

**3. Lo que cambia en el servidor sin que haya que tocar nada.**

- **Archivos**: los reportes escriben en `UPLOADS_DIR/reports/{id}/`, que se **crea a
  demanda** bajo la carpeta de subidas que ya existe (`/var/sigev/uploads`). No hay que
  crearla ni cambiarle permisos, y el backup nocturno (`deploy/backup/sigev-backup.sh`) ya la cubre porque respalda
  `UPLOADS_DIR` entero.
- **Cron**: el del resumen diario (`30 7 * * *`, `/api/cron/digest`) **ahora además
  purga** antes de juntar las novedades. No es una línea nueva de crontab: es un paso
  más adentro del mismo endpoint. Su respuesta JSON pasa a traer un objeto `retention`
  —también los días sin novedades, que responden `{"skipped":"no_news", …}`—.
- **Cabeceras**: las **dos entradas de `Permissions-Policy`** (`/reportes/:path*` y
  `/mi/solicitudes/reportes/:path*`, con `geolocation=(self)` para el botón "Usar mi
  ubicación") y las **tres de `Content-Security-Policy`** (las dos rutas de archivos y
  la del PDF) viven en `next.config.ts` y se hornean en el `npm run build`. **Nginx no
  se toca.**
- **Turnstile**: el paso 1 del wizard público lleva el widget, con **las mismas claves**
  que ya usan ASOCIATE y `/ingresar`. No hay clave nueva que cargar.

**4. Verificación post-deploy.** Además de la de 4.6:

```bash
curl -sI https://vecinalciudadela.ar/reportes | grep -i 'permissions-policy'
curl -sI https://vecinalciudadela.ar/api/admin/reportes/1/pdf | grep -i 'content-security-policy'
```

- El `permissions-policy` de `/reportes` tiene que decir `geolocation=(self)`. Si dice
  `geolocation=()` —la global—, la entrada específica no entró en el build y el botón
  "Usar mi ubicación" no va a funcionar en ningún navegador.
- El del PDF tiene que devolver **exactamente**:

```
content-security-policy: default-src 'none'; sandbox; frame-ancestors 'none'
```

  Sin cookie de sesión la ruta responde **403** y la cabecera viaja igual, así que el id
  da lo mismo. Es el mismo control —y la misma trampa— que el de documentos
  institucionales (4.7): el handler emite su CSP en la `Response`, pero Next copia las
  cabeceras de `headers()` con `setHeader`, que **REEMPLAZA**, y sin la entrada
  específica lo que llega es la CSP larga del sitio. Si ves ésa, la entrada no está en
  el build. **Medido, no supuesto**: en desarrollo este mismo control dio la CSP global
  hasta reiniciar el server con la config nueva.

Y desde el navegador, en la misma sesión del deploy:

- **`/reportes`** responde y muestra la silueta del barrio y los dos contadores del año.
- **`/admin/solicitudes`** muestra la pestaña **Reportes** con su contador.
- Un **reporte de prueba entero** —de punta a punta, con las dos caras del DNI, una foto
  y la ubicación— usando **una de las dos casillas de la `EMAIL_ALLOWLIST`** como email
  de quien reporta: tienen que llegar el acuse y el aviso a la Comisión. Después,
  **marcarlo presentado** y **bajar su PDF** desde la ficha, comprobando que el PDF sale
  con el mini-mapa. Al terminar, desestimarlo o borrarlo de la base: es una prueba, no
  un reclamo de un vecino.
- El **cron del resumen** responde con `retention` en el JSON. Ojo: correrlo a mano
  **manda el resumen del día si hay novedades**, así que se hace una sola vez y sabiendo
  que el correo sale.

**5. El WAF de Cloudflare — pendiente de los primeros días.** Revisar
**Security → Events** filtrando por POST a `/reportes` durante la primera semana. El
wizard sube imágenes desde el navegador del vecino, que es exactamente el patrón que ya
disparó un falso positivo de la regla de React en el panel. Si una subida se bloquea, el
procedimiento es el de **§4.8**, con una salvedad que cambia el criterio: **`/reportes`
es una ruta pública y anónima**, así que la excepción tiene que ser lo más angosta
posible (esa ruta y ese método, nunca la regla entera) y no se abre ninguna por
adelantado. Un 403 sin rastro en el log de la app es Cloudflare, no la app.

### 4.10 Específico de la fase 4D (reparto de un cobro entre socios)

Trae **una migración** (`20260910202715_payment_split`: columna
`payments.split_of_payment_id` + FK + índice, y el valor `partial` en el enum de
`mp_unmatched_payments.status`). `deploy/scripts/deploy.sh` la aplica; no hay backfill ni script.

Nota de entorno **local** (no del VPS): medido en este repo el 10/09/2026,
`npx prisma migrate dev` **no regeneró el cliente**. No está confirmado por qué (la
sospecha es la combinación de Prisma 7 con `prisma.config.ts`, sin verificar); lo
práctico es correr `npx prisma generate` a mano después de migrar, o el tipo de
`splitOfPaymentId` no existe y `tsc` falla por algo que ya está en la base.

Verificación post-deploy:

1. `/admin/tesoreria/sin-conciliar` abre y lista la fila de $ 18.000 del 08/09 como
   Pendiente.
2. Resolverla: agregar a los dos socios (aparecen como "Recomendados" por el email del pagador), 2
   cuotas al socio y 1 a la socia, Revisar → Confirmar. Tienen que salir **dos
   recibos consecutivos** y la fila quedar **Aplicado** con las dos partes. Ojo con
   la suma: los importes vienen prellenados con n × valor vigente y tienen que dar
   **exactamente** $ 18.000; si el valor del día no cierra en esa cuenta, se ajustan
   a mano hasta que el total quede en cero sin asignar.
3. Abrir cada recibo: leyenda "Parte de un pago de $ 18.000,00…" y medio
   "Mercado Pago". `/admin/salud` no cambia de veredicto.
   `/admin/salud` cuenta ahora las filas Parciales como pendientes.
4. Si algo sale mal a mitad del reparto, **no hay estado intermedio**: es una sola
   transacción. Revisar el log de la app (`docs/infra/runbook.md`, 4.4) por
   `[treasury]` y volver a intentar desde la misma fila.

### 4.11 Específico del arreglo de pagos ajenos en la conciliación (11/09/2026)

Sin migración ni variable de entorno: un despliegue normal (§4.1). Antes o
después, en la bandeja, **descartar** la fila de $ 94,88 del
10/09 con motivo "Factura mensual de Mercado Pago por cargos de operar (percepción
de IVA); no es un cobro". El descarte no crea pago y deja la fila como barrera; el
egreso va al libro de tesorería, fuera de SIGeV.

Después del restart:

1. Corrida manual del reconcile (`docs/infra/runbook.md`, 4.7, "Correr una tarea a mano") → HTTP **200**,
   `errors` vacío, y el resumen trae **`paymentsForeign`** (0 si la factura del
   10/09 ya quedó fuera de la ventana de 72 h; 1 si no).
2. `/admin/salud` → Tareas → Conciliación muestra `paymentsForeign` entre los
   contadores.
3. Si dio 1: un solo asiento `payment_foreign` en `audit_log` con `entity_id
   178354740076`, y **ninguna fila nueva** en la bandeja.
   `SELECT id, created_at, entity_id, detail FROM audit_log WHERE action = 'payment_foreign' ORDER BY id DESC LIMIT 5;`
4. **La prueba real es la factura siguiente** (MP cierra el 7 y cobra alrededor
   del 10): la corrida posterior muestra `paymentsForeign 1`, `paymentsInbox 0` y la
   bandeja no gana filas.
5. El primer débito de suscripción cuyo webhook no llegue entra como
   `paymentsRecovered 1` en el paso 1, sin fila en Resueltos con hora 03:17.

## 5. Correo: nada que hacer

El dominio autenticado en Brevo **es** `vecinalciudadela.ar`, el mismo del sitio,
así que sitio y remitente coinciden y no hay nada que migrar. Se dio de alta el
19/08/2026 y quedó verificado: DKIM, SPF y DMARC resolviendo, y envíos reales
confirmados a las dos casillas autorizadas con `messageId` firmado por el
dominio propio.

Lo único que cambia al pasar a producción es `MAIL_FROM` en el `.env` del VPS
(sección 3), que hoy puede seguir apuntando a la casilla de prueba.

> Para el futuro, si alguna vez hay que rehacer la autenticación: Brevo arma el
> host DKIM reemplazando los puntos del dominio por guiones. Si el valor que
> muestra no coincide con la zona donde estás publicando los registros, el
> dominio se cargó mal en Brevo y **no es un problema de propagación** — nunca va
> a verificar. La clave SMTP es de la cuenta, no del dominio: se reutiliza tal
> cual. Las dos cosas costaron un día la primera vez.
