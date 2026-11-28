# Mudanza de SIGeV a un usuario propio: diseño

Fecha: 27/11/2026. Rama: `claude/mudanza-sigev-af9655`. Estado: para que Mariano la apruebe (freno 1). Con su OK se escribe el plan. Hasta entonces no se cambia nada en el servidor.

De dónde sale: el relevamiento del servidor hecho en solo lectura el 27/11/2026 (de 20:43 a 21:00, hora del servidor), las decisiones de Mariano de ese mismo día, la estructura que ya funciona en el mismo servidor para drmartin (su `docs/infra/runbook.md` y su carpeta `deploy/`) y el inventario de este repo. Los comandos están adaptados de bloques ya probados en drmartin o en `docs/10` y `docs/11`, cambiando el usuario, las carpetas, el puerto y los nombres de los sitios.

Esta versión incorpora la revisión independiente de la spec, hecha ese mismo día: sus 22 hallazgos, con lo que la sesión de la mudanza decidió sobre cada uno (el informe completo quedó en las notas de la sesión).

## 1. Resumen para Mariano

Qué se hace. Hoy SIGeV corre como root, que es el usuario del servidor que puede hacer cualquier cosa, y vive adentro del mismo PM2 que CB Infra, Hydro y sir. PM2 es el programa que mantiene encendida cada aplicación y la vuelve a levantar si se cae. La mudanza le da a SIGeV un usuario propio del sistema, llamado `sigev`, con su carpeta (`/srv/sigev`), su propio PM2 y sus propias tareas programadas, igual que ya tiene drmartin en el mismo servidor. El sitio, la base de datos, los archivos subidos y Mercado Pago siguen donde están.

Por qué. Hay tres motivos. Si alguien encontrara una falla en SIGeV, hoy tendría en sus manos el servidor entero; con un usuario propio tendría solo lo de SIGeV. Cada despliegue de SIGeV hoy toca el PM2 que comparten cuatro sistemas, y por eso cada uno espera tu OK; después de la mudanza, un despliegue de SIGeV no toca nada ajeno y puede salir solo cuando todo da verde, como pasa con drmartin. Y se cierran dos puertas que hoy están abiertas sin necesidad: la aplicación atiende en todas las direcciones de red del servidor (solo la tapa el firewall), y el sitio viejo de prueba `sigev.redaccion.ar` todavía muestra el sitio productivo.

Qué vas a notar. Casi nada. No cambian la dirección del sitio, los datos, la base, los pagos, los correos ni las horas de las tareas programadas. Lo único visible:

- El sitio se corta entre 10 y 30 segundos en el momento del cambio, y otros 5 a 10 segundos cuando se prueba que vuelve solo después de un reinicio. Si en el cambio la app nueva no levantara, el servidor vuelve solo a la de antes: en ese caso el sitio puede estar caído de 1 a 2 minutos.
- En el primer despliegue con el script nuevo, el sitio puede dar errores de 1 a 3 minutos mientras compila. Eso ya pasa hoy en cada despliegue.
- Quien tenga el panel abierto en ese momento tiene que recargar la página.
- Las tareas programadas ya no se pueden disparar a mano desde tu PC: se disparan desde el servidor.
- Desde que se compila la app nueva (paso A6) hasta que termina la fase D, lo que se publique o se cambie en el panel (una noticia, una actividad, la configuración) puede no verse en el sitio nuevo. Por eso se pide que en ese rato nadie publique ni cambie nada.

Cuánto dura. Las fases de la 0 a la G se pueden hacer el mismo día, a partir de que el código esté en GitHub. La fase E (tareas programadas y backup) se hace el mismo día que el corte y antes de las 04:00. La revisión de las tareas de la noche se hace a la mañana siguiente. El retiro de lo viejo se hace a los 7 días.

Qué decidís vos y cuándo:

| Cuándo | Qué |
|---|---|
| Ahora | Aprobar esta spec (freno 1). Con eso se escribe el plan, se programa, se revisa y se une a `main`. |
| Antes de empezar en el servidor | Nada: el push a GitHub ya funciona (confirmado el 27/11/2026). Lo que falta es que la rama de la mudanza esté unida a `main` y subida, que es el último paso del plan. |
| En cada fase (0 y de la A a la H) | Un OK con los comandos a la vista. Un OK vale para esa fase, no para la siguiente. |
| En la fase A | Pegar en GitHub la clave pública nueva, sin permiso de escritura. |
| Desde el paso A6 hasta el final de la fase D | No publicar ni cambiar configuración en el panel, y avisarle lo mismo a quien más lo use: lo que se cambie en ese rato puede no verse en el sitio nuevo. |
| En la fase B | Entrar al panel, abrir Salud y descargar un recibo. |
| En la fase C | Un OK explícito aparte, el mismo día del corte. |
| Después de la fase F | Mirar en Cloudflare si `sigev.redaccion.ar` tiene un registro DNS propio. Si lo tiene, borrarlo. Si no lo tiene, es que resuelve por el comodín `*.redaccion.ar`: en ese caso no se toca nada, porque el comodín lo pueden estar usando los otros sitios de `redaccion.ar`. |
| A los 7 días (fase H) | Confirmar que las credenciales del `.env` están también en tu gestor de contraseñas: con la fase H se borra la última copia de reserva que queda en el servidor. Un OK sobre la lista exacta de lo viejo que se borra, y borrar en GitHub la deploy key vieja. |

Términos que se usan en el resto del documento:

| Término | Qué es |
|---|---|
| root | El usuario del servidor que puede hacer cualquier cosa. |
| PM2 | El programa que mantiene encendida cada aplicación y la vuelve a levantar si se cae. Cada usuario puede tener el suyo; el de root lo comparten hoy cuatro sistemas. |
| systemd y servicio | systemd es lo que arranca los programas cuando se enciende el servidor. Un servicio (por ejemplo `pm2-root` o `pm2-sigev`) es una de esas órdenes de arranque. |
| Nginx | El programa que recibe los pedidos que llegan de internet y se los pasa a la aplicación que corresponde. Lo comparten todos los sitios del servidor. |
| Cloudflare | El servicio por el que pasan las visitas antes de llegar al servidor. |
| Puerto y `127.0.0.1` | Un puerto es el número por el que una aplicación atiende (SIGeV, el 3006). `127.0.0.1` es la dirección del propio servidor: lo que atiende solo ahí no se puede alcanzar desde afuera, solo pasando por Nginx. |
| crontab | La lista de comandos que el servidor corre solo, a ciertas horas. Cada usuario tiene el suyo. |
| GitHub, `main` y commit | GitHub es donde se guarda el código. `main` es la versión aprobada. Un commit es una versión guardada, con un código corto como `09f8560`. |
| Deploy key | Una clave que le da al servidor acceso a un solo repositorio de GitHub. La nueva es de solo lectura. |
| `.env` | El archivo con las variables y los secretos de la app (claves de Mercado Pago, de correo, de la base). Nunca se muestra. |
| Volcado (dump) | Una copia de la base de datos en un archivo. El backup los cifra con gpg (un programa de cifrado) y los sube a Google Drive con rclone (un programa de copia a la nube). |
| MariaDB | La base de datos del servidor, compartida por SIGeV, CB Infra y sir. |
| Server action | Una función del servidor que corre cuando se manda un formulario, por ejemplo el de ingreso. |
| Foto del estado | Un script del kit del servidor que anota cómo están todos los sitios y procesos; comparando la de antes con la de después se ve si cambió algo ajeno. |
| Bitácora | `C:\git\vps-contabo\bitacora.md`: donde se anota todo cambio en el servidor, para que las otras sesiones se enteren. |

## 2. Decisiones ya tomadas

### 2.1 Las de Mariano

| Tema | Decisión | Fecha |
|---|---|---|
| Backup de CB Infra y sir | Sigue igual, en otra carpeta. Mismo script, a las 04:00, como root, al mismo Drive y con las tres bases. Se copia a una carpeta de root (`/etc/sigev/`) y cambia la ruta en su línea del crontab de root, que queda como única línea. Separar el backup de CB Infra y sir es una tarea aparte. | 27/11/2026 |
| Datos | Se quedan en `/var/sigev`. `uploads` y `recibos` pasan al usuario `sigev`; `backups` sigue siendo de root y `sigev` solo lo lee. | 27/11/2026 |
| Clave de GitHub | Clave nueva del usuario `sigev`, generada en el servidor. Mariano pega la pública como deploy key sin escritura. La vieja se borra en el retiro. | 27/11/2026 |
| Secreto de las tareas programadas | El mismo de hoy, en `/srv/sigev/.cron-header` (`600`, de `sigev`), armado por root desde el archivo actual sin mostrarlo. Las cinco tareas van al crontab de `sigev` y llaman a `127.0.0.1:3006`. | 27/11/2026 |
| Sacar a SIGeV del PM2 de root (`pm2 delete sigev` y `pm2 save` como root) | El mismo día, después de verificar, con OK explícito. En el corte el proceso viejo solo se detiene. | 27/11/2026 |
| Nginx | Entran los dos cambios, en un paso aparte después del corte: dar de baja `sigev.redaccion.ar` y cerrar `/api/cron/` desde internet. | 27/11/2026 |
| Retiro de lo viejo de root | A los 7 días, con su OK y la lista exacta a la vista. | 27/11/2026 |
| Momento del corte | "Hagámoslo hoy si podemos" (viernes 27/11/2026): lo antes posible, sin saltear ninguna revisión ni la verificación completa. El corte nunca cae a menos de 30 minutos de una tarea programada (00:30, 03:17, 04:00, 07:30, 08:05, 10:00) ni el día 1 del mes. Depende de que `main` esté en GitHub: el servidor clona de ahí. La coordinadora confirmó el 27/11/2026 que el push funciona (por `ssh://git@ssh.github.com:443/marianoarielperez/ciudadela.git`, con la clave `ciudadela-github-push`) y que `origin/main` está en `2fddbac`: dos commits de documentación sobre `09f8560`, que es lo que sigue en producción. | 27/11/2026 |
| Freno 2 después de la mudanza | "Todo en verde sale solo, como drmartin". Vale recién cuando la mudanza esté hecha y verificada, incluido un primer despliegue completo con el script nuevo (fase D). La mudanza en sí lleva un OK de Mariano en cada fase. | 27/11/2026 |
| Modelos de esta tarea | La revisión de la spec y el plan de implementación, con Fable 5.2 en esfuerzo Alto o Extra. | 27/11/2026 |

### 2.2 Decisiones de diseño de la sesión que Mariano tiene que ver

Estas no las eligió Mariano: las propone la sesión de la mudanza. Puede objetar cualquiera.

| Decisión | Por qué |
|---|---|
| Tope de memoria de 1 GB (`max_memory_restart: '1G'`) | Hoy la app no tiene tope y ocupa unos 400 MB. Si una falla la hiciera crecer sin parar, en un servidor compartido le sacaría memoria a los otros sistemas. Con el tope, PM2 la reinicia al pasar 1 GB (un corte de segundos). |
| Una prueba en un puerto provisorio, el **3003**, antes del corte | El 3003 figura libre en el registro de puertos de `VPS.md`. La app nueva se arranca ahí menos de un minuto, solo para pedirle dos páginas, y se apaga. Así, si la app nueva no levanta, se ve antes de cortar el sitio y no durante el corte. Antes de usarlo se anota en el registro de puertos de `VPS.md` y en la bitácora, y al terminar vuelve a figurar libre. |
| Seis cambios al script del backup nocturno | Ver 5.1 (`deploy/backup/sigev-backup.sh`). Son los mínimos para que `sigev` pueda leer la fecha del último backup sin poder leer los volcados sin cifrar de CB Infra y sir, para que el script no deje carpetas de root donde la app tiene que escribir, para que una carpeta de SIGeV que falte no deje sin backup a las bases de CB Infra y de sir, y para poder probarlo en la PC antes de instalarlo. Todo lo demás del script queda igual. |
| Un script de backup previo a cada despliegue, `/etc/sigev/backup-predeploy.sh` | Hoy ese backup es un bloque de `docs/10` §4.1 que se copia a mano. Como script, se corre siempre igual, verifica el resultado y guarda los últimos 10 en `/var/backups/sigev-predeploy/` (solo root), fuera de la carpeta del backup nocturno a propósito: la limpieza y la subida a Drive de cada noche recorren esa carpeta. |
| `-H 127.0.0.1` también en `npm start` (`package.json`) | Para que nadie, arrancando la app a mano, la deje abierta a todas las direcciones. Una prueba exige que coincida con lo que usa PM2. |
| Los comandos de operación pasan a vivir en un solo lugar, `docs/infra/runbook.md` | Hoy están repartidos entre `docs/10`, `docs/11` y el manual T3, con la misma línea de despliegue repetida cuatro veces. Con la mudanza todos cambian, y tenerlos en un solo lugar evita copiar uno viejo. |
| No se rota ningún secreto y no se toca el `.env` | El `.env` se copia tal cual; el secreto de las tareas es el mismo de hoy. Rotar secretos es otra tarea, y mezclarla con la mudanza agrega una causa posible de falla en el momento del corte. |
| El corte corre como un script de root, desprendido de la sesión, y vuelve solo a la app vieja si la nueva no contesta | Si la sesión con el servidor se cortara justo entre detener la app vieja y arrancar la nueva (un corte de luz, de red, o el tope de tiempo de la herramienta que manda los comandos), el sitio quedaría caído sin nadie que lo levante. Con el corte en un script desprendido, sigue hasta el final aunque la sesión se corte. Y si a los 60 segundos la app nueva no contesta bien, el mismo script vuelve a arrancar la vieja y avisa. Es la misma forma que se usa para desplegar (fase D). |
| `deploy.sh` borra la caché de datos (`.next/cache/fetch-cache`) antes de compilar, y el corte la borra antes de arrancar la app nueva | La configuración pública, las noticias y las actividades que muestra el sitio se guardan en esa caché sin vencimiento: se renuevan solo cuando alguien las cambia desde el panel de esa misma app. La carpeta nueva llena su caché al compilar (A6) y no se entera de lo que se cambie después en la app vieja. `next build` no la borra, y por eso drmartin la borra en su `deploy.sh`. Borrarla es barato: la app la vuelve a llenar leyendo la base. |
| La cabecera de las tareas se prueba con una sonda que no corre nada | `POST /api/cron/accrual?force=no` con la cabecera responde 400 si el secreto es el correcto y 401 si no, cualquier día y sin tocar la base (la app rechaza el parámetro antes de mirar el calendario). `deploy.sh` la manda al final de cada despliegue: así se entera si la cabecera y el `.env` dejaron de coincidir. |

## 3. Estado actual (medido el 27/11/2026)

| Qué | Cómo está |
|---|---|
| Proceso | `sigev` en el PM2 de root (servicio `pm2-root`, de systemd: el sistema que arranca los servicios al encender el servidor). Corre `npm start` en `/root/dev/ciudadela`, como root, en modo fork, sin tope de memoria, sin reinicios desde el 18/10/2026. El proceso `next-server` ocupa unos 400 MB. |
| Logs de la app | `/root/.pm2/logs/sigev-out.log` y `sigev-error.log`, rotados por el `pm2-logrotate` de root. |
| Lista guardada del PM2 de root | `/root/.pm2/dump.pm2`, guardada por última vez el 12/09/2026 a las 18:49. Tiene `sir`, `cbinfra`, `hydro` y `sigev`, con sus variables de entorno (no se muestra). |
| Dónde atiende | `*:3006`: todas las direcciones del servidor, también IPv6. Lo tapa el firewall (ufw), que solo deja pasar 80, 443, 2222 y 3001. |
| Código | `/root/dev/ciudadela` (755 root, adentro de `/root`, que es 700), 2,1 GB. Rama `main` en el commit `09f8560`, sin cambios locales. Clona de GitHub con la clave `/root/.ssh/sigev_deploy` por el alias `github.com-sigev`. No se sabe si esa clave tiene permiso de escritura en GitHub. En GitHub, `origin/main` está en `2fddbac`: dos commits de documentación sobre `09f8560`. |
| `/root/.ssh/config` | Dos bloques: `Host github-atenea810` (de Atenea, ajeno) y `Host github.com-sigev`. |
| `.env` | `/root/dev/ciudadela/.env`, 600 root. En la misma carpeta hay cuatro copias viejas con secretos (`.env.bak`, `.env.bak2`, `.env.bak-2026-08-23`, `.env.sandbox.bak`) y `padron-import-report.txt`, que puede tener datos personales. |
| Archivos de despliegue | No hay archivo ecosystem (la configuración de PM2) ni carpeta `deploy/`. |
| Datos | `/var/sigev` y sus tres carpetas, `750 root:root`. `uploads`: 32 MB. `recibos`: 1,9 MB. `backups`: 735 MB (31 días de cuatro archivos cada uno, más `LAST_OK`). No existen `./uploads` ni `./recibos` dentro de la app. |
| Backup nocturno | `scripts/backup.sh` de la carpeta vieja, a las 04:00 desde el crontab de root. Vuelca `sigev`, `cbinfra` y `sir_database`, más los archivos de SIGeV; cifra con gpg y sube a Drive con rclone. `LAST_OK` del 27/11/2026 a las 07:00 UTC; `/var/log/sigev-backup.log` dice `[backup] OK` todos los días. |
| Secretos de root que usa SIGeV | `/root/.sigev-cron-secret` (600 root, 64 bytes) y `/root/.sigev_backup_pass` (600 root, 45 bytes). |
| Crontab de root | Seis líneas, todas de SIGeV: el backup y cinco `curl` a `https://vecinalciudadela.ar/api/cron/...`. Esas cinco salen a internet, pasan por Cloudflare y vuelven por Nginx; el secreto viaja en la línea de comandos (se ve con `ps` mientras corre). El log `/var/log/sigev-cron.log` no tiene saltos de línea ni fechas. |
| rclone | `/root/.config/rclone/rclone.conf` (600 root), un solo remoto, `gdrive:`. Lo usa el backup de SIGeV y se reescribe cada noche (renovación del permiso). drmartin usa el suyo. |
| MariaDB 10.11.16 | Solo en `127.0.0.1`. El usuario de base `sigev@localhost` tiene todos los permisos sobre la base `sigev` y nada más. Root entra a `mysql` y a `mysqldump` sin contraseña desde su consola; un usuario del sistema `sigev` no podría volcar `cbinfra` ni `sir_database`. La app tiene 20 conexiones abiertas. |
| Nginx 1.18 | `vecinalciudadela.ar` y `sigev.redaccion.ar` ya mandan a `http://127.0.0.1:3006`, con `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto https` y `X-Forwarded-Host`. `vecinalciudadela.ar` todavía manda `X-Robots-Tag: noindex, nofollow`. `sigev.redaccion.ar` sigue habilitado. |
| Herramientas | Node v22.22.0, npm 10.9.4 y PM2 6.0.14 en `/usr/bin`: los puede usar cualquier usuario. Están `sudo`, `flock` y `unshare`. |
| Usuarios | Con consola: `root` y `drmartin`. No existe el usuario `sigev` ni `/srv/sigev`. |
| Reinicio | El servidor tiene un reinicio pendiente; el reinicio automático está apagado. |
| Recursos | 171 GB libres de 194; 9,7 GB de memoria disponibles de 11,9. |

## 4. Estado final

### 4.1 Dónde queda cada cosa

| Qué | Dónde | Dueño y permisos |
|---|---|---|
| Usuario del sistema | `sigev`: sin contraseña, no entra por SSH, nunca en el grupo `docker`. Su carpeta es `/srv/sigev`. | `700` |
| App (clon de `main`) | `/srv/sigev/app` | `sigev`, `700` |
| Variables y secretos | `/srv/sigev/app/.env`: copia del actual, sin mostrarla; la escribe `sigev` desde la entrada estándar | `sigev`, `600` |
| Clave de GitHub (nueva, solo lectura) | `/srv/sigev/.ssh/github_deploy`, comentario `sigev-vps-deploy` | `sigev`, `600` |
| Cabecera con el secreto de las tareas | `/srv/sigev/.cron-header`, con `Authorization: Bearer <CRON_SECRET>`: el mismo secreto de hoy | `sigev`, `600` |
| Logs de las tareas | `/srv/sigev/logs/cron-<tarea>.log` | `sigev`, carpeta `700` |
| PM2 | Servicio `pm2-sigev`, carpeta de PM2 `/srv/sigev/.pm2`, app `sigev`, con su propio `pm2-logrotate` | `sigev` |
| Dónde atiende | `127.0.0.1:3006` (hoy `*:3006`) | |
| Datos | `/var/sigev` (`root:sigev 750`). `uploads` y `recibos`: `sigev:sigev`, con todo lo de adentro. `backups`: `root:sigev 750`; lo escribe root y `sigev` solo lee `LAST_OK`. | |
| Backup nocturno | `/etc/sigev/backup.sh`, copia de root de `deploy/backup/sigev-backup.sh`, a las 04:00, en la única línea del crontab de root. Sigue volcando `sigev`, `cbinfra` y `sir_database` y subiendo a `gdrive:sigev-backups` con el rclone de root y `/root/.sigev_backup_pass`. | `root` |
| Backup previo a cada despliegue | `/etc/sigev/backup-predeploy.sh`, copia de root de `deploy/backup/sigev-backup-predeploy.sh`: solo la base `sigev`, cifrada, en `/var/backups/sigev-predeploy/` (`700 root`), los últimos 10, con el final del volcado verificado | `root` |
| Tareas programadas | Crontab del usuario `sigev` (`deploy/cron/sigev.crontab`): cinco líneas, a las mismas horas | `sigev` |
| Nginx | `vecinalciudadela.ar` igual que hoy, más `location /api/cron/ { return 404; }`. `sigev.redaccion.ar` deshabilitado: sin enlace en `sites-enabled`; el archivo queda en `sites-available`. | `root` |
| PM2 de root | Queda con `sir`, `cbinfra`, `hydro` y su `pm2-logrotate`. SIGeV ya no está. | |
| MariaDB | Sin cambios: la base `sigev` y el usuario `sigev@localhost` de la MariaDB compartida | |

### 4.2 Lo que no cambia

El `.env` (ninguna variable; las rutas `/var/sigev/...` siguen valiendo), la base de datos, Cloudflare, los certificados, el puerto 3006, `proxy_pass http://127.0.0.1:3006` (ya es así en los dos sitios), el Drive de los backups, la clave del cifrado, las horas de las tareas, las credenciales de Mercado Pago y `EMAIL_ALLOWLIST`.

## 5. Archivos del repo

### 5.1 Nuevos

#### `deploy/ecosystem.config.cjs`

Es la configuración de PM2: le dice qué programa arrancar, desde qué carpeta y con qué opciones. Reglas:

- Una sola app, `sigev`, en modo fork y con una sola instancia. Los candados por DNI y por socio y los limitadores de pedidos viven en la memoria del proceso (`docs/03`): con dos procesos dejarían de valer. Nunca más de una.
- `cwd: '/srv/sigev/app'`. Los cuatro generadores de PDF leen `process.cwd()/assets/logo.png`, Next y los scripts leen el `.env` de esa carpeta, y si faltaran `UPLOADS_DIR` o `RECEIPTS_DIR` la app caería a carpetas relativas a ella.
- `-H 127.0.0.1` literal, no `localhost`. En Next 16.3.1 ese valor arma el origen interno (`__NEXT_PRIVATE_ORIGIN = http://127.0.0.1:3006`, `node_modules/next/dist/server/lib/start-server.js:278` y `:296`), que es la dirección a la que Next se pide a sí mismo la página de destino cuando una server action termina en `redirect()`. Una server action es una función del servidor que corre al mandar un formulario; hay 24 archivos `"use server"` con `redirect()`, más el ingreso (`signIn`). Con `127.0.0.1` el origen coincide con donde escucha sin resolver ningún nombre. SIGeV no tiene reescrituras en la configuración ni en `src/proxy.ts`: el motivo por el que drmartin usa `localhost` no aplica acá.
- Ningún secreto en `env`: los secretos están en el `.env`.

Contenido propuesto completo:

```js
// La app en el PM2 del usuario sigev (servicio pm2-sigev; el PM2 de root y sus
// apps no se tocan). La arranca y la recarga deploy/scripts/deploy.sh:
//   pm2 startOrReload deploy/ecosystem.config.cjs --update-env && pm2 save
//
// - Una sola instancia, en modo fork: los candados por DNI y por socio y los
//   limitadores de pedidos viven en la memoria del proceso (docs/03). Con dos
//   instancias dejan de valer. Nunca más de una.
// - Solo en 127.0.0.1:3006 (nunca 0.0.0.0 ni todas las interfaces): desde
//   afuera se llega por Nginx, que apunta a http://127.0.0.1:3006.
//   Se escribe `-H 127.0.0.1` y no `-H localhost`: Next arma con ese valor el
//   origen interno (__NEXT_PRIVATE_ORIGIN) al que se pide a sí mismo la página
//   de un redirect() de server action, y así coincide con donde escucha sin
//   resolver ningún nombre. SIGeV no reescribe rutas en proxy.ts: el motivo por
//   el que drmartin usa `localhost` no aplica.
// - cwd es la carpeta de la app: los PDF leen assets/logo.png desde ahí, y Next
//   y los scripts leen el .env de ahí.
// - Tope de memoria: hoy el proceso ocupa unos 400 MB. Es una red contra una
//   fuga en un servidor compartido.
// - Acá solo va lo que no es secreto: los secretos están en el .env.
module.exports = {
  apps: [
    {
      name: 'sigev',
      cwd: '/srv/sigev/app',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3006 -H 127.0.0.1',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      // Si pasa de 1 GB, PM2 la reinicia (un corte de segundos).
      max_memory_restart: '1G',
      // Fecha y hora en cada línea de `pm2 logs sigev`.
      time: true,
      env: {
        NODE_ENV: 'production',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
}
```

#### `deploy/scripts/deploy.sh`

El script de despliegue: trae el código, instala, migra, compila y recarga la app. Reemplaza al `deploy.sh` de la raíz. El modelo es el de drmartin (`C:\git\drmartin\deploy\scripts\deploy.sh`). El código lo escribe el plan; el comportamiento, paso por paso:

1. Todo va adentro de funciones, y el archivo termina con `main "$@"` y `exit`. Bash lee un script de a pedazos y `git pull` puede reemplazar este archivo mientras corre; una función se lee entera antes de ejecutarse.
2. `set -euo pipefail`: frena ante el primer error.
3. Se niega a correr si `id -un` no es `sigev`, y el mensaje dice el comando correcto (`sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh`).
4. Fija `HOME` a la carpeta de `sigev` (`getent passwd sigev`), aunque falte el `-H` de sudo: de ahí salen la clave de GitHub y el PM2 de `sigev`.
5. Comprueba que estén `git`, `node`, `npm`, `npx`, `pm2`, `curl`, `flock` y `ss`, y que Node sea 22.13 o más.
6. Exige que exista el `.env` en la carpeta de la app.
7. Toma un candado con `flock` (un archivo en la carpeta de `sigev`): un despliegue a la vez.
8. Exporta `NEXT_TELEMETRY_DISABLED=1` y `CHECKPOINT_DISABLE=1`, como drmartin.
9. Revisa el `.env` sin ejecutarlo ni imprimir valores. Lee cada variable como la lee la app (con las reglas de dotenv): vale la última línea de esa variable; si el valor no va entre comillas, termina en el primer `#` y se le sacan los espacios de los costados; si va entre comillas, se le sacan las comillas; y no cuenta el fin de línea de Windows. El lector de drmartin (`tr -d`) no sirve acá: con una línea como las de `.env.example` (`UPLOADS_DIR=/var/sigev/uploads             # dev: ./uploads (gitignored)`) le pegaría el comentario al valor y frenaría el despliegue sin motivo. La forma, probada en la PC: `sed -n 's/^UPLOADS_DIR=//p' .env | tail -n 1 | sed -e 's/\r$//' -e 's/[[:space:]]*#.*$//' -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"`. `UPLOADS_DIR`, `RECEIPTS_DIR` y `BACKUP_DIR` tienen que ser rutas absolutas; las dos primeras, carpetas que existen y en las que `sigev` puede escribir; `BACKUP_DIR`, una carpeta que `sigev` puede leer. Si algo falla, frena con un mensaje que nombra la variable y dice "No se cambió nada". Es la guarda contra la caída silenciosa a `./uploads` que describe `docs/10` §3.
10. `==> Código`: `git pull --ff-only` si está en una rama; con el HEAD separado (una vuelta atrás) no hace nada. Muestra el commit que despliega.
11. `==> Dependencias`: `npm ci --no-audit --no-fund`, **sin** `--omit=dev`. Conserva el comentario del `deploy.sh` actual que explica por qué no se podan las devDependencies (`postinstall` corre `prisma generate`, y el seed corre con `tsx`).
12. `==> Base de datos`: `npx prisma migrate deploy` y después `NODE_ENV=production npx prisma db seed`, con `NODE_ENV` solo en esa línea. Conserva el comentario del `deploy.sh` actual que explica por qué el seed corre siempre, antes del build y con `NODE_ENV=production` solo ahí.
13. `==> Compilación`: `rm -rf .next/cache/fetch-cache` y después `npm run build`. La caché de datos sobrevive a `next build`, que borra `.next` salvo la carpeta `cache`: se borra para que las páginas se armen leyendo la base, como hace drmartin. La app la vuelve a llenar sola.
14. `==> PM2`: `pm2 startOrReload deploy/ecosystem.config.cjs --update-env` y `pm2 save`. Es el PM2 de `sigev`: el script nunca corre como root.
15. `==> Verificación`: espera hasta 60 segundos a que la app conteste, y después exige, con un tiempo máximo en cada pedido, contra `http://127.0.0.1:3006` y con `Host: vecinalciudadela.ar`:
    - `GET /` responde 200;
    - `GET /ingresar` responde 200;
    - `POST /api/cron/accrual` **sin** secreto responde 401 (un 503 significaría que falta `CRON_SECRET` en el `.env`);
    - si existe `$HOME/.cron-header`, `POST /api/cron/accrual?force=no` con `-H @"$HOME/.cron-header"` responde 400. Prueba que la cabecera de las tareas y el `CRON_SECRET` del `.env` coinciden; un 401 quiere decir que no. Es una sonda: no corre nada, ningún día. La app comprueba primero el secreto y después rechaza el parámetro, antes de mirar el calendario y de tocar la base (`src/app/api/cron/accrual/route.ts:82-89`);
    - `ss -tln` muestra el 3006 solo en `127.0.0.1`.
16. Termina con una línea que empieza con `Listo:` y dice el commit.

Lo que el runbook tiene que decir de este script (lo dice también el de drmartin): corre de principio a fin la versión que había antes de su `git pull`; si un cambio trae un `deploy.sh` nuevo, primero se trae el código (`sudo -u sigev -H git -C /srv/sigev/app pull --ff-only`) y recién después se despliega.

#### `deploy/cron/sigev.crontab`

Las cinco tareas programadas. El crontab es la lista de comandos que el servidor corre solo a ciertas horas. Reglas:

- `PATH=/usr/local/bin:/usr/bin:/bin` y cinco líneas, a las mismas horas que hoy.
- Cada línea llama a `http://127.0.0.1:3006`, con `Host: vecinalciudadela.ar`. Ya no pasa por Cloudflare (que corta a los 100 segundos) ni por Nginx.
- El secreto nunca aparece en la línea de comandos: `curl` lee la cabecera entera del archivo `/srv/sigev/.cron-header` (`-H @archivo`).
- Sin `-f`: el cuerpo de una respuesta 207 o 500 tiene que quedar en el log.
- Cada corrida deja en su log la fecha y hora, el cuerpo de la respuesta y el código.
- Ningún `%` sin escapar en una línea de tarea, y el `\%` siempre **fuera** de las comillas. En un crontab, un `%` sin escapar corta el comando y manda el resto por la entrada estándar: la línea quedaría con una comilla sin cerrar y fallaría todos los días. Por eso el código HTTP se pide con `\%`. Hay dos familias de cron: unas le sacan esa barra antes de pasarle la línea a la consola y otras se la dejan, y no está comprobado cuál de las dos es el cron de este servidor. Si la barra llega a la consola dentro de comillas simples, la consola tampoco la saca, y `curl` escribiría `[\%{http_code}]` en vez del código. Por eso se cierra la comilla, va el `\%` suelto y se vuelve a abrir: `-w ' ['\%'{http_code}]\n'`. Así, la saque cron o la saque la consola, `curl` recibe siempre `%{http_code}` (probado en la PC para los dos casos). Fuera del crontab (la corrida a mano de E4, los `curl` del runbook) el `%` va sin escapar.

Contenido propuesto completo:

```text
# Tareas programadas de SIGeV. Van en el crontab del usuario sigev (nunca en
# el de root). Se instalan con los bloques de docs/infra/runbook.md, que traen
# este archivo del último commit, muestran la diferencia y lo instalan con el
# OK de Mariano. Instalarlo reemplaza TODO el crontab de sigev por este archivo.
#
# El servidor se llama a sí mismo por 127.0.0.1:3006: no pasa por Cloudflare
# (que corta a los 100 s con un 524) ni por Nginx (que desde internet contesta
# 404 a /api/cron/). El secreto es CRON_SECRET del .env: curl lo manda leyendo
# la cabecera entera de /srv/sigev/.cron-header (-H @archivo, permisos 600),
# así no queda escrito en la línea de comandos, donde cualquier usuario del
# servidor lo vería con ps. Sin -f a propósito: el cuerpo de un 207 o de un 500
# tiene que quedar en el log. Horas en la zona horaria del servidor.
#
# Ojo con el porcentaje: en un crontab, un % sin escapar corta el comando y
# manda el resto por la entrada estándar (la línea quedaría con una comilla sin
# cerrar y fallaría siempre). Por eso va \% y, además, FUERA de las comillas
# (' ['\%'{http_code}]\n'): hay versiones de cron que le sacan la barra y otras
# que no, y dentro de comillas simples la consola tampoco la saca. Así curl
# recibe %{http_code} en los dos casos. Una prueba (tests/deploy-files.test.ts)
# controla que ningún % quede sin escapar ni entre comillas.
#
# El backup de las 04:00 no está acá: lo corre root (/etc/sigev/backup.sh),
# porque vuelca también las bases de CB Infra y de sir.

PATH=/usr/local/bin:/usr/bin:/bin

# Devengo de cuotas: corre todos los días y actúa el día 1.
30 0 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/accrual --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-accrual.log 2>&1

# Conciliación con Mercado Pago, al minuto 17 (esquiva la hora en punto).
17 3 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/reconcile --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-reconcile.log 2>&1

# Resumen diario a la Comisión: sin novedades no envía.
30 7 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/digest --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-digest.log 2>&1

# Mantenimiento de solicitudes de alta.
5 8 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/applications --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-applications.log 2>&1

# Recordatorio de cuota: corre todos los días y actúa el último día del mes.
0 10 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/reminder --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-reminder.log 2>&1
```

#### `deploy/backup/sigev-backup.sh`

Es `scripts/backup.sh` movido con `git mv`, con estos seis cambios y ninguno más:

1. `umask 077` al empezar, y los volcados en claro (los tres `.sql.gz` y el `tar` de `uploads` y `recibos`) se escriben y se cifran en una carpeta privada, `mktemp -d "$WORK/.trabajo-XXXXXX"` (`700 root`), que se borra siempre al salir (con `trap`). De ahí solo salen los `.gpg`: cada uno se mueve con `mv` a la carpeta de trabajo, y queda en `600` aunque ya hubiera uno del mismo día con otros permisos (el `mv` lo reemplaza). Al empezar borra los restos `.trabajo-*` que haya dejado una corrida cortada. Motivo: `/var/sigev/backups` pasa a ser legible por el grupo `sigev` (para `LAST_OK`), y sin esto la app podría leer durante unos segundos los volcados sin cifrar de `cbinfra` y `sir_database`.
2. `LAST_OK` con `chmod 644` explícito. Lo lee `sigev` para `/admin/salud`; si no pudiera (`EACCES`), el panel mostraría "sin permiso", en amarillo (`src/lib/admin/health-backup.ts:43`).
3. Ya no crea ninguna carpeta: ni `uploads`, ni `recibos`, ni la de trabajo (`/var/sigev/backups`). Un `mkdir -p` como root dejaría `uploads` y `recibos` de root, y la app perdería la escritura; y con `umask 077` dejaría `backups` en `700`, y el panel no podría leer `LAST_OK`. Si falta la de trabajo, falla al empezar con un mensaje claro y no la crea.
4. Las bases van primero y se respaldan siempre. El orden pasa a ser: vuelca, cifra y sube las tres bases, y recién después mira `uploads` y `recibos`. Si falta alguna de las dos, no arma el archivo de archivos y termina con error, con un mensaje que la nombra, después de haber subido las bases y sin escribir `LAST_OK` (así Salud lo marca cuando pasan 26 horas sin un backup completo). Motivo: hoy el script crea la carpeta que falte y sigue; como ya no la crea, sin este orden una carpeta de SIGeV que faltara dejaría sin backup a las bases de CB Infra y de sir. Cuando corre cada subida, en la carpeta privada no queda ningún `.gpg`: el `--include` de `rclone copy` coincide a cualquier profundidad y los subiría dos veces.
5. Acepta cuatro variables de entorno para poder probarlo en la PC (sección 10), siempre con el valor de hoy por defecto. Tres son rutas y se leen con `${VAR:-valor}` (sin definir o vacía, vale la de hoy): `SIGEV_BACKUP_WORK` para la carpeta de trabajo (por defecto `/var/sigev/backups`), `SIGEV_BACKUP_PASS_FILE` para el archivo de la clave (por defecto `/root/.sigev_backup_pass`) y `SIGEV_BACKUP_DATA` para la carpeta de donde salen `uploads` y `recibos` (por defecto `/var/sigev`). La cuarta es el remoto, `SIGEV_BACKUP_REMOTE` (por defecto `gdrive:sigev-backups`), y es la única que se lee con `${VAR-valor}`: sin definir vale el de hoy, y definida vacía quiere decir "sin remoto", es decir, no sube ni borra nada en Drive. Así corre la prueba. La línea del crontab de root no define ninguna: en el servidor corre siempre con los valores de hoy. Los nombres son propuestos; el plan puede ajustarlos.
6. Comentarios al día: dónde vive (`/etc/sigev/backup.sh`, copia de root de este archivo), quién lo corre (root, desde su crontab), que nunca se ejecuta desde `/srv/sigev`, para qué son las variables de entorno, y que no tiene candado: a mano se corre lejos de las 04:00, porque dos corridas a la vez pisarían los mismos archivos.

Sigue igual: las tres bases, `mysqldump --single-transaction --routines`, gzip, gpg AES256 con `--passphrase-file`, `rclone copy` a `gdrive:sigev-backups` con la configuración de root, la retención de 30 días local y remota acotada a `*.gpg`, el sello `LAST_OK` y el `trap` de error que dice el número de línea. Hoy no tiene chequeo de "correr como root" ni candado, y sigue sin tenerlos.

#### `deploy/backup/sigev-backup-predeploy.sh`

El backup previo a cada despliegue: lo que hoy es el bloque de `docs/10` §4.1, hecho script. Lo corre root desde su copia `/etc/sigev/backup-predeploy.sh`. El código lo escribe el plan; el comportamiento:

1. `set -euo pipefail`, `umask 077` y un `trap` de error que dice el número de línea.
2. Acepta dos variables de entorno para poder probarlo en la PC, con el valor de hoy por defecto y leídas con `${VAR:-valor}` (sin definir o vacía, vale la de hoy): `SIGEV_PREDEPLOY_DIR` para la carpeta de destino (por defecto `/var/backups/sigev-predeploy`) y `SIGEV_BACKUP_PASS_FILE` para el archivo de la clave (por defecto `/root/.sigev_backup_pass`). Los nombres son propuestos; el plan puede ajustarlos.
3. Exige root. Ese chequeo se saltea solo cuando la carpeta de destino viene por variable, que es el caso de la prueba. En el servidor nadie la define, así que ahí siempre se exige.
4. Si no existe, crea la carpeta de destino con `700 root`.
5. Vuelca solo la base `sigev` (`mysqldump --single-transaction --routines sigev`), la comprime y la cifra con la misma clave del nocturno (gpg AES256), en `<destino>/sigev-<AAAA-MM-DD-HHMM>.sql.gz.gpg`.
6. Lo vuelve a abrir (descifra y descomprime) y exige que la última línea empiece con `-- Dump completed`. Si no, falla con un mensaje claro: ese archivo no cuenta como backup.
7. Conserva los últimos 10 y borra los más viejos.
8. Escribe la ruta del archivo que dejó.

No sube a Drive. Vive fuera de `/var/sigev/backups` a propósito: la limpieza por antigüedad y el `rclone copy` del nocturno recorren esa carpeta.

#### `deploy/nginx/vecinalciudadela.ar.conf`

Es el archivo que está hoy en el servidor, `/etc/nginx/sites-available/vecinalciudadela.ar`, medido el 27/11/2026 (76 líneas, sin secretos: los certificados se nombran por su ruta), más una sola cosa: la `location /api/cron/`, dentro del tercer `server` (el de `server_name vecinalciudadela.ar;` en el puerto 443) y antes de `location /`. Nada más cambia: el `X-Robots-Tag` temporal sigue (línea 30 del archivo del servidor), y los `proxy_set_header` también. Una `location` es una regla de Nginx para un grupo de direcciones. En A8, el `diff` entre el archivo del servidor y el del repo tiene que mostrar solo la `location` nueva; cualquier otra diferencia frena.

Contenido propuesto completo:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name vecinalciudadela.ar www.vecinalciudadela.ar;
    return 301 https://vecinalciudadela.ar$request_uri;
}

# www -> raíz, para no tener el sitio duplicado en dos direcciones.
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name www.vecinalciudadela.ar;

    ssl_certificate     /etc/ssl/cloudflare/vecinalciudadela.ar.pem;
    ssl_certificate_key /etc/ssl/cloudflare/vecinalciudadela.ar.key;

    return 301 https://vecinalciudadela.ar$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name vecinalciudadela.ar;

    ssl_certificate     /etc/ssl/cloudflare/vecinalciudadela.ar.pem;
    ssl_certificate_key /etc/ssl/cloudflare/vecinalciudadela.ar.key;

    # TEMPORAL: no indexar hasta que la CD apruebe los textos legales y se
    # active el lanzamiento (docs/07). QUITAR ESTA LÍNEA ese día.
    add_header X-Robots-Tag "noindex, nofollow" always;

    client_max_body_size 15M;   # portadas de noticias, DNIs y anexos

    # Cloudflare real IP (https://www.cloudflare.com/ips/).
    # Sin esto $remote_addr es el edge de CF y TODOS los visitantes comparten
    # IP: cinco intentos fallidos de login de cualquiera dejan afuera al resto.
    set_real_ip_from 173.245.48.0/20;
    set_real_ip_from 103.21.244.0/22;
    set_real_ip_from 103.22.200.0/22;
    set_real_ip_from 103.31.4.0/22;
    set_real_ip_from 141.101.64.0/18;
    set_real_ip_from 108.162.192.0/18;
    set_real_ip_from 190.93.240.0/20;
    set_real_ip_from 188.114.96.0/20;
    set_real_ip_from 197.234.240.0/22;
    set_real_ip_from 198.41.128.0/17;
    set_real_ip_from 162.158.0.0/15;
    set_real_ip_from 104.16.0.0/13;
    set_real_ip_from 104.24.0.0/14;
    set_real_ip_from 172.64.0.0/13;
    set_real_ip_from 131.0.72.0/22;
    set_real_ip_from 2400:cb00::/32;
    set_real_ip_from 2606:4700::/32;
    set_real_ip_from 2803:f800::/32;
    set_real_ip_from 2405:b500::/32;
    set_real_ip_from 2405:8100::/32;
    set_real_ip_from 2a06:98c0::/29;
    set_real_ip_from 2c0f:f248::/32;
    real_ip_header CF-Connecting-IP;

    # Las tareas programadas llaman a la app desde el mismo servidor, por
    # 127.0.0.1:3006 (crontab del usuario sigev). Desde internet /api/cron/ no
    # existe: Nginx contesta 404 sin pasarle el pedido a la app.
    location /api/cron/ {
        return 404;
    }

    location / {
        proxy_pass http://127.0.0.1:3006;
        proxy_http_version 1.1;
        # Se descarta la cabecera que mande el cliente: solo vale la que
        # resolvió realip a partir de las redes de Cloudflare de arriba.
        proxy_set_header CF-Connecting-IP "";
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header Upgrade    $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 300s;
    }
}
```

Se agregan siete líneas (las tres del comentario, las tres de la `location` y una en blanco), justo después de la línea 60 del archivo del servidor, que es la línea en blanco después de `real_ip_header`. El `diff` normal entre los dos archivos es un solo bloque de agregado, `60a61,67`.

#### `docs/infra/runbook.md`

El runbook operativo de SIGeV, como pide `C:\git\vps-contabo\nuevo-sistema.md`: el único lugar con los comandos para operar SIGeV en el servidor. Secciones:

1. Reglas y "dónde queda cada cosa" (la tabla de 4.1 de esta spec).
2. Foto del estado: el script del kit (`C:\git\vps-contabo\scripts\foto-estado.sh`) y cómo se comparan las fotos.
3. La mudanza: las fases 0 y de la A a la H de la sección 6 de esta spec, con cada bloque de comandos, incluido el script del corte.
4. Operación:
   - desplegar: con `nohup` y la salida a un log en `/root/sigev-deploy-<fecha-hora>.log`, que se sigue con `tail`, como hace drmartin (bitácora del 17/11 al 19/11/2026). Así un corte de luz o de la sesión SSH no corta el despliegue a la mitad, que es cuando el sitio queda roto;
   - volver atrás a un commit anterior;
   - si `deploy.sh` falla;
   - logs;
   - verificaciones de salud;
   - cambiar el `.env` (lo hace Mariano con `sudo -u sigev -H nano /srv/sigev/app/.env`, y después siempre un despliegue);
   - tareas programadas: instalar o actualizar el crontab, probar la cabecera con la sonda `?force=no`, correr una a mano, y las dos escotillas `?force=1` del devengo y del recordatorio, que ahora se disparan por `127.0.0.1` como `sigev` con la cabecera;
   - backups: instalar o actualizar las copias de `/etc/sigev`, correrlos a mano (el nocturno, desprendido de la sesión y lejos de las 04:00, porque no tiene candado), restaurar la base, restaurar archivos;
   - Nginx propio: copia, diferencias, `nginx -t`, recarga y vuelta atrás;
   - correr un script del repo: siempre como `sigev` y desde la carpeta de la app, `sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/<x>.ts'`; root nunca los corre. Los scripts leen el `.env` y escriben (por ejemplo `padron-import-report.txt`, o en `UPLOADS_DIR`) desde esa carpeta. Ejemplo: el `scripts/fix-withdrawal-reasons.ts` que sigue pendiente desde la 6A, que según T3 §10.6 se corre primero en seco. En esta tarea no se corre;
   - lo que nunca se hace.

Reglas del runbook:

- **Regla 4 de drmartin, que vale acá: root nunca ejecuta archivos que `sigev` puede modificar.** Todo lo que está en `/srv/sigev` lo puede cambiar `sigev`; si la app fuera vulnerada, el atacante podría cambiar esos archivos, y si root los ejecutara pasaría a ser root. Por eso los scripts del repo se corren como `sigev` (`sudo -u sigev -H ...`), y lo que usa root (los scripts de backup, el archivo de Nginx) sale del último commit con `git show` corrido como `sigev`, va a una copia de root, se lee, y se instala esa copia. Única excepción, como en drmartin: `pm2 startup` en la instalación (fase A5), con el usuario recién creado y antes de que corra nada.
- Todo lo de PM2 de `sigev` va con `sudo -u sigev -H bash -lc '...'`. Sin `-H`, `pm2` buscaría la carpeta de root.
- Nunca, en ningún bloque: `pm2 kill`, `pm2 delete all`, `pm2 stop all`, `pm2 update`, `pm2 unstartup` sin `-u sigev`.
- Todo `pm2` que cambia algo (`start`, `stop`, `restart`, `reload`, `startOrReload`, `delete`, `save`, `install`, `set`, `flush`) va con `sudo -u sigev -H`. Las únicas excepciones están en la sección de la mudanza, contadas y con nombre: `pm2 startup` de A5, `pm2 stop sigev` de B2 (dentro del script del corte), `pm2 delete sigev` y `pm2 save` de C2, y los `pm2 start` de las vueltas atrás de B y de C (la de B está también dentro del script del corte).
- `pm2 jlist` como root, solo con el filtro de `node` que saca nombres y estados, nunca crudo, y solo si `pm2-root` está activo (si no, arrancaría un PM2 de root nuevo).
- Nunca se compila como root en `/srv/sigev/app`: la app escribe en `.next` también mientras corre, y un `.next` de root la rompería.
- Nunca se copia un `.next` compilado en otra máquina: `AUTH_URL` y otras variables quedan escritas al compilar.
- Nginx se recarga (`systemctl reload nginx`) después de `nginx -t` OK, nunca se reinicia.
- Ningún secreto en pantalla: ningún `cat` del `.env` ni de la cabecera; PM2 se lista con el filtro de `foto-estado.sh`, nunca con `pm2 env` ni con `pm2 jlist` crudo.
- Nunca se prueba un cobro en producción.
- Los comandos de la base que usan `mysql` o `mysqldump` sin contraseña se corren como root (por su consola); el usuario `sigev` del sistema no puede.
- Un bloque `( set -e ... )` se pega suelto: nunca seguido de `&&` o de `||`, ni dentro de un `if`. En esos lugares bash ignora el `set -e` de adentro y el bloque no frena en el primer error.
- Lo que tarda minutos, o no se puede cortar a la mitad (desplegar, el backup nocturno a mano), corre desprendido de la sesión, con `nohup` y su salida en un log de `/root`.
- Los bloques de vuelta atrás no llevan `set -e` y toleran que la app no esté: una vuelta atrás tiene que llegar hasta el final.

#### `tests/deploy-files.test.ts`

Las pruebas que vigilan los archivos de `deploy/` y el runbook. Ver la sección 10.

### 5.2 Que cambian

| Archivo | Cambio |
|---|---|
| `package.json` | `"start": "next start -p 3006 -H 127.0.0.1"`. Que nadie la arranque abierta a mano; una prueba exige que coincida con el ecosystem. |
| `.gitattributes` | Hoy solo tiene `*.sh text eol=lf`. Se suman `*.crontab text eol=lf`, `*.cjs text eol=lf` y `deploy/nginx/*.conf text eol=lf`: un crontab con fin de línea de Windows rompe las líneas. Los `.sh` nuevos, con modo ejecutable (`100755`) en el índice de git. |
| `.env.example` | Los comentarios que nombran rutas o usuarios viejos: 84 y 89 (en el servidor esas carpetas son del usuario `sigev`), 92 a 95 (el sello `LAST_OK` lo deja `/etc/sigev/backup.sh`, copia de `deploy/backup/sigev-backup.sh`, y `sigev` solo lo lee), 109 (las cinco tareas van en el crontab de `sigev` y el backup en el de root: `docs/infra/runbook.md`). |
| `src/lib/admin/health-backup.ts` | Solo comentarios: la línea 3 (cita `scripts/backup.sh:39-41`) y la 16 (cita `scripts/backup.sh:3`) pasan a nombrar `deploy/backup/sigev-backup.sh`, su copia `/etc/sigev/backup.sh` y la línea de las 04:00 del crontab de root. |
| `src/app/api/cron/accrual/route.ts` | Solo comentarios: las líneas 1 y 2 ("lo dispara el crontab del VPS… crontab final de 6 líneas") pasan a nombrar el crontab del usuario `sigev` (`deploy/cron/sigev.crontab`). |

Esos dos archivos son la **única excepción** a "no se toca `src/`", y solo en líneas de comentario: ningún cambio de código. Los demás comentarios de `src/` que dicen "crontab del VPS" siguen siendo ciertos y no se tocan.

Los documentos que cambian están en la sección 9.

### 5.3 Que se borran

| Archivo | Por qué no rompe nada |
|---|---|
| `deploy.sh` (raíz) | Lo reemplaza `deploy/scripts/deploy.sh`. |
| `scripts/backup.sh` | Se mueve a `deploy/backup/sigev-backup.sh`. |

El checkout viejo de root queda en `09f8560` y no se vuelve a actualizar, así que nada del servidor depende de que esos dos archivos sigan en `main`.

## 6. Secuencia de la mudanza

### 6.0 Cómo se leen los bloques

- Cada bloque dice en su primera línea dónde se corre. "En el servidor, como root" se pega en una sesión `ssh vps-ciudadela`, o se manda entero desde Git Bash con `ssh vps-ciudadela 'bash -s' <<'FIN'` al principio y `FIN` sola en la última línea (así no queda nada guardado en el servidor). Nunca como argumento de `ssh` (`ssh vps-ciudadela '…'`): los bloques que miran si hay un despliegue o un backup en curso se encontrarían a sí mismos y frenarían siempre. "En la PC, en Git Bash" se corre en la PC.
- Los bloques que cambian algo van entre `( set -e ... )`: se detienen en el primer comando que falla y no siguen a ciegas. Si un bloque muestra un error o una línea que empieza con `FRENAR:`, no se sigue con el siguiente: se lee el mensaje y se avisa. Los que crean algo frenan si ya existe. Un bloque así se pega suelto: nunca seguido de `&&` o de `||`, ni dentro de un `if`, porque ahí bash ignora el `set -e` de adentro y el bloque no frena.
- Cada envío con `ssh vps-ciudadela 'bash -s'` es una consola nueva: una variable definida en un envío no existe en el siguiente. Por eso cada bloque define lo que usa.
- Lo que tarda minutos, o no se puede cortar a la mitad, corre desprendido de la sesión, con `nohup` y su salida en un log de `/root` que se sigue con `tail`: la instalación y la compilación (A6), el corte (B1 a B4), el despliegue (D) y el backup a mano (E1). Si la sesión se corta (la luz, la red, o el tope de tiempo de la herramienta que manda los bloques, que por defecto es de 2 minutos), lo que estaba corriendo sigue hasta el final. Para eso, A6 y el corte quedan guardados en un archivo de root (`/root/sigev-a6.sh` y `/root/sigev-corte.sh`), que se borra en la fase H.
- `sudo -u sigev -H bash -lc '...'` corre lo de adentro como el usuario `sigev`, con su carpeta y su configuración. Todo lo de PM2 de `sigev` va así.
- Nunca un secreto en pantalla: ningún `cat` del `.env` ni de la cabecera, ni `pm2 env` ni `pm2 jlist` crudo. Para listar un PM2 se usa el filtro de `foto-estado.sh`, que muestra nombre, estado y número de proceso.
- Cada fase tiene su OK de Mariano, con los comandos a la vista.
- La bitácora (`C:\git\vps-contabo\bitacora.md`) es cómo se enteran las otras sesiones que trabajan en el servidor, y drmartin despliega sin esperar a Mariano. Por eso las fases que tocan algo compartido (B, C, E y F) se anotan dos veces, cada vez con commit y push del kit: **antes** de empezar (qué se va a tocar) y al terminar (qué cambió y su vuelta atrás). Las demás fases se anotan al terminar. El puerto 3003 se anota en el registro de puertos de `VPS.md` antes de A7 y vuelve a figurar libre después.

La foto del estado, antes y después de cada fase. Es un script del kit que solo lee y anota cómo contesta cada sitio del servidor, qué procesos corren, qué puertos están abiertos y las huellas del crontab de root, del firewall y de SSH. Comparando la de antes con la de después se ve si cambió algo ajeno. La foto no trae el crontab de drmartin, así que se le suma su huella:

```bash
# En la PC, en Git Bash. ETAPA nombra la foto: 0-antes, A-antes, A-despues, B-antes, ...
FOTOS=/c/git/ciudadela/.claude/worktrees/mudanza-sigev-af9655/.superpowers/sdd/2026-11-27-mudanza-sigev/fotos
mkdir -p "$FOTOS"
ETAPA=A-antes
ssh vps-ciudadela 'bash -s' < /c/git/vps-contabo/scripts/foto-estado.sh > "$FOTOS/$ETAPA.txt"
ssh vps-ciudadela 'printf "crontab-drmartin %s\n" "$(crontab -u drmartin -l 2>/dev/null | md5sum | cut -c1-12)"' >> "$FOTOS/$ETAPA.txt"
cat "$FOTOS/$ETAPA.txt"
```

Comparar: `diff "$FOTOS/A-antes.txt" "$FOTOS/A-despues.txt"`. Las diferencias esperadas de cada fase están en la sección 7. Cualquier otra diferencia: frenar y avisar a Mariano. La foto de antes de una fase se compara también con la de después de la anterior: si difieren, algo cambió en el medio y se frena.

Para la fase H, a los 7 días, la carpeta de trabajo de esta sesión puede no existir: ahí `FOTOS` es una carpeta de la sesión que haga el retiro, y solo se compara su foto de antes con la de después.

### Fase 0. Condiciones (no cambia nada)

| OK | Corte del sitio | Toca algo compartido |
|---|---|---|
| No lleva: solo lee. Su resultado se le muestra a Mariano antes de pedir el OK de la fase A. | No | No |

El push a GitHub ya funciona: lo confirmó la coordinadora el 27/11/2026 (por `ssh://git@ssh.github.com:443/marianoarielperez/ciudadela.git`, con la clave `ciudadela-github-push`), cuando `origin/main` estaba en `2fddbac`. Lo que esta fase comprueba es que la rama de la mudanza ya se unió y se subió, es decir, que `origin/main` es un commit posterior a `2fddbac` y tiene la carpeta `deploy/`.

Qué se comprueba: que `origin/main` tiene la carpeta `deploy/` y el runbook; que la bitácora del kit no trae novedades que afecten esto; la foto "0-antes"; que los cuatro procesos del PM2 de root están en `online`; que el backup de anoche dejó su `LAST_OK`; que lo que corre sigue siendo `09f8560`; y que no es día 1 ni faltan menos de 30 minutos para una tarea programada.

```bash
# En la PC, en Git Bash. Solo lee.
git -C /c/git/vps-contabo pull --ff-only
git -C /c/git/ciudadela fetch origin
git -C /c/git/ciudadela log -1 --oneline origin/main                         # un commit posterior a 2fddbac
git -C /c/git/ciudadela merge-base --is-ancestor 2fddbac origin/main && echo "origin/main incluye 2fddbac"
for f in deploy/ecosystem.config.cjs deploy/scripts/deploy.sh deploy/cron/sigev.crontab deploy/backup/sigev-backup.sh deploy/backup/sigev-backup-predeploy.sh deploy/nginx/vecinalciudadela.ar.conf docs/infra/runbook.md; do
  git -C /c/git/ciudadela cat-file -e "origin/main:$f" && echo "está $f" || echo "FRENAR: falta $f en origin/main"
done
```

Después se leen las entradas de `C:\git\vps-contabo\bitacora.md` posteriores a la del 27/11/2026 de la clave de Ciudadela.

```bash
# En el servidor, como root. Solo lee.
date '+%d/%m/%Y %H:%M %Z'                                           # no es día 1, y faltan más de 30 minutos para la próxima tarea
systemctl is-active pm2-root pm2-drmartin nginx mariadb             # active, cuatro veces
LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
systemctl is-active --quiet pm2-root && pm2 jlist | node -e "$LISTAR" # pm2-logrotate, sir, cbinfra, hydro y sigev: online
cat /var/sigev/backups/LAST_OK                                      # la fecha de hoy
grep '\[backup\]' /var/log/sigev-backup.log | tail -n 3             # [backup] OK, el último de hoy
git -C /root/dev/ciudadela log -1 --oneline                         # 09f8560
git -C /root/dev/ciudadela status --short                           # nada
ss -tlnH | awk '{print $4}' | grep -E ':(3003|3006)$'               # *:3006, y nada en el 3003
id sigev; ls -ld /srv/sigev /etc/sigev                              # no existen
```

Riesgo: ninguno. Vuelta atrás: no hace falta.

### Fase A. Preparación, con el sitio andando

| OK | Corte del sitio | Toca algo compartido |
|---|---|---|
| Uno de Mariano para la fase, con los bloques a la vista. A2 necesita que Mariano pegue la clave en GitHub. | No | No: son todas altas. `pm2 startup` (A5) escribe una unidad nueva de systemd, `pm2-sigev`, y no toca `pm2-root`. |

Nada de lo que existe cambia en esta fase.

#### A1. Usuario y carpetas

Crea el usuario `sigev`, sin contraseña (no puede entrar por SSH), con su carpeta `/srv/sigev` cerrada para todos los demás, y adentro las carpetas de la app, de los logs y de su clave de GitHub. Adaptado de drmartin 2.1.

```bash
# En el servidor, como root.
( set -e
  if id sigev >/dev/null 2>&1; then echo "FRENAR: el usuario sigev ya existe"; exit 1; fi
  if [ -e /srv/sigev ]; then echo "FRENAR: ya existe /srv/sigev"; exit 1; fi
  useradd --system --create-home --home-dir /srv/sigev --shell /bin/bash sigev
  chmod 700 /srv/sigev
  install -d -o sigev -g sigev -m 700 /srv/sigev/app /srv/sigev/logs /srv/sigev/.ssh
  passwd -S sigev                                    # "sigev L ...": sin contraseña
  id sigev                                           # sin el grupo docker
  stat -c '%a %U %n' /srv/sigev /srv/sigev/app /srv/sigev/logs /srv/sigev/.ssh
)
```

Riesgo: ninguno para los demás. Comprobación: `700 sigev` en las cuatro carpetas, `L` en `passwd -S` y ningún grupo `docker` en `id`. Vuelta atrás (borra la carpeta entera y todo lo que tenga): `userdel -r sigev`.

#### A2. Clave de GitHub y clon

Crea una clave nueva para que el servidor pueda bajar el código de GitHub, verifica que el GitHub al que se conecta es el verdadero (por su huella), y clona `main`. Una deploy key es una clave que da acceso a un solo repositorio; esta es de solo lectura. Adaptado de drmartin 2.3.

```bash
# En el servidor, como root.
( set -e
  if [ -e /srv/sigev/.ssh/github_deploy ]; then echo "FRENAR: la clave ya existe"; exit 1; fi
  sudo -u sigev -H ssh-keygen -t ed25519 -N "" -C "sigev-vps-deploy" -f /srv/sigev/.ssh/github_deploy
  sudo -u sigev -H tee /srv/sigev/.ssh/config >/dev/null <<'EOF'
Host github.com
  HostName github.com
  User git
  IdentityFile ~/.ssh/github_deploy
  IdentitiesOnly yes
EOF
  sudo -u sigev -H chmod 600 /srv/sigev/.ssh/config
  sudo -u sigev -H bash -c 'ssh-keyscan -t ed25519 github.com > ~/.ssh/known_hosts 2>/dev/null && ssh-keygen -lf ~/.ssh/known_hosts'
  sudo -u sigev -H cat /srv/sigev/.ssh/github_deploy.pub
)
```

- La huella que muestra `ssh-keygen -lf` tiene que ser `SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU`, la de GitHub. Si no coincide: frenar.
- **Mariano** copia la línea que muestra el último comando (es la clave pública: no es secreta) en GitHub, repo `marianoarielperez/ciudadela`, Settings, Deploy keys, Add deploy key, con el título `sigev-vps-deploy` y **sin** marcar "Allow write access".

Después:

```bash
# En el servidor, como root.
sudo -u sigev -H ssh -T git@github.com              # "Hi marianoarielperez/ciudadela! You've successfully authenticated..."
```

`ssh -T` termina con código 1 aunque ande: GitHub no da consola. Lo que importa es el mensaje "Hi".

```bash
# En el servidor, como root.
sudo -u sigev -H git clone --branch main git@github.com:marianoarielperez/ciudadela.git /srv/sigev/app &&
  sudo -u sigev -H git -C /srv/sigev/app log -1 --oneline &&
  sudo -u sigev -H test -f /srv/sigev/app/deploy/scripts/deploy.sh && echo "clon completo"
```

Riesgo: ninguno para los demás. Comprobación: la huella de GitHub, el "Hi" y `clon completo`, con el mismo commit que `origin/main` de la fase 0. Si no dice `clon completo`, `main` todavía no tiene `deploy/`: frenar. Vuelta atrás: se va con `userdel -r sigev` (A1); Mariano borra la deploy key nueva en GitHub.

#### A3. Secretos

Copia el `.env` de hoy a la carpeta nueva, solo legible por `sigev`, y arma la cabecera con el secreto de las tareas programadas a partir del archivo de root de hoy. Nada se muestra en pantalla: solo los permisos.

Los dos archivos los escribe `sigev` desde la entrada estándar, con `umask 077` (quedan en `600`) y `set -C`, que nunca pisa un archivo que ya existe. Es el patrón de drmartin 2.4 y 8.2: root lee lo suyo y se lo pasa a `sigev`, pero no abre ni escribe nada dentro de `/srv/sigev` (regla 4). El secreto se lee con `read`, que toma la primera línea termine o no en salto de línea: el archivo tiene 64 bytes, el largo exacto del secreto sin salto de línea. `printf` es parte de bash, así que el secreto no aparece en la lista de procesos.

```bash
# En el servidor, como root. No muestra ningún valor.
( set -e
  test -s /root/dev/ciudadela/.env || { echo "FRENAR: falta /root/dev/ciudadela/.env"; exit 1; }
  test -s /root/.sigev-cron-secret || { echo "FRENAR: falta /root/.sigev-cron-secret"; exit 1; }
  for f in /srv/sigev/app/.env /srv/sigev/.cron-header; do
    if [ -e "$f" ]; then echo "FRENAR: ya existe $f (no se pisa: consultar)"; exit 1; fi
  done
  sudo -u sigev -H bash -c 'umask 077; set -C; cat > /srv/sigev/app/.env' < /root/dev/ciudadela/.env
  s=; IFS= read -r s < /root/.sigev-cron-secret || [ -n "$s" ]
  [ -n "$s" ] || { echo "FRENAR: el secreto salió vacío"; exit 1; }
  printf 'Authorization: Bearer %s\n' "$s" | sudo -u sigev -H bash -c 'umask 077; set -C; cat > /srv/sigev/.cron-header'
  stat -c '%a %U %n' /srv/sigev/app/.env /srv/sigev/.cron-header
)
```

Después se prueba la cabecera contra el SIGeV viejo, que sigue atendiendo en el 3006 con el mismo `.env`. La prueba principal es una sonda que no corre nada, ningún día: el devengo con un parámetro que la app no acepta (`?force=no`). La app comprueba primero el secreto y después rechaza el parámetro, antes de mirar el calendario y de tocar la base (`src/app/api/cron/accrual/route.ts:82-89`): con la cabecera responde 400 (`bad_force`) y sin ella, 401. La segunda prueba es el devengo de verdad, que fuera del día 1 responde 200 con `skipped` sin escribir nada. El día 1 no se corre, porque ese día actúa.

```bash
# En el servidor, como root (los pedidos salen como sigev). No escribe nada.
sudo -u sigev -H curl -q -sS -m 60 -X POST -H 'Host: vecinalciudadela.ar' -H @/srv/sigev/.cron-header 'http://127.0.0.1:3006/api/cron/accrual?force=no' -w ' [%{http_code}]\n'   # {"error":"bad_force",...} [400]
sudo -u sigev -H curl -q -s -o /dev/null -m 10 -w 'sin cabecera %{http_code}\n' -X POST -H 'Host: vecinalciudadela.ar' 'http://127.0.0.1:3006/api/cron/accrual?force=no'   # 401
if [ "$(date +%d)" = 01 ]; then
  echo "hoy es día 1: la segunda prueba no se corre"
else
  sudo -u sigev -H curl -q -sS -m 60 -X POST -H 'Host: vecinalciudadela.ar' -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/accrual -w ' [%{http_code}]\n'   # {"skipped":"not_first_day"} [200]
fi
```

Riesgo: ninguno para los demás; las variables quedan adentro de `( ... )` y desaparecen al terminar. Comprobación: `600 sigev` en los dos archivos, `[400]` con `bad_force`, `401` sin la cabecera y, si no es día 1, `[200]` con `skipped`. Un `401` con la cabecera quiere decir que el secreto no coincide con `CRON_SECRET` del `.env`: frenar. Vuelta atrás: `sudo -u sigev -H rm -f /srv/sigev/app/.env /srv/sigev/.cron-header`.

#### A4. Copias de root de los dos scripts de backup

Trae del último commit los dos scripts de backup a una carpeta de root, para leerlos antes de instalarlos en `/etc/sigev`. Todavía no los usa nadie. Adaptado de drmartin 6.1.

```bash
# En el servidor, como root. Trae las copias, no instala nada.
( set -e
  N=/root/sigev-backup-nuevo
  rm -rf "$N"; install -d -m 700 "$N"
  for f in sigev-backup.sh sigev-backup-predeploy.sh; do
    sudo -u sigev -H git -C /srv/sigev/app show "HEAD:deploy/backup/$f" > "$N/$f.tmp"
    mv "$N/$f.tmp" "$N/$f"
  done
  ls -l "$N"
)
```

Se leen las dos copias (`cat /root/sigev-backup-nuevo/sigev-backup.sh` y `cat /root/sigev-backup-nuevo/sigev-backup-predeploy.sh`, que no tienen secretos) y se le muestran a Mariano. Lo que se instala es exactamente lo que se leyó:

```bash
# En el servidor, como root.
( set -e
  N=/root/sigev-backup-nuevo
  for f in /etc/sigev/backup.sh /etc/sigev/backup-predeploy.sh; do
    if [ -e "$f" ]; then echo "FRENAR: ya existe $f (para actualizar: runbook, backups)"; exit 1; fi
  done
  for f in sigev-backup.sh sigev-backup-predeploy.sh; do
    [ -s "$N/$f" ] || { echo "FRENAR: falta $N/$f (volver a traerlos)"; exit 1; }
  done
  install -d -o root -g root -m 755 /etc/sigev
  install -o root -g root -m 700 "$N/sigev-backup.sh" /etc/sigev/backup.sh
  install -o root -g root -m 700 "$N/sigev-backup-predeploy.sh" /etc/sigev/backup-predeploy.sh
  rm -r "$N"
  ls -l /etc/sigev
)
```

Riesgo: ninguno, nadie los ejecuta todavía. Comprobación: `/etc/sigev` en `755 root` y los dos scripts en `700 root`. Vuelta atrás: `rm -r /etc/sigev`.

#### A5. PM2 propio

Crea el servicio `pm2-sigev`, que arranca el PM2 de `sigev` cada vez que se enciende el servidor, y le instala su propio rotador de logs. `pm2 startup` solo escribe `/etc/systemd/system/pm2-sigev.service` y lo habilita; no se conecta a ningún PM2 ni toca `pm2-root`. Se le pasa una ruta de programas limpia porque la copia en el servicio. Es la única vez que root corre `pm2` sobre lo de `sigev` (la excepción de la regla 4). Adaptado de drmartin 2.6.

```bash
# En el servidor, como root.
( set -e
  ls /etc/systemd/system/ | grep '^pm2-'             # antes: pm2-drmartin.service y pm2-root.service
  if [ -e /etc/systemd/system/pm2-sigev.service ]; then echo "FRENAR: pm2-sigev ya existe"; exit 1; fi
  NODE_BIN=$(sudo -u sigev -H bash -lc 'command -v node' || true)
  PM2_BIN=$(sudo -u sigev -H bash -lc 'command -v pm2' || true)
  [ -x "$NODE_BIN" ] || { echo "FRENAR: sigev no encuentra node"; exit 1; }
  [ -x "$PM2_BIN" ] || { echo "FRENAR: sigev no encuentra pm2"; exit 1; }
  NODE_DIR=$(dirname "$NODE_BIN")
  echo "$NODE_DIR $PM2_BIN"
  env PATH="$NODE_DIR:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" "$PM2_BIN" startup systemd -u sigev --hp /srv/sigev
  systemctl start pm2-sigev
  systemctl is-active pm2-sigev pm2-root pm2-drmartin  # active, tres veces
  stat -c '%U %n' /srv/sigev/.pm2                     # sigev
  LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
  sudo -u sigev -H bash -lc 'pm2 jlist' | node -e "$LISTAR"   # vacío por ahora
)
```

El rotador de logs de PM2 de `sigev` (el de root no cubre los de `sigev`). **Baja un módulo de npm** de internet:

```bash
# En el servidor, como root.
( set -e
  sudo -u sigev -H bash -lc 'pm2 install pm2-logrotate && pm2 set pm2-logrotate:max_size 10M && pm2 set pm2-logrotate:retain 10 && pm2 save'
)
```

Riesgo: bajo; `pm2-root` y `pm2-drmartin` tienen que seguir `active`. Comprobación: `pm2-sigev` `active` y `enabled` (`systemctl is-enabled pm2-sigev`), y en el PM2 de `sigev` aparece `pm2-logrotate online`. Vuelta atrás (el `stop` del servicio apaga solo el PM2 de `sigev`):

```bash
# En el servidor, como root.
( set -e
  systemctl disable --now pm2-sigev
  rm /etc/systemd/system/pm2-sigev.service
  systemctl daemon-reload
  systemctl is-active pm2-root pm2-drmartin
)
```

#### A6. Dependencias, estado de la base y compilación, como `sigev`

Instala las dependencias en la carpeta nueva, confirma que la base no tiene migraciones pendientes y compila. Lee la base de producción (la compilación arma de antemano algunas páginas con datos de la base), pero no escribe nada. El primer `npm ci` como `sigev` baja todo de internet y llena `/srv/sigev/.npm` y `/srv/sigev/.cache/prisma`: tarda varios minutos. Por eso corre desprendido de la sesión, con su salida en un log (ver 6.0).

A6 se hace cerca del corte. La compilación toma los datos de ese momento, y la carpeta nueva no se entera de lo que se cambie después en la app vieja. **Desde A6 hasta el final de la fase D nadie publica ni cambia configuración en el panel**: se lo pide Mariano a quien lo use. Si igual pasara, el daño es acotado: el corte borra la caché de datos antes de arrancar la app nueva, así que lo que la app lee al momento sale al día, y las páginas que quedaron armadas en A6 se rehacen en la fase D, que vuelve a compilar el mismo día.

```bash
# En el servidor, como root (todo corre como sigev). Corre desprendido de la sesión.
( set -e
  S=/root/sigev-a6.sh
  if pgrep -f '[/]root/sigev-a6.sh' >/dev/null; then echo "FRENAR: A6 ya está corriendo"; exit 1; fi
  ( umask 077; cat > "$S" ) <<'A6'
set -e
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && export NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1 && npm ci --no-audit --no-fund'
E=$(sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx prisma migrate status' 2>&1 || true)
printf '%s\n' "$E"
printf '%s\n' "$E" | grep -q 'Database schema is up to date' || { echo "FRENAR: hay una migración pendiente o fallida: no se compila"; exit 1; }
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && export NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1 && npm run build'
sudo -u sigev -H test -f /srv/sigev/app/.next/BUILD_ID || { echo "FRENAR: la compilación no dejó .next/BUILD_ID"; exit 1; }
echo "Listo: compilación lista"
A6
  bash -n "$S"
  L=/root/sigev-a6-$(date +%F-%H%M%S).log
  nohup bash "$S" > "$L" 2>&1 < /dev/null &
  echo "A6 en marcha. Log: $L"
)
```

Para seguirlo (Ctrl+C deja de mirar; A6 sigue):

```bash
# En el servidor, como root.
tail -n +1 -f "$(ls -t /root/sigev-a6-*.log | head -n 1)"
```

Terminó cuando el log tiene una línea que empieza con `Listo:` (salió bien), o un `FRENAR` o un error (salió mal).

Riesgo: ninguno para el sitio (otra carpeta), salvo la carga de la máquina mientras compila. Comprobación: `Database schema is up to date!` (hoy son 24 migraciones) y `Listo: compilación lista`. Si la sesión se corta, A6 sigue solo; si quedó a medias por otro motivo, se puede volver a correr entero. Vuelta atrás: no hace falta (todo quedó adentro de `/srv/sigev/app`; quedan `/root/sigev-a6.sh` y su log, que se borran en la fase H).

#### A7. Prueba en el puerto provisorio 3003

Arranca la app nueva menos de un minuto en el puerto 3003, solo en `127.0.0.1`, le pide la portada y la página de ingreso, y la apaga. Solo pedidos de lectura: una segunda instancia no debe recibir tareas ni escrituras, porque los candados y los limitadores viven en la memoria de cada proceso. La app no hace nada al arrancar (no hay `instrumentation.ts`). Si la app nueva no levanta, se ve acá y no durante el corte.

Antes de correrlo, el 3003 se anota en el registro de puertos de `VPS.md` y en la bitácora, con commit y push del kit ("3003: SIGeV, prueba de minutos el día del corte"). Al terminar vuelve a figurar libre en el registro.

Para apagarla, el bloque se lo pide a `timeout`, como `sigev`. No alcanza con `kill "$P"`: `$P` es `sudo`, y `sudo` no le reenvía a la app una señal que le manda un proceso de su mismo grupo, que es este bloque (razonado, sin probar). Si el `pkill` no la alcanzara, `timeout` la apaga igual a los 120 segundos, y el bloque espera hasta entonces.

```bash
# En el servidor, como root. Arranca la app nueva en el 3003 solo para leer, y la apaga.
( set -e
  if ss -tlnH | awk '{print $4}' | grep -qE ':3003$'; then echo "FRENAR: el 3003 está ocupado"; exit 1; fi
  L=/root/sigev-prueba-3003.log
  sudo -u sigev -H bash -lc 'cd /srv/sigev/app && NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 exec timeout 120 node node_modules/next/dist/bin/next start -p 3003 -H 127.0.0.1' > "$L" 2>&1 &
  P=$!
  for i in $(seq 1 30); do
    curl -fs -o /dev/null -m 5 -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3003/ && break
    sleep 2
  done
  curl -s -o /dev/null -m 10 -w 'GET /         %{http_code}\n' -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3003/ || true
  curl -s -o /dev/null -m 10 -w 'GET /ingresar %{http_code}\n' -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3003/ingresar || true
  ss -tlnH | awk '{print $4}' | grep -E ':3003$' || true
  sudo -u sigev pkill -TERM -u sigev -f '^timeout 120 node node_modules/next/dist/bin/next start -p 3003 ' || true
  wait "$P" 2>/dev/null || true
  sleep 2
  tail -n 20 "$L"
  if ss -tlnH | awk '{print $4}' | grep -qE ':3003$'; then echo "FRENAR: el 3003 sigue ocupado (se apaga solo a los 120 s)"; exit 1; fi
  echo "3003 libre otra vez"
)
```

Riesgo: bajo; durante menos de un minuto (2 minutos como máximo) hay una segunda conexión a la base de producción. Comprobación: `GET / 200`, `GET /ingresar 200`, el 3003 en `127.0.0.1:3003` mientras corre y `3003 libre otra vez` al final. Si la app no levantó, las últimas líneas del log, que el bloque muestra siempre, dicen por qué. Vuelta atrás: no hace falta; si quedó corriendo, `timeout` la apaga a los 120 segundos.

#### A8. Dejar preparados el crontab de `sigev`, el de root y el archivo de Nginx

Trae del último commit el crontab de `sigev` y el archivo de Nginx a copias de root, arma el crontab nuevo de root (una línea) y muestra las diferencias con lo instalado. No instala nada. Adaptado de drmartin 2.9 (crontab) y 3.9 (archivo que se copia tal cual).

```bash
# En el servidor, como root. El crontab de sigev: lo trae y lo compara (no instala).
( set -e -o pipefail
  timedatectl | grep 'Time zone'                     # las horas del crontab son de esta zona
  N=/root/sigev-crontab-nuevo
  sudo -u sigev -H git -C /srv/sigev/app show HEAD:deploy/cron/sigev.crontab > "$N.tmp"
  test -s "$N.tmp"
  mv "$N.tmp" "$N"
  diff <(sudo -u sigev crontab -l 2>/dev/null) "$N" || true
)
```

```bash
# En el servidor, como root. El crontab nuevo de root: una sola línea (no instala).
( set -e
  R=/root/sigev-crontab-root-nuevo
  ( umask 077; printf '%s\n' '0 4 * * * /etc/sigev/backup.sh >> /var/log/sigev-backup.log 2>&1' > "$R.tmp" )
  mv "$R.tmp" "$R"
  diff <(crontab -l) "$R" || true
)
```

```bash
# En el servidor, como root. El archivo de Nginx: lo trae y lo compara (no instala).
( set -e
  sudo -u sigev -H git -C /srv/sigev/app show HEAD:deploy/nginx/vecinalciudadela.ar.conf > /root/sigev-vecinalciudadela.ar.conf.tmp
  test -s /root/sigev-vecinalciudadela.ar.conf.tmp
  mv /root/sigev-vecinalciudadela.ar.conf.tmp /root/sigev-vecinalciudadela.ar.conf
  D=$(diff /etc/nginx/sites-available/vecinalciudadela.ar /root/sigev-vecinalciudadela.ar.conf || true)
  printf '%s\n' "$D"
  # Lo único distinto tiene que ser la location nueva: un solo agregado, después de la línea 60.
  [ "$(printf '%s\n' "$D" | head -n 1)" = "60a61,67" ] || { echo "FRENAR: la diferencia no es solo el agregado de la location nueva (el archivo del servidor cambió o el del repo no es copia exacta)"; exit 1; }
  if printf '%s\n' "$D" | tail -n +2 | grep -qv '^>'; then echo "FRENAR: hay líneas cambiadas o borradas, no solo agregadas"; exit 1; fi
  printf '%s\n' "$D" | grep -qE '^> +location /api/cron/ \{$' || { echo "FRENAR: el agregado no es la location /api/cron/"; exit 1; }
  echo "OK: la única diferencia es la location nueva"
)
```

Riesgo: ninguno. Comprobación: el primer `diff` muestra las cinco líneas nuevas (el crontab de `sigev` está vacío); el segundo, que se van las seis líneas de hoy y queda solo la del backup con la ruta nueva; el tercero termina en `OK: la única diferencia es la location nueva`. Cualquier otra diferencia en el de Nginx frena el bloque: el archivo del servidor cambió desde el 27/11/2026 o el del repo no es copia exacta, y hay que averiguar cuál antes de seguir. Vuelta atrás: `rm -f /root/sigev-crontab-nuevo /root/sigev-crontab-root-nuevo /root/sigev-vecinalciudadela.ar.conf`.

### Fase B. El corte

| OK | Corte del sitio | Toca algo compartido |
|---|---|---|
| Uno de Mariano para la fase. A más de 30 minutos de cualquier tarea programada y nunca el día 1 (el script del corte lo comprueba). | Entre 10 y 30 segundos (B1 a B4, en un solo script), más 5 a 10 segundos en B6. Si la app nueva no levanta, vuelve sola la vieja: de 1 a 2 minutos caído. | El PM2 de root: `pm2 stop sigev`, solo ese nombre |

Antes de empezar: entrada en la bitácora ("SIGeV: corte; se detiene `sigev` en el PM2 de root") con commit y push del kit. Otra al terminar la fase.

#### B0. Backup previo de la base

Un backup de la base con el script nuevo. No hay cambio de esquema, pero es barato y prueba el script antes de necesitarlo de verdad.

```bash
# En el servidor, como root.
/etc/sigev/backup-predeploy.sh
ls -l /var/backups/sigev-predeploy/
```

Riesgo: ninguno. Comprobación: el script termina sin error y escribe la ruta de un archivo `sigev-<AAAA-MM-DD-HHMM>.sql.gz.gpg` en `/var/backups/sigev-predeploy/` (`700 root`). Si falla, no se sigue. Vuelta atrás: no hace falta.

#### B1 a B4. Dueños de los datos, detener el viejo, comprobar el puerto, arrancar el nuevo

Cuatro pasos en un solo script, para que el corte dure lo menos posible:

- B1 pasa `uploads` y `recibos` al usuario `sigev`, deja que `sigev` pueda entrar a `/var/sigev` y leer `/var/sigev/backups`, y deja los backups cifrados que ya existen en `600` (hasta la fase E el script viejo los crea legibles por todos, y desde B1 la carpeta es legible por el grupo `sigev`). Al proceso viejo no le afecta: root lee y escribe igual. También borra la caché de datos de la carpeta nueva (`.next/cache/fetch-cache`), que se llenó en A6 y en A7 y no recibió lo que se haya cambiado desde entonces en el panel.
- B2 detiene el SIGeV viejo en el PM2 de root, solo ese nombre: los otros tres no se tocan. `pm2 stop sigev` no está en la lista de prohibidos de `VPS.md`, pero es el PM2 compartido: va con el OK de la fase. No se guarda la lista de root (eso es la fase C).
- B3 espera a que el puerto 3006 quede libre y repite el cambio de dueño: lo que el proceso viejo haya creado entre el primer `chown` y el `stop` (la carpeta de una solicitud, un recibo) quedó de root, y la app nueva no podría escribir ahí.
- B4 arranca el nuevo en el PM2 de `sigev`, con la configuración de `deploy/ecosystem.config.cjs`, y guarda su lista.

El script corre desprendido de la sesión, con `nohup` y su salida en un log, como el despliegue de la fase D. Motivo: si la sesión se cortara entre B2 y B4 (la luz, la red, o el tope de tiempo de la herramienta que manda los bloques), el sitio quedaría caído sin nadie que lo levante. Además, si la app nueva no arranca, o si a los 60 segundos `GET /` no da 200, el mismo script vuelve al SIGeV viejo y termina con `FRENAR`. Antes de tocar nada comprueba que no sea día 1, que no sea a menos de 30 minutos de una tarea programada, ni antes ni después (00:30, 03:17, 04:00, 07:30, 08:05 y 10:00), y que estén el `.env` nuevo y la compilación de A6.

```bash
# En el servidor, como root. Deja el corte en un archivo de root y lo corre desprendido de la sesión.
( set -e
  S=/root/sigev-corte.sh
  if pgrep -f '[/]root/sigev-corte.sh' >/dev/null; then echo "FRENAR: ya hay un corte en marcha"; exit 1; fi
  ( umask 077; cat > "$S" ) <<'CORTE'
# El corte de la mudanza de SIGeV (fase B, pasos B1 a B4). Lo corre root con nohup.
# Empieza y termina el corte. Si la app nueva no contesta, vuelve solo al SIGeV viejo.
frenar() { echo "FRENAR: $1"; exit 1; }

# Vuelve al SIGeV viejo. Sin set -e: cada paso sigue aunque el anterior falle.
volver() {
  set +e
  echo "== Vuelta atrás: $1"
  sudo -u sigev -H bash -lc 'pm2 delete sigev' || echo "(el PM2 de sigev no tenía la app: se sigue)"
  sudo -u sigev -H rm -f /srv/sigev/.pm2/dump.pm2 /srv/sigev/.pm2/dump.pm2.bak
  for i in $(seq 1 15); do
    ss -tlnH | awk '{print $4}' | grep -qE ':3006$' || break
    sleep 1
  done
  pm2 start sigev || echo "FRENAR YA: el viejo no arrancó (pm2 start sigev): avisar enseguida"
  V=000
  for i in $(seq 1 30); do
    V=$(curl -s -o /dev/null -m 5 -w '%{http_code}' -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/ || true)
    if [ "$V" = 200 ]; then break; fi
    sleep 2
  done
  if [ "$V" = 200 ]; then
    echo "FRENAR: el corte no se hizo y volvió el SIGeV viejo (GET / 200). Motivo: $1"
  else
    echo "FRENAR YA: el corte no se hizo y el SIGeV viejo no contesta (GET / $V): avisar enseguida. Motivo: $1"
  fi
  exit 1
}

set -e
# Guardas: no cambian nada.
id sigev >/dev/null || frenar "no existe el usuario sigev (A1)"
systemctl is-active --quiet pm2-root || frenar "pm2-root no está activo"
systemctl is-active --quiet pm2-sigev || frenar "pm2-sigev no está activo (A5)"
sudo -u sigev -H test -f /srv/sigev/app/.next/BUILD_ID || frenar "falta la compilación de A6"
sudo -u sigev test -s /srv/sigev/app/.env || frenar "falta el .env nuevo (A3)"
if [ "$(date +%d)" = 01 ]; then frenar "hoy es día 1"; fi
M=$((10#$(date +%H)*60 + 10#$(date +%M)))
for t in 30 197 240 450 485 600; do
  d=$((t-M)); if [ "$d" -lt 0 ]; then d=$((-d)); fi
  if [ "$d" -gt 720 ]; then d=$((1440-d)); fi
  if [ "$d" -lt 30 ]; then frenar "es a $d minutos de una tarea programada (tienen que ser 30 o más, antes o después)"; fi
done
# B1
chgrp sigev /var/sigev /var/sigev/backups
chown -R sigev:sigev /var/sigev/uploads /var/sigev/recibos
find /var/sigev/backups -maxdepth 1 -type f -name '*.gpg' -exec chmod 600 {} +
sudo -u sigev test -w /var/sigev/uploads && sudo -u sigev test -w /var/sigev/recibos && sudo -u sigev test -r /var/sigev/backups/LAST_OK || frenar "sigev no tiene los permisos de B1 (no se detuvo nada)"
sudo -u sigev -H rm -rf /srv/sigev/app/.next/cache/fetch-cache
# B2 y B3
echo "== Empieza el corte: $(date '+%H:%M:%S')"
pm2 stop sigev || volver "pm2 stop sigev dio error"
for i in $(seq 1 15); do
  ss -tlnH | awk '{print $4}' | grep -qE ':3006$' || break
  sleep 1
done
if ss -tlnH | awk '{print $4}' | grep -E ':3006$'; then volver "el 3006 siguió ocupado después de detener el viejo"; fi
chown -R sigev:sigev /var/sigev/uploads /var/sigev/recibos
# B4
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && pm2 start deploy/ecosystem.config.cjs && pm2 save' || volver "la app nueva no arrancó en el PM2 de sigev"
C=000
for i in $(seq 1 30); do
  C=$(curl -s -o /dev/null -m 5 -w '%{http_code}' -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/ || true)
  if [ "$C" = 200 ]; then break; fi
  sleep 2
done
if [ "$C" != 200 ]; then volver "a los 60 segundos GET / dio $C y no 200"; fi
echo "== Termina el corte: $(date '+%H:%M:%S')"
echo "Listo: GET / 200 con la app nueva"
CORTE
  bash -n "$S"
  L=/root/sigev-corte-$(date +%F-%H%M%S).log
  nohup bash "$S" > "$L" 2>&1 < /dev/null &
  echo "Corte en marcha. Log: $L"
)
```

Para seguirlo (Ctrl+C deja de mirar; el corte sigue):

```bash
# En el servidor, como root.
tail -n +1 -f "$(ls -t /root/sigev-corte-*.log | head -n 1)"
```

Terminó cuando el log tiene una línea que empieza con `Listo:` (el sitio quedó con la app nueva) o con `FRENAR` (no se cambió nada, o volvió el viejo: la línea dice cuál de las dos).

Riesgo: el único momento de la mudanza con el sitio caído. Lo normal son entre 10 y 30 segundos. Si la app nueva no levanta, el script espera 60 segundos y vuelve solo al viejo: en ese caso el sitio está caído de 1 a 2 minutos. Si el viejo tampoco arrancara, el log termina con `FRENAR YA` y se avisa enseguida. Comprobación: `Listo: GET / 200 con la app nueva` al final del log, y B5. Vuelta atrás de B1 sola (solo si se vuelve del todo a lo viejo y para siempre): `chgrp root /var/sigev /var/sigev/backups && chown -R root:root /var/sigev/uploads /var/sigev/recibos`.

Vuelta atrás de la fase B (mientras no se hizo la C). Es lo que hace solo el script cuando la app nueva no contesta; a mano hace falta si el problema aparece después, en B5 o en B6. Saca la app del PM2 de `sigev`, borra la lista guardada de ese PM2 y vuelve a arrancar la vieja en el PM2 de root. No lleva `set -e`: cada paso sigue aunque el anterior falle, y se puede correr más de una vez.

```bash
# En el servidor, como root. Vuelve al SIGeV viejo. Se puede correr más de una vez.
( systemctl is-active --quiet pm2-root || { echo "FRENAR: pm2-root no está activo"; exit 1; }
  # Si la app nueva no llegó a registrarse, delete da error: no tiene que cortar la vuelta atrás.
  # Solo con pm2-sigev activo: si no, pm2 arrancaría un PM2 de sigev fuera de su servicio.
  if systemctl is-active --quiet pm2-sigev; then
    sudo -u sigev -H bash -lc 'pm2 delete sigev' || echo "(el PM2 de sigev no tenía la app: se sigue)"
  fi
  # pm2 save no guarda una lista vacía: se borra la guardada para que un reinicio no resucite la app nueva.
  sudo -u sigev -H rm -f /srv/sigev/.pm2/dump.pm2 /srv/sigev/.pm2/dump.pm2.bak
  for i in $(seq 1 15); do
    ss -tlnH | awk '{print $4}' | grep -qE ':3006$' || break
    sleep 1
  done
  # La caché de datos de la carpeta vieja no recibió lo que se cambió mientras atendía la nueva.
  rm -rf /root/dev/ciudadela/.next/cache/fetch-cache
  pm2 start sigev || { echo "FRENAR YA: el viejo no arrancó (pm2 start sigev): avisar enseguida"; exit 1; }
  for i in $(seq 1 30); do
    curl -fs -o /dev/null -m 5 -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/ && break
    sleep 2
  done
  curl -s -o /dev/null -m 10 -w 'GET / %{http_code}\n' -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/
)
```

Tarda segundos. Los dueños nuevos de B1 no molestan a root. Tres cosas más:

- Por qué se borra la lista guardada del PM2 de `sigev`. `pm2 save` no guarda una lista vacía, así que después del `pm2 delete` la lista guardada sigue nombrando a la app nueva desde B4, y un reinicio del servidor la resucitaría al lado de la vieja. PM2 lee esa lista solo al arrancar (y, si falta, su copia `.bak`): borrar las dos con PM2 andando no le cambia nada a lo que corre, y el `pm2 save` del próximo corte las vuelve a escribir. Por eso no hace falta apagar el servicio `pm2-sigev`.
- Por qué se borra la caché de datos de la carpeta vieja. Lo que se haya publicado o cambiado en el panel mientras atendía la app nueva no llegó a la caché de la vieja. Sin ella, la vieja vuelve a leer la base. El script del corte no la borra en su vuelta atrás automática porque ahí la app nueva no llegó a atender.
- Un segundo intento de corte es volver a correr el script del corte. Repite los `chown` (lo que el proceso viejo haya creado mientras corría quedó de root) y vuelve a guardar la lista del PM2 de `sigev`.

#### B5. Verificación

Comprueba, en solo lectura, que la app nueva está entera: que PM2 la tiene en `online`, que atiende solo en `127.0.0.1`, que contesta directo y por Nginx, que la guarda de las tareas funciona y que el secreto de la cabecera es el correcto, que puede leer los archivos subidos y escribir en sus carpetas, y que no hay errores nuevos. La cabecera se prueba con la sonda `?force=no` de A3, que no corre nada. Lo único que no es una lectura pura es el devengo de verdad, que fuera del día 1 responde `skipped` sin escribir nada y el día 1 no se corre.

```bash
# En el servidor, como root. Solo lee. El devengo de verdad no se corre el día 1; los demás días responde "skipped" sin escribir nada.
LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
sudo -u sigev -H bash -lc 'pm2 jlist' | node -e "$LISTAR"                     # pm2-logrotate y sigev: online
systemctl is-active --quiet pm2-root && pm2 jlist | node -e "$LISTAR"          # sir, cbinfra, hydro online; sigev stopped
ss -tlnH | awk '{print $4}' | grep -E ':3006$'                                 # solo 127.0.0.1:3006 (ya no *:3006)
for p in / /ingresar; do curl -s -o /dev/null -m 10 -w "$p %{http_code}\n" -H 'Host: vecinalciudadela.ar' "http://127.0.0.1:3006$p"; done   # 200 y 200
curl -s -o /dev/null -m 10 -w 'cron sin secreto %{http_code}\n' -X POST -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/api/cron/accrual   # 401
sudo -u sigev -H curl -q -sS -m 60 -X POST -H 'Host: vecinalciudadela.ar' -H @/srv/sigev/.cron-header 'http://127.0.0.1:3006/api/cron/accrual?force=no' -w ' [%{http_code}]\n'   # {"error":"bad_force",...} [400]: la cabecera y el .env coinciden
[ "$(date +%d)" != 01 ] && sudo -u sigev -H curl -q -sS -m 60 -X POST -H 'Host: vecinalciudadela.ar' -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/accrual -w ' [%{http_code}]\n'   # {"skipped":"not_first_day"} [200]
curl -sk -o /dev/null -m 10 -w 'por Nginx %{http_code}\n' --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/   # 200
F=$(sudo -u sigev ls /var/sigev/uploads/news | head -n 1); [ -n "$F" ] && curl -s -o /dev/null -m 10 -w 'imagen de noticia %{http_code}\n' -H 'Host: vecinalciudadela.ar' "http://127.0.0.1:3006/api/imagenes/noticias/$F"   # 200
sudo -u sigev test -w /var/sigev/uploads && sudo -u sigev test -w /var/sigev/recibos && echo "escritura OK"
sudo -u sigev cat /var/sigev/backups/LAST_OK                                   # la fecha del backup de hoy
sudo -u sigev -H bash -lc 'pm2 logs sigev --err --lines 50 --nostream'         # nada nuevo
```

```bash
# En la PC, en Git Bash.
curl -s -o /dev/null -w '%{http_code}\n' https://vecinalciudadela.ar/          # 200
```

Los nombres de los archivos de `uploads/news` son identificadores al azar, no datos personales.

Mariano entra al panel (el ingreso es una server action que termina en `redirect()`: prueba lo de `-H 127.0.0.1`), abre Salud (la tarjeta del backup tiene que decir que está al día, no "sin permiso") y descarga un recibo en PDF (prueba que la app lee `recibos` y el logo desde su carpeta). Después:

```bash
# En el servidor, como root.
sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 200 --nostream' | grep -c 'failed to get redirect response'   # 0
```

Riesgo: ninguno. Si algo falla: vuelta atrás de la fase B.

#### B6. Prueba de reinicio

Reinicia el servicio `pm2-sigev` (otros 5 a 10 segundos de corte) para probar que la app vuelve sola, que es lo que va a pasar cuando se reinicie el servidor.

```bash
# En el servidor, como root.
( set -e
  systemctl restart pm2-sigev
  for i in $(seq 1 30); do
    curl -fs -o /dev/null -m 5 -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/ && break
    sleep 2
  done
  systemctl is-active pm2-sigev pm2-root pm2-drmartin
  LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
  sudo -u sigev -H bash -lc 'pm2 jlist' | node -e "$LISTAR"
  for p in / /ingresar; do curl -s -o /dev/null -m 10 -w "$p %{http_code}\n" -H 'Host: vecinalciudadela.ar' "http://127.0.0.1:3006$p"; done
  ss -tlnH | awk '{print $4}' | grep -E ':3006$'
)
```

Riesgo: bajo. Comprobación: los tres servicios `active`, `sigev online` con un número de proceso nuevo, 200 y 200, y `127.0.0.1:3006`. Vuelta atrás: si no volvió sola, `sudo -u sigev -H bash -lc 'cd /srv/sigev/app && pm2 start deploy/ecosystem.config.cjs && pm2 save'`; si tampoco, la vuelta atrás de la fase B.

### Fase C. Sacar a SIGeV del PM2 de root

| OK | Corte del sitio | Toca algo compartido |
|---|---|---|
| **Explícito y aparte**, el mismo día. Recién cuando B5 y B6 pasaron y Mariano probó el panel. | No | El PM2 de root: `pm2 delete sigev` y `pm2 save`, que `VPS.md` prohíbe como rutina. Es un paso único. |

Por qué el mismo día: el servidor tiene un reinicio pendiente. Sin el `save`, el próximo reinicio resucitaría el SIGeV viejo (la lista guardada de root todavía lo tiene en `online`) y pelearía por el 3006 con el nuevo.

Antes de empezar: entrada en la bitácora ("SIGeV: `pm2 delete sigev` y `pm2 save` en el PM2 de root, paso único") con commit y push del kit. Otra al terminar la fase.

#### C1. Comprobar y guardar una copia

Comprueba que `sir`, `cbinfra` y `hydro` están en `online` (si alguno no lo está, se frena: `pm2 save` guardaría ese estado), anota sus números de proceso y guarda una copia de la lista de root.

```bash
# En el servidor, como root.
( set -e -o pipefail
  systemctl is-active --quiet pm2-root || { echo "FRENAR: pm2-root no está activo"; exit 1; }
  A=/root/.pm2/dump.pm2.antes-mudanza-sigev
  if [ -e "$A" ]; then echo "FRENAR: ya existe $A"; exit 1; fi
  pm2 jlist | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const l=JSON.parse(s);for(const p of l)console.log(p.name,p.pm2_env.status,p.pid);for(const n of ["sir","cbinfra","hydro"]){const p=l.find(x=>x.name===n);if(!p||p.pm2_env.status!=="online"){console.log("FRENAR: "+n+" no está online");process.exit(1)}}})' | tee /root/sigev-pm2-root-antes-C.txt
  cp -p /root/.pm2/dump.pm2 "$A"
  ls -l /root/.pm2/dump.pm2 "$A"
)
```

Riesgo: ninguno. Comprobación: los tres `online`, `sigev stopped` y la copia del mismo tamaño que el original. Vuelta atrás: no hace falta.

#### C2. Sacarlo y guardar la lista

Borra la entrada `sigev` del PM2 de root (estaba detenida desde B2) y guarda la lista. Antes comprueba, en el mismo bloque, que el que atiende es el nuevo y que la lista viva de root es exactamente la conocida: `sir`, `cbinfra`, `hydro` y `pm2-logrotate` en `online`, y `sigev` en `stopped`. Si hubiera un proceso de más o de menos, o si `sigev` estuviera en `online` (por ejemplo, porque se hizo la vuelta atrás de B), frena: `pm2 save` dejaría guardado ese estado en la lista compartida, y `pm2 delete sigev` tiraría el sitio. Después comprueba que la lista guardada tiene exactamente `sir`, `cbinfra` y `hydro` (solo los nombres: el archivo tiene variables de entorno y no se muestra) y que esos tres siguen con el mismo número de proceso, es decir, que no se reiniciaron.

```bash
# En el servidor, como root. Paso único.
( set -e -o pipefail
  systemctl is-active --quiet pm2-root || { echo "FRENAR: pm2-root no está activo"; exit 1; }
  test -s /root/.pm2/dump.pm2.antes-mudanza-sigev || { echo "FRENAR: falta la copia de C1"; exit 1; }
  # El que atiende tiene que ser el nuevo.
  ss -tlnH | awk '{print $4}' | grep -qx '127.0.0.1:3006' || { echo "FRENAR: el 3006 no está en 127.0.0.1 (no atiende el nuevo)"; exit 1; }
  # La lista viva de root tiene que ser exactamente la conocida. La guarda termina con 0 si además está
  # sigev detenido, con 3 si sigev ya no está (este bloque se cortó después del delete) y con 1 en otro caso.
  GUARDA='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const v=JSON.parse(s).map(p=>p.name+" "+p.pm2_env.status).sort().join("|");const sin=["cbinfra online","hydro online","pm2-logrotate online","sir online"];const con=[...sin,"sigev stopped"].sort().join("|");if(v===con)process.exit(0);if(v===sin.join("|"))process.exit(3);console.log("FRENAR: la lista del PM2 de root no es la esperada: "+v);process.exit(1)})'
  R=0; pm2 jlist | node -e "$GUARDA" || R=$?
  case "$R" in
    0) pm2 delete sigev ;;
    3) echo "sigev ya no estaba en el PM2 de root: solo falta guardar la lista" ;;
    *) exit 1 ;;
  esac
  pm2 save
  echo "## Nombres en la lista guardada"
  node -e 'for (const p of JSON.parse(require("fs").readFileSync("/root/.pm2/dump.pm2","utf8"))) console.log(p.name)' | sort
  echo "## Diferencias con lo de antes (solo tiene que faltar sigev)"
  LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
  diff /root/sigev-pm2-root-antes-C.txt <(pm2 jlist | node -e "$LISTAR") || true
)
```

Si el bloque se cortó entre el `delete` y el `save`, se vuelve a correr entero: la guarda reconoce que `sigev` ya no está y solo guarda la lista.

Riesgo: medio, por ser el PM2 compartido; acotado porque se comprueba en el mismo bloque antes de tocar y se compara después. Comprobación: los nombres son `cbinfra`, `hydro` y `sir`, y el `diff` muestra solo la línea de `sigev stopped` que se fue. Residuo conocido: `/root/.pm2/dump.pm2.bak` (la copia que PM2 hace solo antes de guardar) y la copia de C1 guardan las variables del SIGeV viejo, legibles solo por root. La copia se borra en la fase H; el `.bak` se pisa solo si alguna vez hay otro `pm2 save` de root.

Vuelta atrás después de la C: es el bloque de la vuelta atrás de la fase B, con una diferencia. El viejo ya no está en el PM2 de root, así que se vuelve a crear con el comando con que se creó (`docs/03`, línea 30). La carpeta vieja queda intacta hasta la fase H. Para que el viejo sobreviva a un reinicio haría falta otro `pm2 save` de root, con OK. Un segundo intento de corte, después, es volver a correr el script del corte.

```bash
# En el servidor, como root. Vuelve al SIGeV viejo después de la fase C. Se puede correr más de una vez.
( systemctl is-active --quiet pm2-root || { echo "FRENAR: pm2-root no está activo"; exit 1; }
  # Si la app nueva no está en el PM2 de sigev, delete da error: no tiene que cortar la vuelta atrás.
  if systemctl is-active --quiet pm2-sigev; then
    sudo -u sigev -H bash -lc 'pm2 delete sigev' || echo "(el PM2 de sigev no tenía la app: se sigue)"
  fi
  # pm2 save no guarda una lista vacía: se borra la guardada para que un reinicio no resucite la app nueva.
  sudo -u sigev -H rm -f /srv/sigev/.pm2/dump.pm2 /srv/sigev/.pm2/dump.pm2.bak
  for i in $(seq 1 15); do
    ss -tlnH | awk '{print $4}' | grep -qE ':3006$' || break
    sleep 1
  done
  # La caché de datos de la carpeta vieja no recibió lo que se cambió mientras atendía la nueva.
  rm -rf /root/dev/ciudadela/.next/cache/fetch-cache
  ( cd /root/dev/ciudadela && pm2 start npm --name sigev -- start ) || echo "(pm2 no lo creó: si dice 'Script already launched', ya estaba creado; el código de abajo dice si atiende)"
  for i in $(seq 1 30); do
    curl -fs -o /dev/null -m 5 -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/ && break
    sleep 2
  done
  curl -s -o /dev/null -m 10 -w 'GET / %{http_code}\n' -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/
)
```

### Fase D. Primer despliegue completo con el script nuevo

| OK | Corte del sitio | Toca algo compartido |
|---|---|---|
| Uno de Mariano para la fase. Como el corte: a más de 30 minutos de una tarea programada y nunca el día 1. | Puede dar errores de 1 a 3 minutos mientras compila (pasa hoy en cada despliegue). Quien tenga el panel abierto tiene que recargar. | No |

Corre el backup previo y el script de despliegue nuevo sobre el mismo commit. Prueba el circuito entero que se va a usar de acá en adelante. Adaptado de drmartin 4.1.

El despliegue corre con `nohup` y su salida va a un log en `/root`, como hace drmartin (bitácora del 17/11 al 19/11/2026): si se corta la luz o la sesión SSH, el despliegue sigue igual hasta el final, en vez de cortarse a la mitad, que es justo cuando el sitio queda roto. `< /dev/null` hace que no lea nada de la sesión. El log no tiene secretos: el script nunca muestra el `.env`.

El bloque es el de desplegar de 4.1 del runbook, tal cual, y frena solo: antes de cambiar nada, y antes del backup previo (que va adentro del bloque: no se corre aparte), termina en `FRENAR` si es día 1, si está a menos de 30 minutos de una tarea programada, si `/srv/sigev/app` no está en `main` (lo está desde el clon de A2) o si ya hay un despliegue en curso. La guarda del despliegue en curso ve también uno de drmartin, que usa la misma ruta relativa: si frena y no hay uno de SIGeV, `pgrep -af '[d]eploy/scripts/deploy.sh'` dice de quién es; se espera a que termine y se vuelve a correr.

```bash
# En el servidor, como root (el despliegue corre como sigev).
( set -e
  if [ "$(date +%d)" = 01 ]; then echo "FRENAR: hoy es día 1: no se despliega (no se cambió nada)"; exit 1; fi
  M=$((10#$(date +%H)*60 + 10#$(date +%M)))
  for t in 30 197 240 450 485 600; do
    d=$((t-M)); if [ "$d" -lt 0 ]; then d=$((-d)); fi
    if [ "$d" -gt 720 ]; then d=$((1440-d)); fi
    if [ "$d" -lt 30 ]; then echo "FRENAR: es a $d minutos de una tarea programada (tienen que ser 30 o más; no se cambió nada)"; exit 1; fi
  done
  [ "$(sudo -u sigev -H git -C /srv/sigev/app symbolic-ref -q --short HEAD || true)" = main ] || { echo "FRENAR: /srv/sigev/app no está en main (quedó así de una vuelta atrás): para volver, el segundo bloque de 4.2 (no se cambió nada)"; exit 1; }
  if pgrep -f '[d]eploy/scripts/deploy.sh' >/dev/null; then echo "FRENAR: ya hay un despliegue en curso (no se cambió nada)"; exit 1; fi
  /etc/sigev/backup-predeploy.sh
  L=/root/sigev-deploy-$(date +%F-%H%M%S).log
  nohup sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh > "$L" 2>&1 < /dev/null &
  echo "Despliegue en marcha. Log: $L"
)
```

Para seguirlo (Ctrl+C deja de mirar; el despliegue sigue):

```bash
# En el servidor, como root.
tail -n +1 -f "$(ls -t /root/sigev-deploy-*.log | head -n 1)"
```

Terminó cuando el log tiene una línea que empieza con `Listo:` (salió bien) o un error después del último `==>` (salió mal), y `pgrep -f '[d]eploy/scripts/deploy.sh'` ya no devuelve nada. Los corchetes son para que `pgrep` no se encuentre a sí mismo cuando el comando llega dentro de otro.

Riesgo: medio. Si el script falla en `==> Dependencias` o después, `npm ci` ya reemplazó las dependencias y la compilación borra y rehace `.next` con la app corriendo: el sitio puede quedar roto hasta que un despliegue termine bien. Comprobación: termina en una línea que empieza con `Listo:`; la foto de después es idéntica a la de antes. Vuelta atrás: leer el error desde el último `==>`. Si la causa es obvia, corregir y volver a correr. Si no, volver al SIGeV viejo con la vuelta atrás de la fase C y después investigar. Si el bloque ya no deja volver a correr porque frena por el horario, no se saltea la guarda: se vuelve al SIGeV viejo con la vuelta atrás de la fase C, que no mira la hora. Por eso D se lanza con margen dentro de su ventana, no en sus últimos minutos.

Con esto verificado entra en vigencia "Despliegue sin esperar a Mariano" (sección 9), y se puede volver a publicar y a cambiar configuración en el panel.

### Fase E. Tareas programadas y backup

| OK | Corte del sitio | Toca algo compartido |
|---|---|---|
| Uno de Mariano para la fase, con las diferencias de los dos crontabs a la vista. El mismo día que el corte y antes de las 04:00. A más de 30 minutos de cualquier tarea programada, y el backup a mano de E1 nunca entre las 03:00 y las 05:00. | No | El crontab de root y el backup de `cbinfra` y `sir_database` |

Mientras no se haga esta fase, las tareas siguen andando: las del crontab de root llaman por `https://vecinalciudadela.ar`, y Nginx se las pasa a la app nueva.

**Regla: E se hace el mismo día que el corte y antes de las 04:00**, es decir, antes del primer backup nocturno que le siga. Hasta que E instala el script nuevo, el backup de las 04:00 es el viejo, que deja unos segundos los volcados sin cifrar de `cbinfra` y `sir_database` con lectura para todos; y desde B1 la carpeta `/var/sigev/backups` es legible por el grupo `sigev`. Si pasaran unas 04:00 entre B y E, la app (el usuario `sigev`) podría leer esos volcados durante esos segundos. Si no se llega a hacer E antes de las 04:00, antes de esa hora se le saca a `sigev` la lectura de la carpeta, y se le devuelve al empezar E. Mientras tanto la tarjeta del backup de Salud dice "sin permiso" (amarillo); el backup corre igual.

```bash
# En el servidor, como root. Solo si E no se va a hacer antes de las 04:00.
chgrp root /var/sigev/backups && stat -c '%a %U:%G %n' /var/sigev/backups     # 750 root:root
```

Mientras la carpeta esté así, `deploy.sh` frena antes de cambiar nada (`sigev` no puede leer la carpeta de `BACKUP_DIR`). Si hay que desplegar (la fase D, por ejemplo), se le devuelve la lectura con el bloque de abajo, se despliega y, si E sigue sin hacerse, se le vuelve a sacar antes de las 04:00.

```bash
# En el servidor, como root. Al empezar E, solo si se corrió el bloque de arriba.
chgrp sigev /var/sigev/backups && sudo -u sigev cat /var/sigev/backups/LAST_OK
```

Antes de empezar: entrada en la bitácora ("SIGeV: cambia el crontab de root; queda solo la línea del backup, con `/etc/sigev/backup.sh`") con commit y push del kit. Otra al terminar la fase.

#### E1. Probar el backup nuevo con la línea vieja todavía instalada

Corre a mano el backup desde su copia nueva. Si falla, no se toca el crontab y el de las 04:00 sigue siendo el viejo: así no hay un solo día sin backup. Corre desprendido de la sesión, con su salida en un log de `/root` (no en `/var/log/sigev-backup.log`, que queda solo para las corridas de cada noche). El script no tiene candado, y dos corridas a la vez pisarían los mismos archivos: por eso el bloque frena si ya hay una corriendo o si es entre las 03:00 y las 05:00.

```bash
# En el servidor, como root. Vuelca las tres bases y sube a Drive. Corre desprendido de la sesión.
( set -e
  if pgrep -f '[/]etc/sigev/backup.sh|[/]scripts/backup.sh' >/dev/null; then echo "FRENAR: ya hay un backup corriendo"; exit 1; fi
  case "$(date +%H)" in 03|04) echo "FRENAR: muy cerca del backup de las 04:00 (el script no tiene candado)"; exit 1 ;; esac
  L=/root/sigev-backup-a-mano-$(date +%F-%H%M%S).log
  nohup /etc/sigev/backup.sh > "$L" 2>&1 < /dev/null &
  echo "Backup en marcha. Log: $L"
)
```

Para seguirlo (Ctrl+C deja de mirar; el backup sigue):

```bash
# En el servidor, como root.
tail -n +1 -f "$(ls -t /root/sigev-backup-a-mano-*.log | head -n 1)"
```

Terminó cuando el log dice `[backup] OK` con la fecha (salió bien) o `[backup] FAILED at line` (salió mal). Después, las comprobaciones. Frenan solas, no son a ojo: las pruebas de permisos de la PC se saltean en Windows (sección 10), así que esta es la única vez que los permisos se comprueban de verdad.

```bash
# En el servidor, como root. Solo lee. Se corre dentro de los 30 minutos del backup de recién.
( set -e
  D=$(date +%F)
  B=/var/sigev/backups
  for f in "sigev-$D.sql.gz.gpg" "cbinfra-$D.sql.gz.gpg" "sir_database-$D.sql.gz.gpg" "files-$D.tar.gz.gpg"; do
    [ "$(stat -c '%a %U' "$B/$f" 2>/dev/null)" = "600 root" ] || { echo "FRENAR: $B/$f falta o no es 600 de root"; exit 1; }
    [ -n "$(find "$B/$f" -mmin -30)" ] || { echo "FRENAR: $B/$f no es de recién"; exit 1; }
  done
  C=$(find "$B" \( -name '*.gz' -o -name '.trabajo-*' \) -print)
  [ -z "$C" ] || { echo "FRENAR: quedó algo sin cifrar en $B:"; printf '%s\n' "$C"; exit 1; }
  [ "$(stat -c '%a %U' "$B/LAST_OK")" = "644 root" ] || { echo "FRENAR: LAST_OK tiene que ser 644 de root"; exit 1; }
  [ -n "$(find "$B/LAST_OK" -mmin -30)" ] || { echo "FRENAR: LAST_OK no es de recién"; exit 1; }
  sudo -u sigev cat "$B/LAST_OK" || { echo "FRENAR: sigev no puede leer LAST_OK"; exit 1; }
  N=$(rclone lsf gdrive:sigev-backups --include "*-$D*.gpg" | wc -l)
  [ "$N" -eq 4 ] || { echo "FRENAR: en Drive hay $N archivos de hoy y tienen que ser 4"; exit 1; }
  echo "OK: los cuatro .gpg de hoy están en el servidor (600 root) y en Drive, no quedó nada en claro y sigev lee LAST_OK (644)"
)
```

Riesgo: bajo; corre lo mismo que cada noche, con los seis cambios de 5.1 y sin ninguna variable de entorno (los valores de hoy). Comprobación: `[backup] OK` en el log y la línea `OK:` del bloque de comprobaciones. Si algo falla: no se sigue con E2. Vuelta atrás: no hace falta.

#### E2. Copia del crontab de root

```bash
# En el servidor, como root.
( set -e
  C=/root/crontab-root.antes-mudanza-sigev
  if [ -e "$C" ]; then echo "FRENAR: ya existe $C (no se pisa una copia buena)"; exit 1; fi
  ( umask 077; crontab -l > "$C" )
  test -s "$C"
  stat -c '%a %U %n' "$C"                            # 600 root
)
```

Vuelta atrás: no hace falta.

#### E3. Instalar los dos crontabs en el mismo bloque

Primero se vuelven a correr los dos primeros bloques de A8 (el crontab de `sigev` y el de root) y se le muestran a Mariano sus diferencias. Con su OK se instalan los dos en el mismo bloque, para que ninguna tarea corra dos veces ni se pierda. `crontab -` reemplaza el crontab entero: por eso el bloque frena si el de root ya no es igual a la copia de E2, porque pisarlo borraría lo que otro haya agregado en el medio. Adaptado de drmartin 2.9.

```bash
# En el servidor, como root.
( set -e
  N=/root/sigev-crontab-nuevo
  R=/root/sigev-crontab-root-nuevo
  test -s "$N" || { echo "FRENAR: falta $N (volver a traerlo, A8)"; exit 1; }
  test -s "$R" || { echo "FRENAR: falta $R (volver a armarlo, A8)"; exit 1; }
  test -s /root/crontab-root.antes-mudanza-sigev || { echo "FRENAR: falta la copia del crontab de root (E2)"; exit 1; }
  diff -q <(crontab -l) /root/crontab-root.antes-mudanza-sigev >/dev/null || { echo "FRENAR: el crontab de root cambió desde la copia de E2: mirar qué cambió y avisar"; exit 1; }
  [ "$(stat -c '%a %U' /srv/sigev/.cron-header)" = "600 sigev" ] || { echo "FRENAR: /srv/sigev/.cron-header tiene que ser 600 de sigev"; exit 1; }
  sudo -u sigev crontab - < "$N"
  crontab - < "$R"
  rm "$N" "$R"
  echo "## crontab de sigev"; sudo -u sigev crontab -l
  echo "## crontab de root"; crontab -l
  # Los backups que el script viejo dejó en 644 entre B y E pasan a 600, como los nuevos.
  find /var/sigev/backups -maxdepth 1 -type f -name '*.gpg' -exec chmod 600 {} +
  find /var/sigev/backups -maxdepth 1 -type f -name '*.gpg' ! -perm 600 -print   # nada
)
```

Riesgo: medio, por ser el crontab de root. Comprobación: el de `sigev` dice las cinco líneas de `deploy/cron/sigev.crontab`; el de root, solo la línea del backup con `/etc/sigev/backup.sh`; ningún `.gpg` fuera de `600`. Vuelta atrás (desde ese momento el backup de las 04:00 vuelve a ser el viejo, y vuelve a valer la regla de arriba sobre la lectura de `/var/sigev/backups`; mientras `sigev` no la tenga, `deploy.sh` frena sin cambiar nada):

```bash
# En el servidor, como root.
( set -e
  test -s /root/crontab-root.antes-mudanza-sigev
  crontab /root/crontab-root.antes-mudanza-sigev
  sudo -u sigev crontab -r
  crontab -l
)
```

#### E4. Probar la cabecera y una tarea a mano

Primero la sonda de A3, que sirve cualquier día y no corre nada: con la cabecera, `?force=no` responde 400. Después, si no es día 1, corre el devengo como lo correría el crontab, como `sigev`, y mira su log. Fuera del día 1 responde `skipped` y no escribe nada en la base; el día 1 no se corre a mano, porque actuaría de verdad.

```bash
# En el servidor, como root (corre como sigev). No escribe nada en la base.
sudo -u sigev -H curl -q -sS -m 60 -X POST -H 'Host: vecinalciudadela.ar' -H @/srv/sigev/.cron-header 'http://127.0.0.1:3006/api/cron/accrual?force=no' -w ' [%{http_code}]\n'   # {"error":"bad_force",...} [400]
if [ "$(date +%d)" = 01 ]; then
  echo "hoy es día 1: el devengo a mano no se corre"
else
  sudo -u sigev -H bash -c '{ date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/accrual --max-time 900 -w " [%{http_code}]\n"; } >> /srv/sigev/logs/cron-accrual.log 2>&1'
  sudo -u sigev -H tail -n 2 /srv/sigev/logs/cron-accrual.log       # la fecha y {"skipped":"not_first_day"} [200]
fi
```

A la mañana siguiente, después de las 10:00. Acá se ve por primera vez si el `\%` del crontab le llega bien a `curl`: la corrida a mano de arriba usa otras comillas y no lo prueba. La última línea de cada log tiene que terminar con el código entre corchetes, por ejemplo `[200]`.

```bash
# En el servidor, como root. Solo lee.
for t in accrual reconcile digest applications reminder; do
  echo "== $t"
  sudo -u sigev -H tail -n 2 "/srv/sigev/logs/cron-$t.log"          # la fecha de hoy y la respuesta
  sudo -u sigev -H tail -n 1 "/srv/sigev/logs/cron-$t.log" | grep -qE ' \[[0-9]{3}\]$' && echo "código entre corchetes: OK" || echo "FRENAR: la última línea de cron-$t.log no termina con el código entre corchetes (revisar el porcentaje del crontab)"
done
grep '\[backup\]' /var/log/sigev-backup.log | tail -n 2               # [backup] OK de las 04:00, ya con el script nuevo
```

Y Mariano abre `/admin/salud`: las tareas y el backup sin alertas nuevas.

### Fase F. Nginx: dos cambios, solo en archivos de SIGeV

| OK | Corte del sitio | Toca algo compartido |
|---|---|---|
| Uno de Mariano para la fase. Antes, un subagente con Fable en esfuerzo Alto revisa el diff y la secuencia contra `VPS.md`. | No: Nginx se recarga, no se reinicia | Nginx: la recarga es para todos los sitios |

**F va después de E**: si se cerrara `/api/cron/` con las tareas todavía llamando por internet, las cinco darían 404.

Antes de empezar: entrada en la bitácora ("SIGeV: cambia `vecinalciudadela.ar` en Nginx y se da de baja `sigev.redaccion.ar`; dos recargas") con commit y push del kit. Otra al terminar la fase.

#### F0. Copia y comprobaciones previas

Guarda una copia de toda la configuración de Nginx con fecha y hora, comprueba que la configuración actual está sana y que HTTP/2 lo siguen pidiendo otros sitios (HTTP/2 es del puerto 443 entero, no de cada sitio: si el único que lo pedía se fuera, cambiaría para todos). La copia se crea con `umask 077`, legible solo por root: adentro va todo `/etc/nginx`, también un archivo con un secreto de otro sistema (`/etc/nginx/drmartin/estadisticas-origen.conf`, la cabecera de origen de drmartin). Adaptado de drmartin 3.0.

```bash
# En el servidor, como root.
( set -e
  B=/root/nginx-antes-sigev-$(date +%F-%H%M%S).tgz
  ( umask 077; tar czf "$B" /etc/nginx )
  ls -l "$B"                                         # -rw------- root
  nginx -t
)
grep -RnE 'listen[^;]*443' /etc/nginx/sites-enabled/
```

Comprobación: `nginx -t` dice `test is successful`; en la salida del `grep` hay líneas con `http2` de sitios que no son `sigev.redaccion.ar` (Atenea, `vecinalciudadela.ar` y drmartin). Si no: frenar.

Una recarga de Nginx pone en marcha todo lo que haya cambiado en `/etc/nginx`, también lo que otra sesión haya dejado instalado sin recargar. drmartin lo comprueba antes de cada recarga (bitácora del 17/11 y del 18/11/2026), pero su runbook no trae el comando. El de abajo es una propuesta **sin probar**: toma la hora en que arrancó un proceso trabajador de Nginx de los que están atendiendo (los trabajadores se renuevan en cada recarga, y se descartan los viejos que todavía se están apagando) y lista lo que cambió después. **Se prueba acá, en solo lectura, antes de usarlo como guarda** en F2 y en F4.

```bash
# En el servidor, como root. Solo lee.
W=$(ps -eo pid=,args= | awk '/nginx: worker process/ && !/shutting down/ && !/awk/ {print $1; exit}')
T=$(ps -o lstart= -p "$W")
echo "trabajador de Nginx: $W. Arrancó (última recarga): $T"
find /etc/nginx \( -type f -o -type l \) -newermt "$T" -print      # nada: nadie dejó cambios sin recargar
```

Sirve si muestra una hora creíble (la de la última recarga anotada en la bitácora, o posterior) y el `find` no da error. Si lista algo, hay cambios de otro sin recargar: frenar y avisar a Mariano. Si no sirve (no encuentra el proceso, la hora no es creíble o el `find` no la entiende), en F2 y en F4 la guarda se reemplaza por una comparación a ojo: la hora de la última recarga se mira en `journalctl -u nginx -n 20 --no-pager`, y se corre `find /etc/nginx \( -type f -o -type l \) -newermt '<fecha y hora de la última recarga>' -print`.

Lo que la guarda no ve: un enlace quitado de `sites-enabled` sin recargar (no deja ningún archivo más nuevo).

#### F1. Medir antes

```bash
# En el servidor, como root. Solo lee.
curl -sk -o /dev/null -m 10 -w 'webhook %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/webhooks/mp   # anotar el código (400 esperado: sin topic= no se audita ni se escribe nada)
curl -sk -o /dev/null -m 10 -w 'cron %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/cron/accrual      # 401
```

#### F2. Instalar el `vecinalciudadela.ar` nuevo

Instala la copia de A8 guardando la anterior con fecha y hora. Si `nginx -t` ya falla antes, no toca nada; si la nueva ya está instalada, no hace nada (así un segundo intento no guarda como "anterior" el archivo nuevo); si la nueva no pasa, vuelve sola a la anterior. No recarga: eso es otro paso. Adaptado de drmartin 3.3.

```bash
# En el servidor, como root. Primero se vuelve a correr el bloque de Nginx de A8 y se muestra su diferencia.
( set -e
  test -s /root/sigev-vecinalciudadela.ar.conf || { echo "FRENAR: falta /root/sigev-vecinalciudadela.ar.conf (volver a traerla, A8)"; exit 1; }
  nginx -t || { echo "FRENAR: nginx -t ya falla antes de cambiar nada (no se tocó nada): avisar"; exit 1; }
  if cmp -s /root/sigev-vecinalciudadela.ar.conf /etc/nginx/sites-available/vecinalciudadela.ar; then echo "La nueva ya está instalada: no se hace nada. Si no se recargó, falta recargar (con el OK de Mariano)."; exit 0; fi
  A=/root/sigev-vecinalciudadela.ar.conf.anterior-$(date +%F-%H%M%S)
  cp /etc/nginx/sites-available/vecinalciudadela.ar "$A"
  diff "$A" /root/sigev-vecinalciudadela.ar.conf || true
  install -o root -g root -m 644 /root/sigev-vecinalciudadela.ar.conf /etc/nginx/sites-available/vecinalciudadela.ar
  if nginx -t; then
    echo "OK: la nueva pasa nginx -t. La anterior quedó en $A. Falta recargar (con el OK de Mariano)."
  else
    install -o root -g root -m 644 "$A" /etc/nginx/sites-available/vecinalciudadela.ar
    nginx -t || echo "FRENAR YA: tampoco pasa con la anterior: avisar enseguida"
    echo "FRENAR: la nueva no pasa nginx -t y volvió la anterior ($A). No se recargó nada: avisar."
    exit 1
  fi
)
```

Si terminó en `OK`, con el OK de Mariano se recarga. Antes, la guarda de F0: lo único que cambió en `/etc/nginx` desde la última recarga tiene que ser el archivo de SIGeV.

```bash
# En el servidor, como root.
( set -e
  nginx -t
  W=$(ps -eo pid=,args= | awk '/nginx: worker process/ && !/shutting down/ && !/awk/ {print $1; exit}')
  T=$(ps -o lstart= -p "$W" 2>/dev/null || true)
  [ -n "$T" ] || { echo "FRENAR: la guarda de cambios sin recargar no sirvió (no encontró el trabajador de Nginx): comparar a ojo (F0)"; exit 1; }
  P=$(find /etc/nginx \( -type f -o -type l \) -newermt "$T" -print)
  printf '%s\n' "$P"
  [ "$P" = /etc/nginx/sites-available/vecinalciudadela.ar ] || { echo "FRENAR: en /etc/nginx hay otros cambios sin recargar, o falta el de SIGeV: avisar"; exit 1; }
  systemctl reload nginx
)
```

Si en F0 el comando no sirvió, este bloque no se usa: se hace la comparación a ojo de F0 y, si lo único que aparece es `/etc/nginx/sites-available/vecinalciudadela.ar`, se corre `nginx -t && systemctl reload nginx`.

Riesgo: bajo; la única diferencia es la `location` nueva. Desde F2, volver al crontab viejo de root (la vuelta atrás de E) exige volver atrás F2 primero: las líneas viejas llaman por `https://vecinalciudadela.ar/api/cron/...`, y Nginx les contestaría 404. Vuelta atrás después de recargar: se corre el bloque de la vuelta atrás de 4.9 del runbook, que hace lo mismo que el de abajo y además, antes de tocar nada, corre la guarda de cambios de otros sin recargar que se pide antes de cada recarga. El de abajo queda como referencia: elige sola la copia anterior más nueva (`ls -t /root/sigev-vecinalciudadela.ar.conf.anterior-*` las lista, la más nueva primero), frena si no hay ninguna, y recarga solo si `nginx -t` pasa; si no pasa, deja instalado el archivo que estaba (un archivo que no pasa `nginx -t` le impediría recargar a todos los sitios del servidor).

```bash
# En el servidor, como root. Vuelve a la anterior más nueva.
( set -e
  A=$(ls -t /root/sigev-vecinalciudadela.ar.conf.anterior-* | head -n 1)
  test -s "$A" || { echo "FRENAR: no hay una anterior guardada"; exit 1; }
  D=$(mktemp /root/sigev-vecinalciudadela.ar.conf.deshacer-XXXXXX)
  cp /etc/nginx/sites-available/vecinalciudadela.ar "$D"
  install -o root -g root -m 644 "$A" /etc/nginx/sites-available/vecinalciudadela.ar
  if nginx -t; then
    systemctl reload nginx
    rm -f "$D"
    echo "Volvió $A"
  else
    install -o root -g root -m 644 "$D" /etc/nginx/sites-available/vecinalciudadela.ar
    rm -f "$D"
    echo "FRENAR: la anterior ($A) no pasa nginx -t. Quedó instalada la que estaba y no se recargó nada: avisar."
    exit 1
  fi
)
```

#### F3. Comprobar

```bash
# En el servidor, como root. Solo lee.
curl -sk -o /dev/null -m 10 -w 'cron por Nginx %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/cron/accrual   # 404
curl -s -o /dev/null -m 10 -w 'cron directo %{http_code}\n' -X POST -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/api/cron/accrual                      # 401
curl -sk -o /dev/null -m 10 -w 'webhook %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/webhooks/mp          # el mismo de F1
curl -sk -o /dev/null -m 10 -w 'raíz %{http_code}\n' --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/                                   # 200
```

```bash
# En la PC, en Git Bash.
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://vecinalciudadela.ar/api/cron/accrual   # 404
curl -s -o /dev/null -w '%{http_code}\n' https://vecinalciudadela.ar/                           # 200
```

Si el primero de la PC diera 403 en vez de 404, el que contesta es Cloudflare y no Nginx (`docs/10` §4.8): vale la comprobación hecha desde el servidor.

#### F4. Dar de baja `sigev.redaccion.ar`

Quita el enlace que habilita el sitio viejo de prueba. El archivo queda en `sites-available`. Desde entonces `sigev.redaccion.ar` cae en `000-catchall`, que corta la conexión sin responder (código 444). Antes de quitar el enlace corre la guarda de F0: después de la recarga de F2 no tiene que haber ningún cambio sin recargar. Adaptado de drmartin 3.9.

```bash
# En el servidor, como root.
( set -e
  test -L /etc/nginx/sites-enabled/sigev.redaccion.ar || { echo "FRENAR: no está el enlace de sigev.redaccion.ar"; exit 1; }
  test -e /etc/nginx/sites-available/sigev.redaccion.ar || { echo "FRENAR: no está el archivo en sites-available: no se quita el enlace sin él"; exit 1; }
  W=$(ps -eo pid=,args= | awk '/nginx: worker process/ && !/shutting down/ && !/awk/ {print $1; exit}')
  T=$(ps -o lstart= -p "$W" 2>/dev/null || true)
  [ -n "$T" ] || { echo "FRENAR: la guarda de cambios sin recargar no sirvió (no encontró el trabajador de Nginx): comparar a ojo (F0)"; exit 1; }
  P=$(find /etc/nginx \( -type f -o -type l \) -newermt "$T" -print)
  [ -z "$P" ] || { echo "FRENAR: en /etc/nginx hay cambios sin recargar: avisar"; printf '%s\n' "$P"; exit 1; }
  rm /etc/nginx/sites-enabled/sigev.redaccion.ar
  nginx -t
  systemctl reload nginx
)
curl -sk -o /dev/null -m 10 -w 'sigev.redaccion.ar %{http_code}\n' --resolve sigev.redaccion.ar:443:127.0.0.1 https://sigev.redaccion.ar/   # 000: el catchall corta sin responder
```

Si en F0 el comando no sirvió, las cinco líneas de la guarda (de `W=` a `[ -z "$P" ]`) se reemplazan por la comparación a ojo de F0, que no tiene que listar nada.

Si `nginx -t` fallara después de quitar el enlace, se vuelve a poner enseguida (`ln -s /etc/nginx/sites-available/sigev.redaccion.ar /etc/nginx/sites-enabled/sigev.redaccion.ar && nginx -t`) y no se recarga.

**Mariano** mira después en Cloudflare si `sigev.redaccion.ar` tiene un registro DNS propio. Si lo tiene, lo borra. Si no lo tiene, es que resuelve por el comodín `*.redaccion.ar` (`docs/09` dice que existe): en ese caso no se toca nada, porque el comodín lo pueden estar usando los otros sitios de `redaccion.ar`. Sin registro propio, `sigev.redaccion.ar` sigue llegando al servidor, y ahí lo corta el `000-catchall`.

Vuelta atrás:

```bash
# En el servidor, como root.
ln -s /etc/nginx/sites-available/sigev.redaccion.ar /etc/nginx/sites-enabled/sigev.redaccion.ar && nginx -t && systemctl reload nginx
```

### Fase G. Dejarlo anotado

| OK | Corte del sitio | Toca algo compartido |
|---|---|---|
| No cambia el servidor. Los cambios del kit se le muestran a Mariano antes de subirlos. | No | El kit `C:\git\vps-contabo` (otro repo, que leen todas las sesiones) |

- En el kit: `VPS.md`, `bitacora.md` y un relevamiento nuevo en `relevamientos/` (sección 9.9). La bitácora ya tiene las entradas de cada fase, subidas en su momento (6.0): acá se revisa que estén todas, con su vuelta atrás, y que el 3003 figure libre otra vez en el registro de puertos. El relevamiento se saca con `ssh vps-ciudadela 'bash -s' < /c/git/vps-contabo/scripts/relevamiento.sh > relevamiento.txt`, se lee para confirmar que no quedó ningún secreto a la vista y se guarda. Después, commit y push del kit.
- En el repo: el mapa, los manuales y "Prioridad actual" de `CLAUDE.md` ya vienen en la rama; se ajusta lo que la realidad haya cambiado.
- Aviso a la coordinadora.

### Fase H. Retiro de lo viejo, a los 7 días

| OK | Corte del sitio | Toca algo compartido |
|---|---|---|
| Uno de Mariano sobre la lista exacta, a los 7 días del corte. Antes: siete backups nocturnos seguidos con `[backup] OK`, todos con el script nuevo (contados desde la fase E); la primera corrida mensual con la estructura nueva comprobada, si cayó dentro de esos 7 días; y Mariano confirmó que tiene las credenciales del `.env` en su gestor de contraseñas. | No | `/root/.ssh/config`, que tiene un bloque de Atenea |

Regla de esta fase: **nada se borra si no está en la lista** que muestra el primer paso, que es de solo lectura. Mariano decide con esa lista a la vista.

Lo que el diseño ya da por borrar (con el OK de Mariano): `/root/dev/ciudadela` (incluye el `.env`, sus cuatro copias viejas y `padron-import-report.txt`); `/root/.ssh/sigev_deploy` y `/root/.ssh/sigev_deploy.pub`; **solo** el bloque `Host github.com-sigev` de `/root/.ssh/config`, con copia previa; `/root/.sigev-cron-secret`; `/var/log/sigev-cron.log`; `/root/.pm2/logs/sigev-*`; `/root/crontab-root.antes-mudanza-sigev`; `/root/.pm2/dump.pm2.antes-mudanza-sigev`. **Mariano** borra en GitHub la deploy key vieja.

Con esta fase se borra la última copia de reserva del `.env` que queda en el servidor. Después, la única es `/srv/sigev/app/.env`, y el backup nocturno no la incluye. Por eso Mariano confirma antes que las credenciales (Mercado Pago, el correo, Turnstile, la base y `AUTH_SECRET`) están en su gestor de contraseñas.

Qué no se toca: `/root/.sigev_backup_pass`, `/root/.config/rclone`, `/var/log/sigev-backup.log` y `/root/.npm` (la caché de npm de root, compartida con los otros proyectos de root).

Hay además dos grupos que el diseño no decide, y que Mariano decide en esta fase, archivo por archivo:

- Lo viejo de `/root` que dejaron los procedimientos de antes (`docs/10` §4.1, §4.2 y §4.4, `docs/11` Parte H): `/root/backup-pre-deploy-*` (backups cifrados de la base, de despliegues anteriores), `/root/backup-pre-rearmado-*`, `/root/backup-archivos-*` y `/root/crontab.bak`. El relevamiento no dice si existen.
- Lo que dejó la mudanza en `/root`: las copias de Nginx (`/root/nginx-antes-sigev-*.tgz`, `/root/sigev-vecinalciudadela.ar.conf` y sus `.anterior-*`), `/root/sigev-pm2-root-antes-C.txt`, `/root/sigev-prueba-3003.log`, los dos scripts (`/root/sigev-corte.sh` y `/root/sigev-a6.sh`) y los logs (`/root/sigev-corte-*.log`, `/root/sigev-a6-*.log`, `/root/sigev-backup-a-mano-*.log` y `/root/sigev-deploy-*.log`). Ojo con los `.tgz`: guardan todo `/etc/nginx`, también el archivo con la cabecera de origen de drmartin, que es un secreto de otro sistema. Conviene borrarlos cuando ya no hagan falta para comparar.

Primer paso, solo lectura: las condiciones, la lista que el diseño ya da por borrar, y lo que existe de los dos grupos, que queda anotado (solo las rutas) en `/root/sigev-retiro-lista.txt`.

```bash
# En el servidor, como root. Solo lee (escribe solo la lista de rutas).
grep '\[backup\]' /var/log/sigev-backup.log | tail -n 7                       # siete [backup] OK seguidos, todos posteriores a la fase E (con el script nuevo)
for t in accrual reminder; do                                                 # las corridas mensuales que actuaron con la estructura nueva, si hubo alguna
  echo "== $t"
  sudo -u sigev -H grep -B1 -v -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}T|"skipped"' "/srv/sigev/logs/cron-$t.log" || echo "(ninguna todavía)"
done
echo "## Lo que el diseño ya da por borrar"
ls -ld /root/dev/ciudadela /root/.ssh/sigev_deploy /root/.ssh/sigev_deploy.pub /root/.sigev-cron-secret /var/log/sigev-cron.log /root/crontab-root.antes-mudanza-sigev /root/.pm2/dump.pm2.antes-mudanza-sigev
ls -l /root/.pm2/logs/ | grep ' sigev-'
du -sh /root/dev/ciudadela
grep -n '^Host ' /root/.ssh/config                                            # github-atenea810 y github.com-sigev
crontab -l | grep -c '/root/dev/ciudadela'                                    # 0
( shopt -s nullglob
  L=/root/sigev-retiro-lista.txt
  {
    for f in /root/backup-pre-deploy-* /root/backup-pre-rearmado-* /root/backup-archivos-* /root/crontab.bak; do printf '%s\n' "$f"; done
    for f in /root/nginx-antes-sigev-*.tgz /root/sigev-vecinalciudadela.ar.conf /root/sigev-vecinalciudadela.ar.conf.anterior-* /root/sigev-pm2-root-antes-C.txt /root/sigev-prueba-3003.log /root/sigev-corte.sh /root/sigev-a6.sh /root/sigev-corte-*.log /root/sigev-a6-*.log /root/sigev-backup-a-mano-*.log /root/sigev-deploy-*.log; do printf '%s\n' "$f"; done
  } > "$L"
  echo "## Los dos grupos: lo que existe (para que Mariano elija)"
  while IFS= read -r f; do ls -ld "$f"; done < "$L"
)
```

En cada log de las tareas, una corrida son dos líneas: la fecha y la respuesta con su código. El `grep` de arriba muestra solo las corridas que actuaron (las que no dicen `skipped`), cada una con su fecha. Si en estos 7 días cayó el último día del mes o el día 1, tiene que aparecer la corrida de ese día, con su resumen y `[200]`, y Mariano la mira además en `/admin/salud`, con `forced` en no. Si no cayó ninguno de los dos, el `grep` dice "(ninguna todavía)" y esta condición no aplica: alcanza con las corridas de cada día, que ya se miraron la mañana siguiente a la fase E.

El bloque de SIGeV de `/root/.ssh/config`: primero se arma la versión nueva y se muestra la diferencia.

```bash
# En el servidor, como root. Arma la versión nueva, no instala.
( set -e
  C=/root/.ssh/config
  A=/root/.ssh/config.antes-retiro-sigev
  if [ -e "$A" ]; then echo "FRENAR: ya existe $A"; exit 1; fi
  grep -q '^Host github.com-sigev$' "$C" || { echo "FRENAR: no está el bloque Host github.com-sigev"; exit 1; }
  cp -p "$C" "$A"
  awk '/^Host[ \t]/ { saltar = ($2 == "github.com-sigev") } !saltar' "$A" > "$C.nuevo"
  diff "$A" "$C.nuevo" || true
)
```

Con el OK de Mariano sobre esa diferencia (solo se va el bloque de SIGeV):

```bash
# En el servidor, como root.
( set -e
  test -s /root/.ssh/config.nuevo || { echo "FRENAR: falta /root/.ssh/config.nuevo"; exit 1; }
  grep -q '^Host github-atenea810' /root/.ssh/config.nuevo || { echo "FRENAR: el bloque de Atenea no está en la versión nueva"; exit 1; }
  install -o root -g root -m 600 /root/.ssh/config.nuevo /root/.ssh/config
  rm /root/.ssh/config.nuevo
  grep -n '^Host ' /root/.ssh/config
)
```

Después, lo que el diseño ya da por borrar. **No se puede deshacer**: borra para siempre la carpeta vieja con su `.env` y las copias. Antes comprueba que el PM2 de root ya no tiene a SIGeV (y frena si no puede comprobarlo), que el crontab de root no nombra la carpeta vieja y que el `.env` nuevo existe.

```bash
# En el servidor, como root. Borra para siempre.
( set -e
  systemctl is-active --quiet pm2-root || { echo "FRENAR: pm2-root no está activo: no se puede comprobar que SIGeV ya no está ahí"; exit 1; }
  if pm2 jlist | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name)})' | grep -qx sigev; then
    echo "FRENAR: el PM2 de root todavía tiene sigev"; exit 1
  fi
  if crontab -l | grep -q '/root/dev/ciudadela'; then echo "FRENAR: el crontab de root todavía nombra la carpeta vieja"; exit 1; fi
  sudo -u sigev test -s /srv/sigev/app/.env || { echo "FRENAR: falta /srv/sigev/app/.env: no se borra la carpeta vieja, que tiene la otra copia"; exit 1; }
  rm -rf /root/dev/ciudadela
  rm -f /root/.ssh/sigev_deploy /root/.ssh/sigev_deploy.pub /root/.sigev-cron-secret /var/log/sigev-cron.log /root/crontab-root.antes-mudanza-sigev /root/.pm2/dump.pm2.antes-mudanza-sigev
  rm -f /root/.pm2/logs/sigev-*
  for f in /root/dev/ciudadela /root/.sigev-cron-secret; do
    if [ -e "$f" ]; then echo "FRENAR: sigue existiendo $f"; else echo "ya no existe $f"; fi
  done
)
```

Por último, de los dos grupos, solo lo que Mariano eligió. Las rutas se copian tal cual de `/root/sigev-retiro-lista.txt` en la lista `ELEGIDOS`, que va al principio del mismo bloque que borra (una variable no pasa de un envío al siguiente, ver 6.0). El bloque frena si una ruta no está en la lista del primer paso. Si Mariano no eligió nada, este bloque no se corre.

```bash
# En el servidor, como root. Borra para siempre lo elegido.
( set -e
  # Una ruta por línea, copiada de /root/sigev-retiro-lista.txt.
  ELEGIDOS=(
  )
  [ "${#ELEGIDOS[@]}" -gt 0 ] || { echo "FRENAR: no hay nada elegido"; exit 1; }
  for f in "${ELEGIDOS[@]}"; do
    grep -qxF -- "$f" /root/sigev-retiro-lista.txt || { echo "FRENAR: $f no está en la lista del primer paso (no se borró nada)"; exit 1; }
  done
  for f in "${ELEGIDOS[@]}"; do rm -rf -- "$f"; done
  for f in "${ELEGIDOS[@]}"; do
    if [ -e "$f" ]; then echo "FRENAR: sigue existiendo $f"; else echo "ya no existe $f"; fi
  done
)
```

Quedan, a propósito: `/root/.ssh/config.antes-retiro-sigev` (la copia del archivo de SSH de antes de esta fase) y `/root/sigev-retiro-lista.txt`.

Riesgo: medio, porque no tiene vuelta atrás; por eso espera 7 días, las comprobaciones y la lista. Comprobación: los dos bloques que borran terminan con `ya no existe` en cada ruta; `grep -n '^Host ' /root/.ssh/config` muestra solo el de Atenea; la foto de después es idéntica a la de antes (las dos, de esta fase: ver 6.0).

## 7. Qué es compartido en cada fase y cómo se comprueba que lo ajeno no cambió

| Fase | Toca algo compartido | Cómo se comprueba que lo ajeno no cambió |
|---|---|---|
| A | No. Son altas: el usuario, `/srv/sigev`, `/etc/sigev` y la unidad `pm2-sigev`. `pm2 startup` como root escribe una unidad nueva. | Foto: solo aparecen `pm2-sigev` y "PM2 de sigev" |
| B | **El PM2 de root** (`pm2 stop sigev`) | Foto: `sir`, `cbinfra` y `hydro` iguales; todos los sitios con el mismo código; `*:3006` pasa a `127.0.0.1:3006` |
| C | **El PM2 de root** (`delete` y `save`), prohibido como rutina en `VPS.md`: paso único | Antes de tocar, la guarda de C2 exige la lista viva exacta. Después: los nombres de la lista guardada, y los números de proceso de los otros tres sin cambio |
| D | No | Foto idéntica |
| E | **El crontab de root** y **el backup de `cbinfra` y `sir_database`** | El backup a mano deja los `.gpg` de las tres bases; E3 frena si el crontab de root cambió desde la copia de E2; la huella del crontab de root cambia (esperado); la del de `drmartin`, no |
| F | **Nginx** (la recarga es para todos) | `nginx -t` antes; antes de cada recarga, la guarda de cambios ajenos sin recargar (F0); foto: todos los demás sitios con el mismo código y la misma versión de HTTP; desaparece `sigev.redaccion.ar` |
| H | `/root/.ssh/config` (tiene un bloque de Atenea) | `diff` del archivo: solo se va el bloque de SIGeV |

Diferencias esperadas en la foto, fase por fase. Cualquier otra diferencia: frenar y avisar a Mariano.

| Fase | Lo único que puede cambiar en la foto |
|---|---|
| A | Aparece la sección "PM2 de sigev" con `pm2-logrotate online`, y `pm2-sigev active` en "Servicios". |
| B | En "PM2 de root", `sigev` pasa de `online` a `stopped`. En "PM2 de sigev" aparece `sigev online`. En "Puertos en escucha", `*:3006` pasa a `127.0.0.1:3006`. Si el script del corte volvió solo al viejo: nada. |
| C | En "PM2 de root" desaparece la línea `sigev stopped`. |
| D | Nada. |
| E | Cambia la huella `crontab-root`. La línea `crontab-drmartin` queda igual. |
| F | Desaparecen las líneas de `sigev.redaccion.ar` en "Sitios" y su enlace en "Nginx: conf.d y sites-enabled". |
| H | Nada. |

En ninguna fase cambian los códigos de respuesta ni la versión de HTTP de los otros sitios, los contenedores, la huella de ufw ni la de SSH.

## 8. Vuelta atrás, resumida

Según hasta qué fase se llegó. Los comandos completos están en cada paso de la sección 6.

| Hasta dónde se llegó | Qué se corre | Cuánto tarda | Corte |
|---|---|---|---|
| Fase A, en cualquier paso | Los pasos de A al revés: `systemctl disable --now pm2-sigev`, `rm /etc/systemd/system/pm2-sigev.service` y `systemctl daemon-reload` (A5); `rm -r /etc/sigev` (A4); `userdel -r sigev` (A1); y `rm -f` de las copias de A8, de `/root/sigev-a6.sh` y de sus logs. Mariano borra la deploy key nueva en GitHub. El 3003 vuelve a figurar libre en `VPS.md`. | Minutos | No |
| Fase B, antes de la C | Si la app nueva no contesta en el corte, el script vuelve solo al viejo. A mano (si el problema aparece en B5 o en B6): el bloque de vuelta atrás de la fase B, que saca la app del PM2 de `sigev`, borra la lista guardada de ese PM2 y corre, como root, `pm2 start sigev`; comprobar 200. No hace falta apagar `pm2-sigev`. Los dueños nuevos de `/var/sigev` no molestan a root. Un segundo intento de corte es volver a correr el script del corte. | Segundos | Unos segundos a mano; de 1 a 2 minutos si el script vuelve solo |
| Fase C hecha | El bloque de vuelta atrás de la fase C: igual que el de B, pero el viejo se vuelve a crear con `cd /root/dev/ciudadela && pm2 start npm --name sigev -- start`. Para que el viejo sobreviva a un reinicio, otro `pm2 save` de root con OK. | Segundos | Unos segundos |
| Fase D falló | Corregir y volver a correr `deploy.sh`, o volver al viejo como en la fila de la fase C. | De segundos a minutos | El sitio puede estar roto hasta que termine un despliegue o se vuelva al viejo |
| Fase E hecha | `crontab /root/crontab-root.antes-mudanza-sigev` y `sudo -u sigev crontab -r`. Si la fase F ya se hizo, antes hay que deshacer F2: las líneas viejas llaman por `https://vecinalciudadela.ar` y Nginx les contestaría 404. Con el script viejo de vuelta, antes de las 04:00 se le saca a `sigev` la lectura de la carpeta de backups (`chgrp root /var/sigev/backups`); mientras no la tenga, `deploy.sh` frena sin cambiar nada y para desplegar hay que devolvérsela (fase E). | Segundos | No |
| Fase F hecha | `install` del `vecinalciudadela.ar` anterior y `ln -s` del enlace de `sigev.redaccion.ar`, cada uno con `nginx -t` y `systemctl reload nginx`. | Un minuto | No |
| Fase H hecha | No tiene vuelta atrás: la carpeta vieja y su clave ya no existen. Volver a la estructura vieja exigiría rehacerla desde cero. | | |

## 9. Documentación que se reescribe

Criterio: los comandos operativos viven en un solo lugar, `docs/infra/runbook.md`. Los demás documentos conservan la historia (del dominio, de cada módulo, de cada decisión) y remiten al runbook, sin bloques viejos que alguien pueda copiar y pegar. Una prueba (sección 10) controla que `docs/10` y `docs/11` ya no traigan la línea vieja de despliegue ni `/root/dev/ciudadela` en un bloque de comandos. Las líneas son las del inventario del repo sobre el commit `2fddbac`.

### 9.1 `docs/10-runbook-dominio-produccion.md`

| Sección | Líneas | Qué cambia |
|---|---|---|
| Encabezado | 3-6 | Dice que los comandos los corre Mariano como root y que la app vive en `/root/dev/ciudadela` bajo el PM2 de root. Pasa a decir usuario `sigev`, `/srv/sigev/app`, PM2 propio, y remite al runbook. |
| §2 Nginx | 122-126 y el bloque 128-203 | Está viejo: dice que el server de producción va "sin la cabecera `X-Robots-Tag`", y el archivo real del servidor (medido el 27/11/2026) la manda, en su línea 30, hasta el lanzamiento. Se corrige el texto (la cabecera está y se quita el día del lanzamiento) y el bloque pasa a remitir a `deploy/nginx/vecinalciudadela.ar.conf`, que es la copia del archivo real con la `location /api/cron/`. La activación de 211-214 queda como historia. |
| §3 Variables | 220 (y 226-227) | "Editar `/root/dev/ciudadela/.env`" pasa a remitir a "cambiar el `.env`" del runbook. Las rutas `/var/sigev/...` siguen. |
| §4.0 | 265-284 (267, 272, 282) | El `grep` del `.env` pasa al runbook, con la ruta nueva y como `sigev`; las menciones a `deploy.sh` pasan a `deploy/scripts/deploy.sh`. |
| §4.1 | 286-382, entera | El backup previo (292-303), la línea de despliegue (307-311 y la tabla de 321) y "Restaurar" (330-373) se reemplazan por una remisión al runbook: desplegar, backup previo con el script, volver atrás y restaurar la base. Se conserva la advertencia de 375-382 sobre las actividades. |
| §4.2 Rearmado | 384-564 (409-419, 470, 512, 519, 533) | Los comandos con `/root/...` o con el PM2 de root pasan al runbook o se corrigen (`sigev` y `/srv/sigev/app`); `mysqldump` y `mysql` quedan marcados como de root. |
| §4.3 Reglas | 566-578 | Se suman las de PM2: nunca como root, todo con `sudo -u sigev -H`, y la de un solo proceso sigue. |
| §4.4 Fase 4B | 580-671: punto 3 (602-627) y punto 5 (645-649) | La línea del crontab y la conciliación a mano remiten al runbook. |
| §4.5 Fase 4C | 673-799: puntos 2 a 4 y 6 a 8 (680-781) | Lo mismo. Se corrige de paso la línea 706 ("`WORK=/var/sigev/backups`, línea 12": hoy es `scripts/backup.sh:11`, y desde la mudanza el script es `deploy/backup/sigev-backup.sh`). |
| §4.7 Documentos | 820-888: puntos 2 y 3 (827, 842, 848) | La línea de despliegue y el `npx tsx scripts/import-estatuto.ts` desde la carpeta vieja. |
| §4.8 WAF | 895 | `pm2 logs sigev` pasa a la forma con `sudo -u sigev -H bash -lc`. |
| §4.9 Módulo 7 | 963-1078: punto 2 (1012) y 1078 | La línea de despliegue y el `pm2 logs`. |
| §4.10 Fase 4D | 1084 y 1106 | "`deploy.sh` la aplica" pasa a nombrar `deploy/scripts/deploy.sh`; el `pm2 logs`, a la forma con `sudo -u sigev -H bash -lc`. |
| §4.11 Pagos ajenos | 1111, 1119 | "`git pull`, `npm run build`, `pm2 restart` según §4.1" y "el `curl` de `docs/11` Parte H" pasan a remitir al runbook. |

### 9.2 `docs/11-preparacion-mp-sandbox-turnstile.md`

| Sección | Líneas | Qué cambia |
|---|---|---|
| Parte H entera | 268-505 (menciones en 276-277, 281, 290, 305, 321, 324-328, 354-355, 371, 386-403, 417-418, 421, 437, 463) | El crontab, cómo se crea el secreto y las escotillas pasan a remitir al runbook. Lo que explica qué significa cada respuesta (200, 207, 401, 503, `skipped`), por qué el minuto 17 y por qué `--max-time 900` se conserva; el 524 de Cloudflare queda como historia, porque las tareas ya no pasan por ahí. |
| Parte F, tabla | 215 | `CRON_SECRET`: el `.env` de `/srv/sigev/app` y `/srv/sigev/.cron-header` tienen que decir lo mismo. |
| Parte I §7 | 591 | `cd /root/dev/ciudadela`. |
| Parte I §8 | 673, 676, 706-707 | El log de Nginx y `mysql` siguen como root (se aclara); `pm2 flush sigev` y `pm2 logs sigev` pasan a la forma con `sudo -u sigev -H bash -lc`. |
| Parte J.8 | 1042 | El `grep` del log de Nginx sigue como root (se aclara). |

### 9.3 Manuales (`docs/manuales/`)

| Documento | Secciones y líneas |
|---|---|
| `tecnica/T3-instalacion-despliegue-operacion.md` | §2 (238-243: la tabla de variables y `APP_DIR`, que desaparece), §4.1 (297-309), §4.2 (311-330), §4.5 (363-375: las líneas 367 y 373 nombran `deploy.sh`), §5.1 a §5.5 (381-493), §6.1 a §6.3 (499-593), §7.1 y §7.2 (599-630), §8.2 y §8.3 (653-684: las líneas 655, 670 y 672, el crontab y el log de PM2), §9.1 (693-705), §9.3 (línea 726, `pm2 logs`), §10.2 y §10.3 (790-819), §10.7 (859-873, línea 871) y "Documentos relacionados" (línea 899). Subir `version` (hoy 1.0) y `date` (hoy 11/09/2026). |
| `resumen/R2-resumen-tecnico.md` | §8 (389, y "Las seis líneas del crontab", 402-420) |
| `tecnica/T1-vision-y-panorama.md` | 448 (`deploy.sh` en la raíz) |
| `tecnica/T2-arquitectura-y-codigo.md` | 127, 860, 906 |
| `tecnica/T4-modelo-de-datos.md` | 604, 618, 670 |
| `tecnica/T7-seguridad-privacidad-calidad.md` | 674 |
| `tecnica/T5-tesoreria-y-mercadopago.md` | 914 (remite a `docs/11` para el crontab: pasa a remitir al runbook) |
| `tecnica/T3-instalacion-despliegue-operacion.md`, además | §10.6 (848-857): `scripts/fix-withdrawal-reasons.ts` "en el servidor" pasa a correrse como `sigev` desde `/srv/sigev/app`, con remisión a "Correr un script del repo" del runbook |
| `HALLAZGOS-2026-09-11.md` | 102 (hallazgo 5.10: "el puerto 3006 vive en `package.json:8`"): desde la mudanza vive también en `deploy/ecosystem.config.cjs`, y una prueba exige que coincidan |

Los Word se regeneran (`npm run docs:build`) en el mismo commit, como pide `CLAUDE.md`.

### 9.4 Mapa del código (`docs/mapa/`)

| Archivo | Qué cambia |
|---|---|
| `9-datos-infra-pruebas.md` | §4 (103: el puerto vive en `package.json` y en el ecosystem), §7 (122: el script de backup y sus rutas), §9 (137-141: la receta de despliegue, que además dice que Claude no tiene SSH) |
| `6-mercadopago-crons-correo.md` | 24 (`scripts/backup.sh`), 323 (dice que los horarios están en el crontab del VPS y que el código no los fija: desde la mudanza los fija `deploy/cron/sigev.crontab`, y una prueba los controla) y 573-574 (`scripts/backup.sh` y `WORK=`) |
| `9-datos-infra-pruebas.md`, además | 98 (el seed corre en cada despliegue, `deploy.sh`: pasa a `deploy/scripts/deploy.sh`) |
| `10-estado-pendientes.md` | 15 ("crontab de 6 líneas instalado": cinco del usuario `sigev` y una de root) y 54 (`deploy.sh` y `backup.sh` con sus rutas nuevas) |
| `README.md` | La línea "Un solo proceso de PM2" (25) y la tabla "Al día hasta" (9) |

### 9.5 Documentos históricos y de especificación

`docs/03` (líneas 30 y 80: `pm2 start npm --name sigev -- start` y `proxy_pass http://localhost:3006`), `docs/08` y `docs/09`: son históricos. Alcanza con una nota al principio de cada sección afectada que remita al runbook, sin reescribirlos.

Las menciones sueltas en los documentos de especificación:

| Documento | Línea | Qué cambia |
|---|---|---|
| `docs/07-plan-de-etapas.md` | 1423-1425 | El paso del lanzamiento "crontab con sus seis líneas" pasa a decir las cinco tareas del crontab de `sigev` y el backup del de root, con remisión al runbook. |
| `docs/07-plan-de-etapas.md` | 1433-1435 | "Confirmada con `crontab -l` el 11/09/2026" queda como historia; desde la mudanza la línea del devengo está en el crontab de `sigev`. |
| `docs/05-flujos-funcionales.md` | 632 | "El bloque copiable" del crontab pasa a remitir al runbook. |
| `docs/05-flujos-funcionales.md` | 657 | Dice que el crontab usa `curl` sin `--fail`: sigue siendo cierto (el crontab nuevo tampoco lo usa, a propósito). Se revisa, no se cambia. |
| `docs/06-integracion-mercadopago.md` | 406 | El crontab de `docs/11` Parte H pasa a remitir al runbook. |
| `docs/04-modelo-de-datos.md` | 201 | `RECEIPTS_DIR` en `/var/sigev/recibos`: la ruta sigue valiendo. Se revisa, no se cambia. |

### 9.6 `README.md`

Línea 43: todavía dice que se desarrolla y prueba en el staging `sigev.redaccion.ar`.

### 9.7 `CLAUDE.md`

| Parte | Líneas | Qué cambia |
|---|---|---|
| Antes de programar, "Operativos" | 28 | La lista de documentos operativos pasa a nombrar primero `docs/infra/runbook.md`, que es de donde se copian los comandos; `docs/11` deja de ser de dónde sale el crontab. |
| Stack | 37 | "PM2 en producción, puerto 3006": PM2 propio del usuario `sigev`, solo en `127.0.0.1:3006`. |
| Convenciones | 60 | "ya cubierto por `scripts/backup.sh`" pasa a nombrar `deploy/backup/sigev-backup.sh`. |
| Flujo de trabajo con el operador | 616-626 | El acceso, el despliegue git-based con `deploy/scripts/deploy.sh` como `sigev`, y la remisión al runbook. |
| Tabla de variables | 678-684 | Los comentarios que nombran `backup.sh`. |
| Prioridad actual | 726 en adelante (777-779 nombran el crontab) | La mudanza hecha, y el crontab partido en cinco líneas de `sigev` y una de root. |

### 9.8 `docs/proceso-de-trabajo.md`

Cuatro cambios:

El paso 7 (líneas 41-50). El freno 2 queda marcado como levantado desde la fase D de la mudanza, con remisión a la sección nueva. Se despliega según `docs/infra/runbook.md` y no según `docs/10` §4.1, con `nohup` y un log en `/root`. El backup previo es siempre `/etc/sigev/backup-predeploy.sh`. Si el commit cambia `deploy/scripts/deploy.sh`, primero se trae el código como `sigev` (`git pull`) y después se despliega. Lo que cambie en `deploy/` fuera del código de la app (el crontab, el backup, Nginx) no se aplica con el despliegue: son pasos aparte, cada uno con su diferencia a la vista, y los de root esperan a Mariano.

La sección "El servidor es compartido, y SIGeV más que drmartin" (líneas 54-63) se reescribe entera. Ya no describe un SIGeV adentro del PM2 de root, sino lo que sigue siendo compartido después de la mudanza: la MariaDB (con las bases de CB Infra y sir), Nginx, el backup nocturno que vuelca también esas dos bases, la línea del crontab de root, `/root/.config/rclone` y `/root/.sigev_backup_pass`. Y las reglas: todo lo de PM2 con `sudo -u sigev -H bash -lc`; nunca PM2 como root (la lista de `VPS.md`); root nunca ejecuta archivos de `/srv/sigev` (regla 4); nunca se compila como root.

El "Camino corto para arreglos chicos" (línea 67) termina con "y el mismo freno 2 antes de desplegar". Pasa a decir "y las mismas reglas de despliegue del paso 7", para que no contradiga a la sección nueva.

Una sección nueva, "Despliegue sin esperar a Mariano", adaptada de la de drmartin. Texto propuesto:

> ## Despliegue sin esperar a Mariano (desde la fase D de la mudanza)
>
> El 27/11/2026 Mariano decidió, para después de la mudanza al usuario `sigev`: "Todo en verde sale solo, como drmartin". Rige desde que la fase D de la mudanza (el primer despliegue completo con `deploy/scripts/deploy.sh`) terminó en `Listo:` y quedó anotada en la bitácora. Mientras esta sección esté en el documento, el freno 2 se reemplaza por estas reglas. El freno 1 (aprobar la spec y la maqueta) sigue igual.
>
> - **Solo en verde.** Se despliega si la revisión de toda la rama no dejó hallazgos abiertos y la verificación completa pasó, con la salida a la vista. Si algo no está en verde, no se despliega: se corrige o se frena.
> - **El despliegue normal sale solo**, con todos los cuidados de siempre: foto del estado antes y después; backup previo **siempre**, con `/etc/sigev/backup-predeploy.sh`, haya o no migración, y comprobar que escribió la ruta de su archivo; `sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh` corrido con `nohup` y su salida en `/root/sigev-deploy-<fecha-hora>.log` (un corte de luz o de la sesión SSH no lo corta a la mitad), seguido con `tail` hasta `Listo:`; comprobación en producción en solo lectura; anotación en la bitácora. Los comandos se copian de `docs/infra/runbook.md`, nunca se escriben de memoria.
> - **Nunca se prueba un cobro en producción**, ni para comprobar un despliegue: ahí la plata es de un vecino. El circuito de pagos se prueba en el sandbox local (`docs/11` Parte J).
> - **Nginx propio también sale solo, con el máximo cuidado por los otros sitios del servidor.** Antes de aplicarlo, un subagente con Fable en esfuerzo Alto revisa el diff y la secuencia exacta de comandos contra `C:\git\vps-contabo\VPS.md` y el runbook. Se toca únicamente el archivo de `vecinalciudadela.ar`, nunca el de otro sistema. Copia del archivo antes de cambiarlo; `nginx -t` antes de recargar y, si falla, se restaura la copia y no se recarga; se recarga, no se reinicia; y después se comprueba que los demás sitios del servidor responden igual que en la foto de antes. Todo anotado en la bitácora.
> - **Lo demás que es compartido sigue esperando a Mariano**: el crontab de root, las copias de `/etc/sigev` (el backup nocturno vuelca también las bases de CB Infra y de sir), certbot y los certificados, las unidades de systemd, y cualquier cosa de MariaDB que no sea la base `sigev`. La sesión despliega todo lo que pueda sin ese paso, lo deja preparado con su diff y le avisa.
> - **Si un despliegue sale mal**: volver al commit anterior con el mismo script (runbook, "volver atrás"), comprobar que el sitio responde, avisar a Mariano al teléfono y a la coordinadora, y frenar. Restaurar la base solo con el OK de Mariano. La coordinadora no le da el turno a nadie hasta que Mariano vuelva.
> - **Ante una duda**, se toma la opción más conservadora que sea coherente con lo que Mariano ya contestó, y se deja anotada en el registro de avance y en el mensaje final.
> - **Aviso al teléfono** al terminar cada despliegue y ante cualquier freno.
>
> El turno de código lo da siempre la coordinadora: al terminar el despliegue, la sesión le avisa con el commit de `main`; la coordinadora lo comprueba, le da el turno a la siguiente, archiva la sesión y borra su rama.

### 9.9 El kit del servidor (`C:\git\vps-contabo`, otro repo)

No se edita en la rama. La bitácora y el registro de puertos se van anotando durante la mudanza, con commit y push del kit en cada anotación (6.0). El resto de `VPS.md` y el relevamiento nuevo se hacen al final, en la fase G.

`VPS.md`:

- Inventario, fila de SIGeV: dominios `vecinalciudadela.ar` (y `www`), sin `sigev.redaccion.ar`; usuario `sigev` con PM2 propio `pm2-sigev`; puerto 3006 en `127.0.0.1`; datos en la MariaDB `sigev` y en `/var/sigev`; crontab de `sigev` con las cinco tareas por `127.0.0.1` y `/srv/sigev/.cron-header`, y el backup en el de root; en el servidor, `/srv/sigev` y `/etc/sigev`; runbook en `docs/infra/runbook.md`.
- Tabla "El servidor": usuarios con consola `root`, `drmartin` y `sigev`.
- Registro de puertos: el 3006 escucha en `127.0.0.1` y ya no depende de ufw. El 3003 se anota como en uso por SIGeV antes de A7 y vuelve a figurar libre al terminar, con la nota de que se usó unos minutos el día del corte.
- El párrafo "El backup de SIGeV no es solo de SIGeV": ahora es `/etc/sigev/backup.sh` (copia de root de `deploy/backup/sigev-backup.sh`), en la única línea del crontab de root; las otras cinco tareas pasaron al crontab de `sigev`.
- "Lo que nunca se hace", PM2 como root: el PM2 de root es de CB Infra, Hydro y sir (ya no de SIGeV).
- El párrafo de `pm2-logrotate`: también en el PM2 de `sigev`.
- Hallazgo 3 actualizado: las apps del PM2 de root que escuchan en todas las interfaces son las de 3002, 3004 y 3005. Hallazgo 7 cerrado, con la fecha.
- Aclarar que `/root/.config/rclone/` lo usa el backup de `/etc/sigev/backup.sh` (que respalda también CB Infra y sir): sigue sin tocarse.
- "HTTP/2 es del puerto": la lista de sitios que piden `http2` ya no tiene `sigev.redaccion.ar`.

`bitacora.md`: para las fases B, C, E y F, una entrada antes de empezar (qué se va a tocar) y otra al terminar; para las demás, una al terminar. Cada una dice qué cambió, con el OK de quién y su vuelta atrás, y se sube al kit en el momento. Anotar además que el comentario del temporizador del backup de drmartin, que dice que esquiva "03:17 y 04:00 en el crontab de root", quedó viejo a medias: las 03:17 ahora están en el crontab de `sigev`.

Un relevamiento nuevo en `relevamientos/`, con la fecha del día en que se termina.

## 10. Pruebas

### 10.1 `tests/deploy-files.test.ts`

Se suman, como en drmartin, porque un error en estos archivos se descubre recién en el servidor compartido. Es una prueba de vitest común (entra sola por `tests/**/*.test.ts`, entorno node) que lee los archivos como texto, normalizando los fines de línea de Windows como `tests/asociate-wizard-client.test.ts:25`, corre `bash -n` (revisa la sintaxis sin ejecutar) con el `buscarBash` de drmartin, y corre de verdad, en una carpeta temporal, los dos scripts de backup, el lector del `.env` de `deploy.sh` y el script del corte (este, con programas de mentira). Si no encuentra bash, o gpg para los de backup, esas pruebas se saltean con un nombre que lo dice. Las aserciones de permisos (`644` y `600`) se saltean además en Windows, donde `chmod` no hace nada, también con un nombre que lo dice.

Lo que aserta:

- **Ecosystem:** una sola app, `sigev`; `cwd` es `/srv/sigev/app`; `args` con `-p 3006 -H 127.0.0.1` (nunca `0.0.0.0` ni `localhost`); `fork` e `instances: 1`; `NODE_ENV=production`; ningún secreto en `env`. `package.json#scripts.start` usa el mismo puerto y el mismo host.
- **Crontab:** exactamente las cinco tareas y sus horas; cada `/api/cron/<tarea>` existe como `src/app/api/cron/<tarea>/route.ts` y no falta ninguna ruta; `http://127.0.0.1:3006`; `-H @/srv/sigev/.cron-header`; ni `Bearer`, ni `$(cat`, ni `https://` en ninguna línea; `-X POST`; `--max-time`; el log bajo `/srv/sigev/logs/`; nada en `/root`; ningún `%` sin escapar en una línea de tarea (todo `%` va como `\%`), y ningún `\%` entre comillas, ni simples ni dobles (la forma es `' ['\%'{http_code}]\n'`).
- **`deploy.sh`:** se niega si `id -un` no es `sigev`; usa `flock`; el orden es `git pull` (`--ff-only`), `npm ci`, `migrate deploy`, el seed con `NODE_ENV=production` en esa sola línea, `rm -rf .next/cache/fetch-cache`, `build`, `startOrReload`, `save` y la verificación; no tiene `--omit=dev` ni `db push`; la verificación pide el 401 de la tarea sin secreto, la sonda `?force=no` con `-H @"$HOME/.cron-header"` esperando 400 (solo si el archivo existe) y `127.0.0.1` en el puerto; ninguna ruta de `/root`; termina con `main "$@"` y `exit`. Con bash, el lector del `.env` corrido de verdad sobre un archivo de prueba: un valor con un comentario en la misma línea, uno entre comillas dobles, uno con fin de línea de Windows y una variable repetida (vale la última) devuelven la ruta limpia.
- **Backup nocturno, como texto:** siguen las tres bases (`sigev`, `cbinfra`, `sir_database`: la prueba existe para que nadie saque una sin querer); `umask 077`; los volcados en claro nunca se escriben directo en `$WORK`; borra los restos `.trabajo-*` al empezar; el `rclone copy` de las bases va antes de la comprobación de `uploads` y `recibos`; `--include "*.gpg"` en el `rclone delete`; `LAST_OK` con `chmod 644`, y es lo último que escribe; no crea `uploads`, `recibos` ni la carpeta de trabajo; las tres rutas se leen con `${VAR:-valor}` y el remoto con `${VAR-valor}`; los valores por defecto son los de hoy (`/var/sigev/backups`, `/root/.sigev_backup_pass`, `/var/sigev` y `gdrive:sigev-backups`).
- **Backup previo, como texto:** solo la base `sigev`; verifica `Dump completed`; la carpeta de destino por defecto es `/var/backups/sigev-predeploy`, fuera de `/var/sigev/backups`; exige root salvo cuando la carpeta de destino viene por variable.
- **Los dos scripts de backup, corridos de verdad** (con bash y gpg). Cada prueba arma una carpeta temporal con un `mysqldump` y un `rclone` de mentira adelante en el `PATH` (el `mysqldump` anota qué base le pidieron y escribe un volcado chico; el `rclone` anota que lo llamaron), un archivo de clave de prueba, `GNUPGHOME` propio y gpg real, y les pasa las carpetas por las variables de entorno. El nocturno corre con `SIGEV_BACKUP_REMOTE` vacía: no tiene que subir ni borrar nada, y la prueba falla si el `rclone` de mentira llega a ser invocado. Comprueba:
  - que el nocturno pide exactamente las tres bases, y el previo solo `sigev`;
  - que en la carpeta de trabajo quedan solo `.gpg` y `LAST_OK`, sin nada en claro y sin la carpeta `.trabajo-*`, y que un resto `.trabajo-*` puesto de antemano también desaparece;
  - que cada `.gpg` se descifra con la clave de prueba;
  - que un `.gpg` del mismo día que ya estaba en la carpeta de trabajo queda reemplazado por el nuevo;
  - que `LAST_OK` existe y tiene una fecha;
  - que, si falta `uploads` o `recibos`, quedan los tres `.gpg` de las bases, no hay `.gpg` de archivos ni `LAST_OK`, y el script termina con error y con un mensaje que nombra la carpeta, sin crearla;
  - que, si falta la carpeta de trabajo, falla al empezar con un mensaje claro y no la crea;
  - que el previo deja su archivo y escribe su ruta con un volcado que termina en `-- Dump completed`, y rechaza (falla con mensaje) uno que no termina así;
  - los permisos (`LAST_OK` en `644`, cada `.gpg` en `600`), salvo en Windows, donde se saltean. Como no hay CI, los permisos se comprueban de verdad una sola vez, en el servidor: en el bloque de comprobaciones de E1, que por eso frena solo.
- **Nginx:** `proxy_pass http://127.0.0.1:3006`; la `location /api/cron/` devuelve 404 y no tiene `proxy_pass`; `/api/webhooks/mp` (el aviso de Mercado Pago) la atiende `location /`; `listen 443 ssl http2` (la sintaxis de Nginx 1.18); sin `default_server`; siguen `X-Real-IP $remote_addr` y `CF-Connecting-IP ""` (el limitador y la auditoría leen `x-real-ip`).
- **`bash -n`** de todos los `deploy/**/*.sh`, y modo ejecutable en el índice de git.
- **Runbook:**
  - ningún bloque trae lo prohibido: `pm2 kill`, `pm2 delete all`, `pm2 stop all`, `pm2 update`, `pm2 unstartup` sin `-u sigev`, `systemctl restart nginx`, `certbot --nginx`, `db push`, `docker ... prune`;
  - todo `pm2` que cambia algo (`start`, `stop`, `restart`, `reload`, `startOrReload`, `delete`, `save`, `install`, `set`, `flush`) va con `sudo -u sigev -H`, salvo dentro de la sección de la mudanza, donde las excepciones están contadas y nombradas: `pm2 startup` de A5, `pm2 stop sigev` de B2 (dentro del script del corte), `pm2 delete sigev` y `pm2 save` de C2, y los `pm2 start` de las vueltas atrás de B y de C (la de B, también dentro del script del corte). Cualquier otro `pm2` de root que cambie algo hace fallar la prueba;
  - `pm2 jlist` como root aparece solo seguido del filtro de `node` que saca nombres y estados, nunca crudo;
  - lo que corre desprendido de la sesión va con `nohup` y con su salida a un log de `/root`: el despliegue (`sigev-deploy-`), A6 (`sigev-a6-`), el corte (`sigev-corte-`) y el backup a mano de E1 (`sigev-backup-a-mano-`);
  - el script del corte (lo que va entre `<<'CORTE'` y `CORTE`) y el de A6 pasan `bash -n`. El del corte, además, corrido de verdad con `pm2`, `sudo`, `systemctl`, `ss`, `curl`, `chown`, `chgrp`, `find`, `id`, `date` y `sleep` de mentira: con todo bien termina en `Listo:`; si `GET /` nunca da 200, corre la vuelta atrás (el `pm2 delete sigev` del PM2 de `sigev`, el `rm` de su lista guardada y `pm2 start sigev`) y termina con `FRENAR`; el día 1, o a menos de 30 minutos de una tarea, frena sin llamar a `pm2`, `chown` ni `chgrp`;
  - los bloques de vuelta atrás de B y de C no llevan `set -e`, su `pm2 delete sigev` va seguido de `||`, y borran la lista guardada del PM2 de `sigev`;
  - ningún bloque `( set -e ... )` va seguido de `&&` o de `||`;
  - los comandos del runbook nombran los mismos archivos, puerto y usuario que `deploy/`;
  - `docs/10` y `docs/11` ya no traen la línea vieja de despliegue ni `/root/dev/ciudadela` en un bloque de comandos.

### 10.2 Verificación local para el informe

No queda en la suite, pero va al informe de verificación, con la salida real:

- **El ingreso con `-H 127.0.0.1` detrás de un proxy.** Build de producción en la PC, arrancado con los argumentos exactos del ecosystem (`start -p 3006 -H 127.0.0.1`), detrás de un proxy mínimo que mande las mismas cabeceras que Nginx (`Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto: https`, `X-Forwarded-Host`). Ingreso con el usuario de prueba: el `redirect()` de la server action tiene que funcionar, sin `failed to get redirect response` en la salida.
- **El final del volcado de verdad.** Las pruebas de 10.1 usan un `mysqldump` de mentira. Para ver que el final de un volcado real (`-- Dump completed on …`) se reconoce, se corre el script previo con las variables de entorno de prueba y un `mysqldump` adelante en el `PATH` que llame al del contenedor de desarrollo (`docker exec sigev-db mysqldump …`, con las credenciales del `.env` local).

### 10.3 Verificación completa de la rama

La de siempre (`docs/proceso-de-trabajo.md`, paso 6): `npm run lint`, `npx tsc --noEmit`, `npm test` con el conteo comparado contra `main`, `npm run test:integration` y `npm run build`; el `git diff --stat` de la rama contra la lista de archivos del plan. Ese diff tiene que estar vacío en `src/lib/treasury`, `src/lib/mp` y `prisma`. En el resto de `src/`, solo puede tocar `src/lib/admin/health-backup.ts` y `src/app/api/cron/accrual/route.ts`, y en esos dos solo líneas de comentario (se revisa con `git diff` de los dos archivos).

## 11. Riesgos y lo que queda fuera

### 11.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| 1. La app pasa a escuchar solo en `127.0.0.1`, y el ingreso (una server action con `redirect()`) depende de que Next se pida a sí mismo la página en esa dirección. | Se prueba en local detrás de un proxy con las cabeceras de Nginx (10.2) y en el puerto provisorio antes del corte (A7). Después del corte, Mariano entra al panel y se cuenta `failed to get redirect response` en el log (B5). |
| 2. `.next` se escribe también mientras la app corre (imágenes de `next/image`, `unstable_cache`, revalidaciones). | La compilación y la app corren con el mismo usuario. Nunca se compila como root en `/srv/sigev/app` (regla del runbook). |
| 3. El `npm ci` de `sigev` necesita red y su propia carpeta (`~/.npm`, `~/.cache/prisma`). | Por eso `/srv/sigev` es una carpeta de usuario real. El primer `npm ci` se hace en A6, con tiempo, y no durante el corte. |
| 4. El clon trae `datos/padron_socios.xlsx` y `datos/deuda.xlsx`, con DNIs completos. | `/srv/sigev` en `700` y la app en `700`: nadie más que `sigev` (y root) puede entrar. |
| 5. Las tareas dejan de pasar por Cloudflare. | Una tarea larga ya no recibe el corte de los 100 segundos (es una mejora). Las corridas a mano dejan de poder hacerse desde la PC: el runbook trae cómo dispararlas desde el servidor, como `sigev`. |
| 6. Entre la fase B y la C, un reinicio del servidor levantaría los dos SIGeV, que pelearían por el 3006. | C se hace el mismo día que B. Nadie de esta tarea reinicia el servidor. |
| 7. El servidor tiene un reinicio pendiente que nadie de esta tarea va a hacer. | Cuando Mariano lo haga, `pm2-sigev` y `pm2-root` levantan cada uno lo suyo. Para `sigev` está probado en B6. |
| 8. El despliegue sigue compilando sobre la carpeta que sirve el sitio, igual que hoy y que drmartin: de 1 a 3 minutos con errores posibles. | No se cambia en esta tarea. Se despliega en horario tranquilo y se avisa. |
| 9. Las tareas que actúan una vez por mes corren por primera vez con la estructura nueva. Si el corte cae antes del lunes 30/11/2026 a las 10:00, la primera es el recordatorio de cuota de ese día: corre todos los días a las 10:00 (`docs/11` Parte H) y actúa solo el último día civil del mes (`reminderCron.willAct()`, `src/lib/treasury/reminder.ts:93-94`). Después viene el devengo del 01/12/2026 a las 00:30. | Se mira el log de cada una esa mañana (`/srv/sigev/logs/cron-reminder.log` y `cron-accrual.log`, o `/var/log/sigev-cron.log` si la fase E todavía no se hizo) y `/admin/salud`. Si alguna faltara, existen las escotillas `?force=1` de las dos. El devengo es además una de las condiciones de la fase H. |
| 10. La sesión con el servidor se corta en medio del corte (la luz, la red, o el tope de tiempo de la herramienta que manda los bloques). | El corte corre como un script de root desprendido de la sesión (`nohup`), con su salida en un log: sigue hasta el final. Lo mismo A6, el despliegue de la fase D y el backup a mano de E1. |
| 11. La app nueva no levanta en el corte. | Se prueba antes en el 3003 (A7). Si igual pasa, el script espera 60 segundos y vuelve solo al SIGeV viejo: el sitio está caído de 1 a 2 minutos, en vez de 10 a 30 segundos. Si el viejo tampoco arrancara, el log termina con `FRENAR YA` y se avisa enseguida. |
| 12. La carpeta nueva guarda datos del sitio público (configuración, noticias, actividades) en una caché sin vencimiento, que no se entera de lo que se cambia en la app vieja. | Nadie publica ni cambia configuración desde A6 hasta el final de D. El corte borra esa caché antes de arrancar la app nueva, y `deploy.sh` la borra antes de cada compilación. |
| 13. Entre B y E, el backup viejo de las 04:00 deja unos segundos los volcados sin cifrar de `cbinfra` y `sir_database` legibles por `sigev`. | E se hace el mismo día que B y antes de las 04:00. Si no se llega, antes de las 04:00 se corre `chgrp root /var/sigev/backups` (Salud dice "sin permiso" hasta E). |
| 14. No está comprobado si el cron de este servidor le saca la barra al `\%`. | La línea está escrita para que ande en los dos casos (el `\%` fuera de las comillas). Se confirma la mañana siguiente a E: los cinco logs tienen que traer el código entre corchetes. |
| 15. Tres cosas de PM2 6.0.14 se saben por el relevamiento y por el precedente de drmartin, no por haber leído su código: que `pm2 delete` de un nombre que no está termina con error, que la lista guardada se lee solo al arrancar y que los módulos no van en ella. | Las vueltas atrás no dependen de eso: no llevan `set -e`, toleran que la app no esté y terminan mostrando el código de `GET /`. B6 prueba el arranque desde la lista guardada. |

### 11.2 Lo que queda fuera

- Separar el backup de CB Infra y sir del de SIGeV.
- Mover los datos de `/var/sigev` a `/srv/sigev`.
- Rotar secretos (el de las tareas, la clave del backup, las credenciales de terceros).
- Compilar fuera de la carpeta que sirve el sitio, para que el despliegue no dé errores mientras compila.
- El reinicio pendiente del servidor.
- Quitar el `X-Robots-Tag` de `vecinalciudadela.ar` (es del día del lanzamiento).
- Los hallazgos del mapa del código (`docs/mapa/10-estado-pendientes.md`).

## 12. Criterios de aceptación

1. El usuario `sigev` existe, sin contraseña (`passwd -S` dice `L`), sin el grupo `docker`, con su carpeta `/srv/sigev` en `700`.
2. `/srv/sigev/app` es un clon de `main` en el commit desplegado, de `sigev` y en `700`; `.env` y `.cron-header` están en `600` de `sigev`; la clave de GitHub tiene el comentario `sigev-vps-deploy` y en GitHub figura sin permiso de escritura.
3. El corte terminó con `Listo: GET / 200 con la app nueva` en su log de `/root/sigev-corte-*.log`. `pm2-sigev` está `active` y `enabled`; el PM2 de `sigev` tiene `sigev` y `pm2-logrotate` en `online`; después de `systemctl restart pm2-sigev` la app volvió sola.
4. `ss -tlnH` muestra el 3006 solo en `127.0.0.1`; no aparece `*:3006`.
5. El PM2 de root tiene `sir`, `cbinfra` y `hydro` en `online`, con los mismos números de proceso que antes de la fase C, y su lista guardada tiene exactamente esos tres nombres.
6. `sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh`, corrido con `nohup` en la fase D, terminó en una línea `Listo:` en su log de `/root/sigev-deploy-*.log`. Que se niega a correr como root lo comprueba la prueba de 10.1: en el servidor root no ejecuta ese archivo (regla 4).
7. La verificación local de 10.2 pasó, y después del corte el log de la app no tiene `failed to get redirect response`.
8. Mariano entró al panel; Salud muestra el backup al día (no "sin permiso"); descargó un recibo en PDF; una imagen de noticia responde 200.
9. El crontab de `sigev` tiene exactamente las cinco líneas de `deploy/cron/sigev.crontab`; el de root, exactamente la línea de `/etc/sigev/backup.sh`; la huella del crontab de `drmartin` no cambió.
10. La mañana siguiente a la fase E, los cinco logs de `/srv/sigev/logs/` tienen su corrida con fecha y respuesta, y la última línea de cada uno termina con el código entre corchetes (por ejemplo `[200]`); `/var/log/sigev-backup.log` tiene `[backup] OK` de las 04:00. El día de la fase E, el bloque de comprobaciones de E1 terminó en `OK:`: los cuatro `.gpg` del día están en el servidor (en `600`) y en Drive, no queda nada en claro en `/var/sigev/backups`, y `LAST_OK` está en `644` y `sigev` lo lee.
11. El archivo de Nginx del repo es el del servidor más la `location /api/cron/` y nada más (el bloque de A8 terminó en `OK`). Por Nginx, `POST /api/cron/accrual` responde 404; directo a `127.0.0.1:3006`, 401; `POST /api/webhooks/mp` responde el mismo código que antes de la fase F; `/` responde 200; `sigev.redaccion.ar` no tiene enlace en `sites-enabled` y su archivo sigue en `sites-available`.
12. En cada fase, el `diff` de las fotos tiene solo las diferencias esperadas de la sección 7.
13. `tests/deploy-files.test.ts` pasa, y la verificación completa de 10.3 está en verde y con su informe. El `git diff --stat` de la rama está vacío en `src/lib/treasury`, `src/lib/mp` y `prisma`, y en el resto de `src/` toca solo `src/lib/admin/health-backup.ts` y `src/app/api/cron/accrual/route.ts`, y solo en líneas de comentario.
14. Ningún bloque de comandos de `docs/10` ni de `docs/11` trae la línea vieja de despliegue ni `/root/dev/ciudadela`; `docs/infra/runbook.md` existe con las secciones de 5.1; los Word están regenerados.
15. `VPS.md`, `bitacora.md` y el relevamiento nuevo están subidos al repo del kit. La bitácora tiene, para las fases B, C, E y F, una entrada de antes de empezar y otra de al terminar, cada una subida en su momento; para las demás, una al terminar. El 3003 figura libre otra vez en el registro de puertos.
16. Si el corte fue antes del 30/11/2026 a las 10:00, el recordatorio de ese día corrió y su log lo muestra. Antes de la fase H hay siete backups nocturnos seguidos con `[backup] OK`, todos con el script nuevo (posteriores a la fase E). Si en esos 7 días cayó la primera corrida mensual con la estructura nueva (el recordatorio del último día del mes o el devengo del día 1), su log la muestra con su resumen y su código, y `/admin/salud` la muestra con `forced` en no. La fase H se hizo con la lista a la vista y el OK de Mariano, no se borró nada que no estuviera en esa lista, y `/root/.ssh/config` conserva el bloque de Atenea.
17. La sección "Despliegue sin esperar a Mariano" de `docs/proceso-de-trabajo.md` rige recién desde la fase D, y así lo dice.
18. La fase E se hizo el mismo día que el corte y antes de las 04:00; o, si no se llegó, `/var/sigev/backups` estuvo sin lectura para `sigev` durante las 04:00 de en medio.
19. Desde A6 hasta el final de D no se publicó ni se cambió configuración en el panel; o, si pasó, después de D se comprobó que el sitio muestra lo último.

## 13. Ajustes posteriores a la aprobación (28/11/2026)

Mariano aprobó esta spec el 28/11/2026 ("Aprobado puedes continuar"), sobre el commit `8bbe621`. Lo que sigue se decidió después, al escribir el plan y en su revisión independiente. Esta sección no reescribe las anteriores: donde las contradice, vale lo que dice acá. Solo tres bloques de comandos de la sección 6 se corrigieron en su lugar (el de la foto, en 6.0; la vuelta atrás de F2, con la frase que lo presenta; y el de la fase D, con la suya), y sus puntos lo dicen. El punto 14 corrigió además, en su lugar, algunas frases de las secciones 6 y 8 y el punto 1 de esta sección, y también lo dice.

1. **Luz verde de Mariano para seguir sin esperar su OK.** El 28/11/2026, después de aprobar la spec, escribió en la sesión de la mudanza, textual: "Yo me voy a dormir. Tienes luz verde, habiendo visto las specs confío en que harás bien el plan de implementación así que una vez que lo tengas y todo esté en verde arranca. No esperes mi okey, ya lo tienes. Y el resto de las tareas también, continúa sin mi. Siempre que todo de verde continúa". Alcance:
   - El turno de código, la verificación completa, la unión a `main` y las fases del servidor avanzan sin esperar su OK **mientras todo esté en verde**. Donde las secciones 1, 2.1, 6, 7, 8 y 12 dicen que una fase lleva un OK de Mariano, vale esto, salvo para la fase C, el paso E3 y la fase H (las dos últimas viñetas).
   - En cada fase se le manda igual el aviso al teléfono, con lo que se hizo.
   - Si algo no da verde (un bloque que termina en error o en `FRENAR`, una comprobación que no da lo esperado, una diferencia de más en la foto, una regla de horario que no se cumple), se frena, no se improvisa y se le avisa.
   - Dos cosas solo las puede hacer él, y por eso sí detienen: pegar en GitHub la clave pública nueva (paso A2: sin eso no hay clon) y entrar al panel a probar (paso B5). Por eso **el corte (fase B) y todo lo que viene después se hacen con Mariano presente**. Mientras duerme, la sesión llega como máximo hasta generar la clave en A2 y dejarle la línea pública lista.
   - Las reglas de horario de esta spec siguen valiendo todas.
   - La fase C conserva su comprobación previa (C1 y la guarda de C2) **y su OK explícito y aparte** (decisión del 27/11); lo mismo E3, que cambia el crontab de root. Las dos se hacen el mismo día que B, con él presente.
   - La fase H queda como está en la sección 6: a los 7 días, con su confirmación de que tiene las credenciales, su elección de lo que se borra y su OK sobre la lista. (Lectura conservadora de la revisión del plan: la luz verde se dio para el día del corte, y la fase H borra para siempre.)
2. **Un séptimo cambio en el backup nocturno** (5.1 decía "seis cambios y ninguno más"): `set -o errtrace` y una función `cortar`. Motivo: sin `errtrace`, un fallo adentro de una función del script no dispara el `trap … ERR`, y el log quedaría sin la línea `[backup] FAILED at line` que busca la fase E1; `cortar` hace que los dos cortes propios (falta la carpeta de trabajo, falta `uploads` o `recibos`) dejen esa misma línea.
3. **La vuelta atrás de F2 ya no lleva `<la anterior>`.** Corregida en su bloque de la fase F. Motivo: dentro de un bloque de comandos, bash lee `<` y `>` como redirecciones. Probado en la PC: pegado tal cual, el bloque fallaba sin tocar nada; pero si en la carpeta desde donde se lo corría existía un archivo llamado `la`, dejaba vacío el archivo de destino, que es el de Nginx. El bloque nuevo elige solo la copia anterior más nueva, frena si no hay ninguna y recarga solo si `nginx -t` pasa; si no pasa, vuelve a dejar instalado el archivo que estaba, para no dejar en Nginx un archivo que le impida recargar a los demás sitios (probado en un contenedor con Nginx 1.18). Se revisaron los demás bloques de la sección 6: no hay otro marcador entre `<` y `>`.
4. **Una sola carpeta para el avance y las fotos**: `.superpowers/sdd/2026-11-27-mudanza-sigev/` (las fotos, en su subcarpeta `fotos/`). Corregida en el bloque de la foto de 6.0. Motivo: la spec nombraba `.superpowers/sdd/mudanza-sigev/fotos` y el plan lleva su avance en la otra; dos carpetas para lo mismo se prestan a perder una.
5. **El crontab del usuario `sigev` también espera el OK de Mariano** después de la mudanza. En 9.8, la viñeta del texto propuesto pasa a decir: "**Lo demás que es compartido sigue esperando a Mariano**: el crontab de root y el del usuario `sigev` (son las tareas que devengan cuotas, concilian pagos y mandan correos: se instala o se actualiza con su diferencia a la vista y su OK), las copias de `/etc/sigev` (el backup nocturno vuelca también las bases de CB Infra y de sir), certbot y los certificados, las unidades de systemd, y cualquier cosa de MariaDB que no sea la base `sigev`. La sesión despliega todo lo que pueda sin ese paso, lo deja preparado con su diff y le avisa." Motivo: el comentario de `deploy/cron/sigev.crontab` y el runbook ya decían "con el OK de Mariano", y el texto de 9.8 no lo listaba.
6. **No se agrega un chequeo previo de `BACKUP_DIR`.** Nadie leyó el `.env` del servidor. Si le falta esa variable, se sabe en la fase D: `deploy.sh` frena antes de cambiar nada, nombrando la variable, y se le pide a Mariano que la agregue.
7. **`AUTH_URL=http://localhost:3080` en la verificación local de 10.2** (el ingreso detrás de un proxy): el build y el arranque de esa prueba usan la dirección del proxy de la PC, pasada por variable de entorno, sin tocar el `.env`.
8. **El backup previo nunca pisa un archivo que ya existe** (5.1, `sigev-backup-predeploy.sh`): si ya hay uno con el nombre de este mismo minuto, frena antes de volcar. Motivo, medido en la revisión del plan contra una MariaDB 10.11 de verdad: "Restaurar la base" saca un backup previo antes de tocar la base; si la carga fallaba y se volvía a correr el bloque dentro del mismo minuto, el segundo backup pisaba al primero, que era la única copia del estado anterior.
9. **Desde que la rama se une a `main`, nadie corre `git pull` ni despliega en `/root/dev/ciudadela`**, pase lo que pase con la mudanza. 5.3 ya decía que esa carpeta "no se vuelve a actualizar"; se agrega el motivo: `main` ya no tiene `scripts/backup.sh`, y traerlo ahí borraría el script que el crontab de root sigue corriendo a las 04:00 hasta la fase E (esa noche no habría backup de ninguna de las tres bases).
10. **En `src/` siguen cambiando solo los dos archivos de 5.2.** Queda anotado, sin corregir, un comentario que la mudanza deja viejo: `src/app/api/cron/digest/route.ts:8` nombra `/var/log/sigev-cron.log`, y desde la fase E el log de esa tarea es `/srv/sigev/logs/cron-digest.log`. Va a una tarea aparte.
11. **Las revisiones por tarea agregaron una prueba y endurecieron `deploy.sh` en dos puntos** (5.1, `deploy/scripts/deploy.sh`, y 10.1). La prueba nueva hace fallar las migraciones y la compilación y comprueba que el script se detiene ahí, sin llegar a `Listo:`; motivo: ninguna prueba hacía fallar un paso, y con `npx prisma migrate deploy || true` pasaban todas. `tests/deploy-files.test.ts` queda en **65 pruebas** (en Windows, 63 pasan y 2 se saltean). Otras tres se hicieron más estrictas sin cambiar el conteo: la del ecosystem mira también `env_production` y cualquier otro `env_*`, la primera del crontab fija la línea entera de cada tarea (la guarda "sin -f" dejaba pasar un `-f` después de la URL, `--fail` o `-o /dev/null`) y la del lector del `.env` suma un valor con espacios adelante. Los dos cambios de `deploy.sh`: (a) el lector del `.env` (punto 9) saca también los espacios del **principio** del valor, con `-e 's/^[[:space:]]*//'` después del `-e` que corta el comentario; motivo: dotenv los saca y el punto 9 ya decía "de los costados", pero la forma escrita ahí solo sacaba los del final, y con `UPLOADS_DIR= /var/sigev/uploads` la app lee la ruta mientras el script frenaba diciendo que no era una ruta absoluta, un motivo engañoso. (b) `unset NODE_ENV` junto al `export` del punto 8; motivo: si el entorno de quien lo corre trae `NODE_ENV=production`, `npm ci` no instala las devDependencies, y `prisma generate` y la semilla fallan con `node_modules` ya reemplazado. Sigue habiendo un solo `NODE_ENV=production` en el código del script, el de la semilla (punto 12).
12. **Las revisiones por tarea de los dos backups y de Nginx cambiaron el backup previo en tres puntos y "Restaurar la base" en uno** (5.1, `sigev-backup-predeploy.sh` y `docs/infra/runbook.md`, y 10.1). Lo medido está en el plan, Tarea 5 (Git Bash con gpg real, y Ubuntu 22.04 como root en un contenedor):
   - **La retención nunca borra el archivo recién creado** (punto 7 de 5.1). Motivo: si el reloj volvió atrás (o cambió la zona horaria) y ya había 10 con nombres que ordenan después, el nuevo era el primero en irse y el script decía OK con una ruta que ya no existía.
   - **Publicación atómica sin pisar**: cada corrida escribe en su propio parcial (`mktemp "$OUT.parcial.XXXXXX"`) y lo publica con `ln`, que nunca reemplaza; si otra corrida del mismo minuto publicó el suyo después de la guarda de "ya existe" (punto 8 de esta sección), frena y lo deja como estaba. Motivo: dos corridas del mismo minuto compartían `$OUT.parcial` y el `mv` final pisaba. Sin `flock`: Git for Windows no lo trae.
   - **`sync -- "$OUT" "$DEST" || sync` antes del OK.** Motivo: en ext4, si el servidor se cae segundos después, el archivo puede quedar vacío con su nombre final. En Ubuntu 22.04 (coreutils 8.32) sincroniza el archivo y la carpeta; donde `sync` no puede con un archivo (Git Bash, en la prueba) baja todo, y nunca hace fallar el script.
   - **"Restaurar la base" copia el archivo elegido antes de correr el backup previo y carga la copia** (`R`, en `/root`, cifrada y solo de root), que borra al terminar bien la carga; si el bloque se corta, `R` queda y el runbook dice qué hacer con ella. Motivo: el previo conserva los últimos 10 y, si el elegido era el más viejo, lo borraba con la app ya detenida (medido: la carga se cortaba sin cargar nada). Los bloques de restaurar archivos y de bajar de Drive no tienen ese problema: entre comprobar el archivo y usarlo no corre nada que borre.
   - Las pruebas suman seis (una del nocturno, una de Nginx y cuatro del previo), otras tres se hicieron más estrictas y la de "Restaurar la base" (Tarea 7 del plan) mira también la copia: `tests/deploy-files.test.ts` queda en **71 pruebas** (en Windows, 69 pasan y 2 se saltean).
13. **Las revisiones por tarea del runbook y de la documentación (Tareas 7 a 10 del plan) agregaron guardas a cuatro bloques de la sección 4 del runbook y cambiaron lo que `CLAUDE.md` y `docs/proceso-de-trabajo.md` dicen que rige antes de la fase D** (5.1, `docs/infra/runbook.md`; 9.7; 9.8; 10.1). Ningún bloque de la sección 6 cambió: los 58 de la sección 3 del runbook siguen idénticos a los de acá. Un cambio por línea:
   - **Desplegar (runbook 4.1)** frena sin cambiar nada el día 1, a menos de 30 minutos de una tarea programada (00:30, 03:17, 04:00, 07:30, 08:05 y 10:00), si `/srv/sigev/app` no está en `main` (así lo deja la vuelta atrás de 4.2, y `deploy.sh` volvía a desplegar el commit viejo y terminaba en `Listo:`) o si ya hay un despliegue en curso.
   - **Volver atrás (4.2)** frena si hay un despliegue en curso, y no mira el día ni la hora: es una emergencia.
   - **Volver a la versión normal (4.2)** frena si hay un despliegue en curso, el día 1 o a menos de 30 minutos de una tarea, y no pide estar en `main`: es el bloque que lo vuelve a poner ahí.
   - **Restaurar la base (4.8)** frena, antes de tocar nada, si hay un despliegue en curso (volvería a arrancar la app a mitad de la carga) o un backup corriendo.
   - **La vuelta atrás de Nginx de 4.9** corre, antes de recargar, la guarda de cambios de otros sin recargar que 4.9 pide antes de cada recarga. El bloque de la vuelta atrás de F2 (sección 6) queda como está.
   - **El conteo de tareas de 4.5** cuenta solo líneas que no son comentario (`grep -c '^[^#].*/api/cron/'`): un comentario de `deploy/cron/sigev.crontab` nombra `/api/cron/`, y daba 6 en vez de 5.
   - **4.11** dice "reiniciarlo (`systemctl restart nginx`; se recarga con `systemctl reload nginx`)"; antes nombraba `reload` como lo prohibido.
   - **El párrafo de entrada de la sección 3 del runbook** dice que las fases 0 y de la A a la G se pueden hacer el día del corte y que A1 y el primer bloque de A2 pueden ir antes (punto 1).
   - **`CLAUDE.md` ("Prioridad actual") y `docs/proceso-de-trabajo.md` dicen qué rige entre la unión a `main` y la fase D**: hasta que el corte esté anotado, producción sigue en el PM2 de root y la sección 4 del runbook no rige; hasta que la fase D esté anotada con su `Listo:`, el freno 2 vale entero ("Con el OK, desplegar…") y ninguna sesión une ni despliega nada fuera de la mudanza; y desde la unión a `main`, nadie hace `git pull` ni despliega en `/root/dev/ciudadela` (punto 9).
   - **`docs/proceso-de-trabajo.md`, además**: el horario del paso 7 es la regla del runbook (a más de 30 minutos de una tarea y nunca el día 1); "El servidor es compartido" rige desde el corte, nombra como únicas excepciones de PM2 como root las de la mudanza (runbook 1.2) y suma "Si algo sale mal o hay una duda"; y las reglas fijas dicen que un cambio en el VPS espera el OK salvo lo que "Despliegue sin esperar a Mariano" deja salir solo una vez que rige.
   - **Las pruebas suman una**, que corre con programas de mentira los bloques de desplegar y de volver atrás y el que restaura la base, y se hicieron más estrictas tres del runbook (cómo se lanza `deploy.sh`, ningún `grep`, `sed` o `awk` que muestre un valor, ninguna recarga de Nginx sin `nginx -t` antes, y las rutas de datos fijadas en `deploy/`) y las dos de `docs/10` y `docs/11` (los bloques dentro de una cita, `npm`, `npx` y `/srv/sigev/app` como `sigev`, y nada de `/api/cron` sin barra, `crontab -e`, `/var/log/sigev-cron.log` ni `scripts/backup.sh`): `tests/deploy-files.test.ts` queda en **72 pruebas** (en Windows, 70 pasan y 2 se saltean).
14. **La revisión de toda la rama (Tarea 12 del plan, Fable) cambió el bloque de la fase D, devolvió su OK aparte a la fase C y al paso E3, corrigió frases de las secciones 6 y 8 y de la sección 4 del runbook, y sumó dos pruebas** (5.1, `docs/infra/runbook.md`; 9.7; 9.8; 9.9; 10.1). Un cambio por línea:
   - **El bloque de la fase D es el de desplegar de 4.1 del runbook, tal cual.** Motivo: el de antes solo corría el backup previo y lanzaba `deploy.sh`, y no hacía cumplir la regla de horario de su propia tabla (a más de 30 minutos de una tarea programada y nunca el día 1); tampoco miraba si `/srv/sigev/app` estaba en `main` ni si ya había un despliegue en curso. Solo se agregaron las cuatro guardas de 4.1, antes del backup previo: el backup previo, el log y la línea que lanza `deploy.sh` con `nohup` son los mismos que antes. La guarda de `main` pasa, porque A2 clona con `--branch main`. La frase que presenta el bloque dice que es el de 4.1 y que frena solo, y que el backup previo va adentro (no hay otro paso que lo corra aparte: dos corridas en el mismo minuto frenarían). Los 58 bloques de la sección 3 del runbook siguen idénticos a los de la sección 6 (`58 58 IGUALES`), y desde ahora una prueba lo exige.
   - **La fase C y el paso E3 esperan el sí de Mariano en el momento**, como la fase H (punto 1, corregido en su lugar). Motivo: su decisión del 27/11 pedía un OK explícito y aparte para `pm2 delete sigev` y `pm2 save` en el PM2 de root, la tabla de la fase E pide el suyo con las diferencias de los dos crontabs a la vista, y las dos cosas están en "Lo que nunca se hace" de `VPS.md`; el párrafo de entrada de la sección 3 del runbook decía que avanzaban en verde sin esperarlo. Ahora lo dice al revés: la fase 0, A1 y el primer bloque de A2 avanzan sin él; desde A2 está presente, todo sigue en verde con un aviso, y C, E3 y H esperan su sí.
   - **Frases de las secciones 6 y 8, en su lugar** (fuera de los bloques): 6.0 dice que un bloque nunca se manda como argumento de `ssh`, porque los que miran si hay un despliegue o un backup en curso se encontrarían a sí mismos y frenarían siempre; la fase E, la vuelta atrás de E3 y su fila de la sección 8 dicen que, mientras `sigev` no pueda leer `/var/sigev/backups`, `deploy.sh` frena sin cambiar nada, y cómo se despliega en ese rato; F0 dice que la guarda de cambios sin recargar no ve un enlace quitado de `sites-enabled`; y la vuelta atrás de F2 se hace con el bloque de la vuelta atrás de 4.9 del runbook, que corre antes esa guarda (el bloque de F2 queda como referencia, sin cambios).
   - **La sección 4 del runbook**: correr una tarea a mano y las dos escotillas (4.7) y un script que escribe en la base (4.10) van con el OK de Mariano ("Despliegue sin esperar a Mariano" no los cubre); 4.2 dice qué hacer si el backup previo frena por uno del mismo minuto; el log de errores de Nginx de 4.4 sale sin la dirección del visitante ni la URL, que puede ser un enlace de un solo uso; 1.3 repite lo de no mandar un bloque como argumento de `ssh`, y 4.9, lo que la guarda no ve.
   - **`docs/proceso-de-trabajo.md` y `CLAUDE.md`** (9.8 y 9.7): "Despliegue sin esperar a Mariano" reemplaza al freno 2 desde la fase D, y antes el freno 2 vale entero (el texto de 9.8 decía "mientras esta sección esté en el documento", y está en el documento desde la unión a `main`); "Prioridad actual" dice que qué fases están hechas lo dice la bitácora del kit, donde se anotan al hacerlas.
   - **El kit (9.9)**: la regla 1 de `VPS.md` ("cualquier cambio … con su OK explícito") tiene que nombrar, en la fase G, la excepción de SIGeV desde la fase D ("Despliegue sin esperar a Mariano"). El `CLAUDE.md` global de Mariano dice lo mismo que esa regla, y solo él puede cambiarlo: se le avisa.
   - **Las pruebas suman dos**: que los bloques de la sección 3 del runbook sean exactamente los de las secciones 6 a 8 de esta spec; y que la guarda de C2 (corrida con node contra seis listas del PM2 de root), la de E3 (el crontab de root cambiado desde la copia de E2) y la de las dos recargas de Nginx que instalan (F2 y 4.9) sigan en su lugar. `tests/deploy-files.test.ts` queda en **74 pruebas** (en Windows, 72 pasan y 2 se saltean).
   - **La segunda pasada de esa revisión (sobre `393716f`) sumó dos avisos en prosa y endureció tres pruebas, sin cambiar ningún bloque.** Los avisos: la guarda del despliegue en curso ve también uno de drmartin (fase D y 4.1 del runbook), y si el reintento de D queda vedado por el horario se vuelve al SIGeV viejo con la vuelta atrás de la fase C. Las pruebas, sin cambiar el conteo: la de C2 fija también la línea que toma el resultado de la guarda, el bloque de D tiene que ser el de desplegar de 4.1, y la guarda de cambios sin recargar de F4 y de la vuelta atrás de 4.9 va antes de tocar nada.
