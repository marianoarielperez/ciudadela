# Runbook operativo de SIGeV

Es el único lugar con los comandos para operar SIGeV en el servidor compartido (Contabo, `167.86.71.102`). Los demás documentos (`docs/10`, `docs/11`, el manual T3) cuentan la historia y explican el porqué, y remiten acá. Los comandos se copian de este archivo: nunca se escriben de memoria.

Antes de tocar el servidor se lee `C:\git\vps-contabo\VPS.md` y las últimas entradas de `C:\git\vps-contabo\bitacora.md`. Se entra con `ssh vps-ciudadela` (usuario root, puerto 2222). Leer no necesita permiso. Qué cambios esperan el OK de Mariano y cuáles salen solos lo dice `docs/proceso-de-trabajo.md`.

`tests/deploy-files.test.ts` controla el texto de este archivo y de `deploy/`: si se cambia un comando acá, se corre `npm test`.

## 1. Reglas y dónde queda cada cosa

### 1.1 Dónde queda cada cosa

| Qué | Dónde | Dueño y permisos |
|---|---|---|
| Usuario del sistema | `sigev`: sin contraseña, no entra por SSH, nunca en el grupo `docker`. Su carpeta es `/srv/sigev`. | `700` |
| App (clon de `main`) | `/srv/sigev/app` | `sigev`, `700` |
| Variables y secretos | `/srv/sigev/app/.env` | `sigev`, `600` |
| Clave de GitHub (solo lectura) | `/srv/sigev/.ssh/github_deploy`, comentario `sigev-vps-deploy` | `sigev`, `600` |
| Cabecera con el secreto de las tareas | `/srv/sigev/.cron-header`, con `Authorization: Bearer <CRON_SECRET>` | `sigev`, `600` |
| Logs de las tareas | `/srv/sigev/logs/cron-<tarea>.log` | `sigev`, carpeta `700` |
| PM2 | Servicio `pm2-sigev`, carpeta de PM2 `/srv/sigev/.pm2`, app `sigev`, con su propio `pm2-logrotate` | `sigev` |
| Dónde atiende | `127.0.0.1:3006` | |
| Datos | `/var/sigev` (`root:sigev 750`). `uploads` y `recibos`: `sigev:sigev`, con todo lo de adentro. `backups`: `root:sigev 750`; lo escribe root y `sigev` solo lee `LAST_OK`. | |
| Backup nocturno | `/etc/sigev/backup.sh`, copia de root de `deploy/backup/sigev-backup.sh`, a las 04:00, en la única línea del crontab de root. Vuelca `sigev`, `cbinfra` y `sir_database` y sube a `gdrive:sigev-backups` con el rclone de root y `/root/.sigev_backup_pass`. Su log es `/var/log/sigev-backup.log`. | `root` |
| Backup previo a cada despliegue | `/etc/sigev/backup-predeploy.sh`, copia de root de `deploy/backup/sigev-backup-predeploy.sh`: solo la base `sigev`, cifrada, en `/var/backups/sigev-predeploy/` (`700 root`), los últimos 10, con el final del volcado verificado | `root` |
| Tareas programadas | Crontab del usuario `sigev` (`deploy/cron/sigev.crontab`): cinco líneas | `sigev` |
| Nginx | `/etc/nginx/sites-available/vecinalciudadela.ar`, copia de `deploy/nginx/vecinalciudadela.ar.conf`. `sigev.redaccion.ar` está deshabilitado: sin enlace en `sites-enabled`. | `root` |
| PM2 de root | `sir`, `cbinfra`, `hydro` y su `pm2-logrotate`. SIGeV no está ahí. | |
| MariaDB | La base `sigev` y el usuario `sigev@localhost` de la MariaDB compartida. Las bases `cbinfra` y `sir_database` son de otros sistemas. | |

Lo que sigue siendo compartido con otros sistemas: la MariaDB, Nginx (una recarga es para todos los sitios), el backup nocturno (vuelca también las bases de CB Infra y de sir), el crontab de root, `/root/.config/rclone` y `/root/.sigev_backup_pass`.

### 1.2 Reglas

- **Root nunca ejecuta archivos que `sigev` puede modificar.** Todo lo que está en `/srv/sigev` lo puede cambiar `sigev`; si la app fuera vulnerada, el atacante podría cambiar esos archivos, y si root los ejecutara pasaría a ser root. Por eso los scripts del repo se corren como `sigev` (`sudo -u sigev -H ...`), y lo que usa root (los scripts de backup, el archivo de Nginx) sale del último commit con `git show` corrido como `sigev`, va a una copia de root, se lee, y se instala esa copia. La única excepción fue `pm2 startup` en la instalación (fase A5 de la mudanza), con el usuario recién creado y antes de que corriera nada.
- Todo lo de PM2 de `sigev` va con `sudo -u sigev -H bash -lc '...'`. Sin `-H`, `pm2` buscaría la carpeta de root.
- Nunca, en ningún bloque: `pm2 kill`, `pm2 delete all`, `pm2 stop all`, `pm2 update`, ni `pm2 unstartup` sin `-u sigev`.
- Todo `pm2` que cambia algo (`start`, `stop`, `restart`, `reload`, `startOrReload`, `delete`, `save`, `install`, `set`, `flush`) va con `sudo -u sigev -H`. Las únicas excepciones están en la sección de la mudanza (3), contadas y con nombre: `pm2 startup` de A5, `pm2 stop sigev` de B2 (dentro del script del corte), `pm2 delete sigev` y `pm2 save` de C2, y los `pm2 start` de las vueltas atrás de B y de C (la de B está también dentro del script del corte).
- `pm2 jlist` como root, solo con el filtro de `node` que saca nombres y estados, nunca crudo, y solo si `pm2-root` está activo (si no, arrancaría un PM2 de root nuevo).
- Nunca se compila como root en `/srv/sigev/app`: la app escribe en `.next` también mientras corre, y un `.next` de root la rompería.
- Nunca se copia un `.next` compilado en otra máquina: `AUTH_URL` y otras variables quedan escritas al compilar.
- Una sola instancia de la app, siempre: los candados por DNI y por socio y los limitadores de pedidos viven en la memoria del proceso (`docs/03`). No se toca `instances` en `deploy/ecosystem.config.cjs`.
- Nginx se recarga (`systemctl reload nginx`) después de `nginx -t` OK, nunca se reinicia.
- Ningún secreto en pantalla: ningún `cat` del `.env` ni de la cabecera; PM2 se lista con el filtro de `foto-estado.sh`, nunca con `pm2 env` ni con `pm2 jlist` crudo.
- Nunca se prueba un cobro en producción. El circuito de pagos se prueba en el sandbox local (`docs/11` Parte J).
- Los datos personales de los vecinos (nombres, DNIs, correos, domicilios) no se copian al chat ni a un archivo: se informan cantidades, estados e ids.
- Los comandos de la base que usan `mysql` o `mysqldump` sin contraseña se corren como root (por su consola); el usuario `sigev` del sistema no puede.
- Nunca `prisma db push`. Migraciones siempre, y solo con `migrate deploy`, que corre `deploy/scripts/deploy.sh`.
- Un bloque `( set -e ... )` se pega suelto: nunca seguido de `&&` o de `||`, ni dentro de un `if`. En esos lugares bash ignora el `set -e` de adentro y el bloque no frena en el primer error.
- Lo que tarda minutos, o no se puede cortar a la mitad (desplegar, el backup nocturno a mano), corre desprendido de la sesión, con `nohup` y su salida en un log de `/root`.
- Los bloques que vuelven al SIGeV viejo (las vueltas atrás de las fases B y C de la mudanza) no llevan `set -e` y toleran que la app no esté: una vuelta atrás tiene que llegar hasta el final.

### 1.3 Cómo se leen los bloques

- Cada bloque dice en su primera línea dónde se corre. "En el servidor, como root" se pega en una sesión `ssh vps-ciudadela`, o se manda entero desde Git Bash con `ssh vps-ciudadela 'bash -s' <<'FIN'` al principio y `FIN` sola en la última línea. Nunca como argumento de `ssh` (`ssh vps-ciudadela '…'`): los bloques que miran si hay un despliegue o un backup en curso se encontrarían a sí mismos y frenarían siempre. "En la PC, en Git Bash" se corre en la PC.
- Cada envío con `ssh vps-ciudadela 'bash -s'` es una consola nueva: una variable definida en un envío no existe en el siguiente. Por eso cada bloque define lo que usa.
- Si un bloque muestra un error o una línea que empieza con `FRENAR`, no se sigue con el siguiente: se lee el mensaje y se avisa.
- Una palabra en mayúsculas que empieza con `PEGAR_`, o una fecha `AAAA-MM-DD` (o un mes `AAAA-MM`), es lo único que se edita a mano en un bloque, y va siempre arriba, en su propia línea. Pegado sin editar, un bloque así frena sin hacer nada. Ningún bloque lleva un texto entre `<` y `>` para completar: bash los lee como redirecciones.
- `sudo -u sigev -H bash -lc '...'` corre lo de adentro como el usuario `sigev`, con su carpeta y su configuración.

La versión larga de estas reglas de lectura, con los motivos, está en 3.0.

## 2. Foto del estado

Antes y después de cada cambio en el servidor se saca una foto del estado con el script del kit, `C:\git\vps-contabo\scripts\foto-estado.sh`. Solo lee: anota cómo contesta cada sitio del servidor, qué procesos corren, qué puertos están abiertos y las huellas del crontab de root, del firewall y de SSH. Comparando la de antes con la de después se ve si cambió algo ajeno. La foto no trae el crontab de drmartin, así que se le suma su huella.

```bash
# En la PC, en Git Bash, desde la carpeta de trabajo de la sesión. ETAPA nombra la foto: antes o despues.
FOTOS="$PWD/.superpowers/sdd/fotos"
mkdir -p "$FOTOS"
ETAPA=antes
ssh vps-ciudadela 'bash -s' < /c/git/vps-contabo/scripts/foto-estado.sh > "$FOTOS/$ETAPA.txt"
ssh vps-ciudadela 'printf "crontab-drmartin %s\n" "$(crontab -u drmartin -l 2>/dev/null | md5sum | cut -c1-12)"' >> "$FOTOS/$ETAPA.txt"
cat "$FOTOS/$ETAPA.txt"
```

Después del cambio se repite con `ETAPA=despues` y se comparan:

```bash
# En la PC, en Git Bash, desde la carpeta de trabajo de la sesión.
diff "$PWD/.superpowers/sdd/fotos/antes.txt" "$PWD/.superpowers/sdd/fotos/despues.txt"
```

Un despliegue normal no cambia nada en la foto. Cualquier diferencia que no sea de SIGeV: frenar y avisar a Mariano. La carpeta `.superpowers/` está fuera de git.

## 3. La mudanza

Es el procedimiento con el que SIGeV pasa del PM2 de root a su usuario propio, tal como lo aprobó Mariano el 28/11/2026 (`docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md`; cuando esta sección dice "el diseño", es esa spec). Las fases 0 y de la A a la G se pueden hacer el día del corte; el paso A1 y el primer bloque de A2 pueden hacerse antes (spec, sección 13); la H, a los 7 días. Hecha la fase H, esta sección queda como historia: la operación de todos los días es la sección 4.

Donde esta sección dice que una fase lleva el OK de Mariano, vale lo que él decidió el 28/11/2026, después de aprobar el diseño (sección 13 de la spec): mientras todo dé verde, la fase 0, el paso A1 y el primer bloque de A2 avanzan sin esperarlo, con un aviso a su teléfono. Desde que pega la clave en GitHub (A2) Mariano está presente, y el resto se hace con él: las fases siguen avanzando en verde con un aviso en cada una, **salvo tres cosas, que esperan su sí en el momento**: la fase C (`pm2 delete` y `pm2 save` en el PM2 de root: "explícito y aparte"), E3 (el crontab de root) y todo lo de la fase H. Lo que solo él puede hacer también lo espera (pegar la clave en A2, probar el panel en B5). Si algo no da verde, se frena y se le avisa.

### 3.0 Cómo se leen los bloques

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

Comparar: `diff "$FOTOS/A-antes.txt" "$FOTOS/A-despues.txt"`. Las diferencias esperadas de cada fase están en 3.10. Cualquier otra diferencia: frenar y avisar a Mariano. La foto de antes de una fase se compara también con la de después de la anterior: si difieren, algo cambió en el medio y se frena.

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

Instala las dependencias en la carpeta nueva, confirma que la base no tiene migraciones pendientes y compila. Lee la base de producción (la compilación arma de antemano algunas páginas con datos de la base), pero no escribe nada. El primer `npm ci` como `sigev` baja todo de internet y llena `/srv/sigev/.npm` y `/srv/sigev/.cache/prisma`: tarda varios minutos. Por eso corre desprendido de la sesión, con su salida en un log (ver 3.0).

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

Con esto verificado entra en vigencia "Despliegue sin esperar a Mariano" (`docs/proceso-de-trabajo.md`), y se puede volver a publicar y a cambiar configuración en el panel.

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

Terminó cuando el log dice `[backup] OK` con la fecha (salió bien) o `[backup] FAILED at line` (salió mal). Después, las comprobaciones. Frenan solas, no son a ojo: las pruebas de permisos de la PC se saltean en Windows (`tests/deploy-files.test.ts`), así que esta es la única vez que los permisos se comprueban de verdad.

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

Riesgo: bajo; corre lo mismo que cada noche, con los cambios de la mudanza (están comentados en `deploy/backup/sigev-backup.sh`) y sin ninguna variable de entorno (los valores de hoy). Comprobación: `[backup] OK` en el log y la línea `OK:` del bloque de comprobaciones. Si algo falla: no se sigue con E2. Vuelta atrás: no hace falta.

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

- En el kit: `VPS.md`, `bitacora.md` y un relevamiento nuevo en `relevamientos/` (spec de la mudanza, 9.9). La bitácora ya tiene las entradas de cada fase, subidas en su momento (3.0): acá se revisa que estén todas, con su vuelta atrás, y que el 3003 figure libre otra vez en el registro de puertos. El relevamiento se saca con `ssh vps-ciudadela 'bash -s' < /c/git/vps-contabo/scripts/relevamiento.sh > relevamiento.txt`, se lee para confirmar que no quedó ningún secreto a la vista y se guarda. Después, commit y push del kit.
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

Por último, de los dos grupos, solo lo que Mariano eligió. Las rutas se copian tal cual de `/root/sigev-retiro-lista.txt` en la lista `ELEGIDOS`, que va al principio del mismo bloque que borra (una variable no pasa de un envío al siguiente, ver 3.0). El bloque frena si una ruta no está en la lista del primer paso. Si Mariano no eligió nada, este bloque no se corre.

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

Riesgo: medio, porque no tiene vuelta atrás; por eso espera 7 días, las comprobaciones y la lista. Comprobación: los dos bloques que borran terminan con `ya no existe` en cada ruta; `grep -n '^Host ' /root/.ssh/config` muestra solo el de Atenea; la foto de después es idéntica a la de antes (las dos, de esta fase: ver 3.0).

### 3.10 Qué es compartido en cada fase y cómo se comprueba que lo ajeno no cambió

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

### 3.11 Vuelta atrás, resumida

Según hasta qué fase se llegó. Los comandos completos están en cada paso de esta sección.

| Hasta dónde se llegó | Qué se corre | Cuánto tarda | Corte |
|---|---|---|---|
| Fase A, en cualquier paso | Los pasos de A al revés: `systemctl disable --now pm2-sigev`, `rm /etc/systemd/system/pm2-sigev.service` y `systemctl daemon-reload` (A5); `rm -r /etc/sigev` (A4); `userdel -r sigev` (A1); y `rm -f` de las copias de A8, de `/root/sigev-a6.sh` y de sus logs. Mariano borra la deploy key nueva en GitHub. El 3003 vuelve a figurar libre en `VPS.md`. | Minutos | No |
| Fase B, antes de la C | Si la app nueva no contesta en el corte, el script vuelve solo al viejo. A mano (si el problema aparece en B5 o en B6): el bloque de vuelta atrás de la fase B, que saca la app del PM2 de `sigev`, borra la lista guardada de ese PM2 y corre, como root, `pm2 start sigev`; comprobar 200. No hace falta apagar `pm2-sigev`. Los dueños nuevos de `/var/sigev` no molestan a root. Un segundo intento de corte es volver a correr el script del corte. | Segundos | Unos segundos a mano; de 1 a 2 minutos si el script vuelve solo |
| Fase C hecha | El bloque de vuelta atrás de la fase C: igual que el de B, pero el viejo se vuelve a crear con `cd /root/dev/ciudadela && pm2 start npm --name sigev -- start`. Para que el viejo sobreviva a un reinicio, otro `pm2 save` de root con OK. | Segundos | Unos segundos |
| Fase D falló | Corregir y volver a correr `deploy.sh`, o volver al viejo como en la fila de la fase C. | De segundos a minutos | El sitio puede estar roto hasta que termine un despliegue o se vuelva al viejo |
| Fase E hecha | `crontab /root/crontab-root.antes-mudanza-sigev` y `sudo -u sigev crontab -r`. Si la fase F ya se hizo, antes hay que deshacer F2: las líneas viejas llaman por `https://vecinalciudadela.ar` y Nginx les contestaría 404. Con el script viejo de vuelta, antes de las 04:00 se le saca a `sigev` la lectura de la carpeta de backups (`chgrp root /var/sigev/backups`); mientras no la tenga, `deploy.sh` frena sin cambiar nada y para desplegar hay que devolvérsela (fase E). | Segundos | No |
| Fase F hecha | `install` del `vecinalciudadela.ar` anterior y `ln -s` del enlace de `sigev.redaccion.ar`, cada uno con `nginx -t` y `systemctl reload nginx`. | Un minuto | No |
| Fase H hecha | No tiene vuelta atrás: la carpeta vieja y su clave ya no existen. Volver a la estructura vieja exigiría rehacerla desde cero. | | |

## 4. Operación

### 4.1 Desplegar

El despliegue lo hace `deploy/scripts/deploy.sh`, corrido como `sigev`. En orden, y frenando ante el primer error: revisa el `.env` (`UPLOADS_DIR`, `RECEIPTS_DIR` y `BACKUP_DIR`), `git pull --ff-only`, `npm ci`, `npx prisma migrate deploy`, la semilla (`NODE_ENV=production npx prisma db seed`), borra `.next/cache/fetch-cache`, `npm run build`, `pm2 startOrReload deploy/ecosystem.config.cjs --update-env`, `pm2 save`, y comprueba que `/` e `/ingresar` responden 200, que la guarda de las tareas responde 401 sin secreto y 400 a la sonda con la cabecera, y que el 3006 escucha solo en `127.0.0.1`.

- Frena **antes de cambiar nada** si el `.env` está mal. El error nombra la variable y dice "No se cambió nada".
- **Mientras compila (uno a tres minutos) el sitio puede dar errores**: la app vieja sigue en PM2, pero ya sin sus archivos. Se despliega en un horario tranquilo, a más de 30 minutos de una tarea programada (00:30, 03:17, 04:00, 07:30, 08:05 y 10:00) y nunca el día 1: el bloque de desplegar lo comprueba y, si no se cumple, frena sin cambiar nada.
- Quien tenía el panel abierto tiene que recargar la página.
- `deploy.sh` corre de principio a fin **la versión que había antes** de su `git pull` (bash ya la leyó). Si el cambio trae un `deploy.sh` nuevo, primero se trae el código y recién después se despliega: así corre el nuevo.
- Lo que cambie en `deploy/` fuera del código de la app (el crontab, los scripts de backup, el archivo de Nginx) **no se aplica con el despliegue**: son pasos aparte (4.7, 4.8 y 4.9).

Primero, qué va a entrar:

```bash
# En el servidor, como root (corre como sigev). No cambia lo desplegado: solo trae las referencias de GitHub.
sudo -u sigev -H git -C /srv/sigev/app fetch -q origin
sudo -u sigev -H git -C /srv/sigev/app log --oneline HEAD..origin/main                                    # los commits que van a entrar
sudo -u sigev -H git -C /srv/sigev/app diff --stat HEAD..origin/main -- deploy/ prisma/migrations/        # si cambia deploy/ o hay una migración
```

Si en esa lista aparece `deploy/scripts/deploy.sh`, se trae el código antes de desplegar:

```bash
# En el servidor, como root. Solo si el cambio trae un deploy.sh nuevo.
sudo -u sigev -H git -C /srv/sigev/app pull --ff-only
```

Después, la foto de antes (sección 2) y el despliegue. Antes de cambiar nada, el bloque frena si es día 1, si está a menos de 30 minutos de una tarea programada, si `/srv/sigev/app` no está en `main` (queda así después de una vuelta atrás, 4.2: se vuelve con el segundo bloque de esa sección, no con este) o si ya hay un despliegue en curso. El backup previo va **siempre**, haya o no migración, y si falla no se despliega. El despliegue corre con `nohup` y su salida va a un log de `/root`: si se corta la luz o la sesión SSH, sigue hasta el final.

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

El bloque tiene que mostrar la línea `[backup-predeploy] OK` con la ruta del archivo que dejó. Si en cambio dice que ya existe un backup de este mismo minuto, no se desplegó nada: se espera un minuto y se vuelve a correr (el backup previo nunca pisa uno anterior). La guarda del despliegue en curso ve también uno de drmartin, que usa la misma ruta relativa: si frena y no hay uno de SIGeV, `pgrep -af '[d]eploy/scripts/deploy.sh'` dice de quién es; se espera a que termine y se vuelve a correr. Para seguir el despliegue (Ctrl+C deja de mirar; el despliegue sigue):

```bash
# En el servidor, como root.
tail -n +1 -f "$(ls -t /root/sigev-deploy-*.log | head -n 1)"
```

Terminó cuando el log tiene una línea que empieza con `Listo:` (salió bien) o un error después del último `==>` (salió mal: 4.3), y `pgrep -f '[d]eploy/scripts/deploy.sh'` ya no devuelve nada.

Después se comprueba en producción, en solo lectura:

```bash
# En el servidor, como root. Solo lee.
LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
sudo -u sigev -H bash -lc 'pm2 jlist' | node -e "$LISTAR"                      # pm2-logrotate y sigev: online
sudo -u sigev -H git -C /srv/sigev/app log -1 --oneline                        # el commit desplegado
curl -sk -o /dev/null -m 10 -w 'por Nginx %{http_code}\n' --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/   # 200
sudo -u sigev -H bash -lc 'pm2 logs sigev --err --lines 50 --nostream'         # nada nuevo
```

```bash
# En la PC, en Git Bash.
curl -sI https://vecinalciudadela.ar | grep -i 'content-security-policy'      # llega entera
curl -sI https://vecinalciudadela.ar | grep -i 'strict-transport-security'    # si vuelve vacío, falta prenderlo en Cloudflare
curl -s  https://vecinalciudadela.ar/robots.txt | tail -2                     # Sitemap: https://vecinalciudadela.ar/...
```

Si la última línea del `robots.txt` dice otro dominio, la compilación se hizo con el `AUTH_URL` equivocado (`docs/10` §4.6). Se entra además a `/ingresar` desde el navegador. Por último, la foto de después, el `diff` de las dos fotos (no tiene que haber diferencias) y la anotación en `C:\git\vps-contabo\bitacora.md`.

Los logs `/root/sigev-deploy-*.log` no tienen secretos (el script nunca muestra el `.env`) y no se borran solos.

### 4.2 Volver atrás a un commit anterior

Volver atrás es desplegar un commit anterior con el mismo script: con el HEAD separado, `deploy.sh` no hace `git pull`. Sirve para cualquier commit posterior a la mudanza; uno anterior no tiene `deploy/` y el bloque frena sin cambiar nada (volver a como corría SIGeV antes de la mudanza es otra cosa: la sección 3). Es para una emergencia: el bloque no mira el día ni la hora, pero frena sin cambiar nada si hay un despliegue en curso.

```bash
# En el servidor, como root. Solo lee.
sudo -u sigev -H git -C /srv/sigev/app log --oneline -15
sudo -u sigev -H git -C /srv/sigev/app reflog -5                               # el anterior es la línea que sigue a "pull --ff-only: Fast-forward"
```

```bash
# En el servidor, como root (corre como sigev). COMMIT se copia tal cual del listado de arriba.
( set -e
  COMMIT=PEGAR_COMMIT
  if pgrep -f '[d]eploy/scripts/deploy.sh' >/dev/null; then echo "FRENAR: hay un despliegue en curso: esperar a que termine (4.1) (no se cambió nada)"; exit 1; fi
  sudo -u sigev -H git -C /srv/sigev/app cat-file -e "$COMMIT^{commit}" || { echo "FRENAR: el commit $COMMIT no existe en el servidor (no se cambió nada)"; exit 1; }
  sudo -u sigev -H git -C /srv/sigev/app cat-file -e "$COMMIT:deploy/scripts/deploy.sh" || { echo "FRENAR: el commit $COMMIT es anterior a la mudanza (no tiene deploy/scripts/deploy.sh) y no se puede desplegar así (no se cambió nada)"; exit 1; }
  /etc/sigev/backup-predeploy.sh
  sudo -u sigev -H git -C /srv/sigev/app checkout --detach "$COMMIT"
  L=/root/sigev-deploy-$(date +%F-%H%M%S).log
  nohup sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh > "$L" 2>&1 < /dev/null &
  echo "Vuelta atrás en marcha. Log: $L"
)
```

Si dice que ya existe un backup de este mismo minuto, no se cambió nada: se espera un minuto y se vuelve a correr. Se sigue con el mismo `tail` de 4.1. Volver a la versión normal ya no es una emergencia: el bloque frena sin cambiar nada si hay un despliegue en curso, si es día 1 o si está a menos de 30 minutos de una tarea programada. A diferencia del de 4.1, no pide que `/srv/sigev/app` esté en `main`: es el que lo vuelve a poner ahí.

```bash
# En el servidor, como root (corre como sigev).
( set -e
  if pgrep -f '[d]eploy/scripts/deploy.sh' >/dev/null; then echo "FRENAR: hay un despliegue en curso: esperar a que termine (4.1) (no se cambió nada)"; exit 1; fi
  if [ "$(date +%d)" = 01 ]; then echo "FRENAR: hoy es día 1: no se despliega (no se cambió nada)"; exit 1; fi
  M=$((10#$(date +%H)*60 + 10#$(date +%M)))
  for t in 30 197 240 450 485 600; do
    d=$((t-M)); if [ "$d" -lt 0 ]; then d=$((-d)); fi
    if [ "$d" -gt 720 ]; then d=$((1440-d)); fi
    if [ "$d" -lt 30 ]; then echo "FRENAR: es a $d minutos de una tarea programada (tienen que ser 30 o más; no se cambió nada)"; exit 1; fi
  done
  /etc/sigev/backup-predeploy.sh
  sudo -u sigev -H git -C /srv/sigev/app checkout main
  L=/root/sigev-deploy-$(date +%F-%H%M%S).log
  nohup sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh > "$L" 2>&1 < /dev/null &
  echo "Despliegue en marcha. Log: $L"
)
```

**Ojo con las migraciones**: volver atrás el código no deshace los cambios en la base. Si el despliegue malo traía una migración nueva, se consulta antes de volver atrás. Restaurar la base (4.8) es un paso aparte y solo con el OK de Mariano. La advertencia sobre las actividades de Cocina y de Aulas está en `docs/10` §4.1.

### 4.3 Si `deploy.sh` falla

Según dónde se detuvo:

- **Antes de `==> Dependencias`** (corrió con otro usuario, falta un comando, el `.env` está mal, `git pull` no pudo): no se tocó nada.
- **En `==> Dependencias` o después** (`npm ci`, las migraciones, la compilación): `npm ci` ya reemplazó las dependencias y la compilación borra y rehace `.next` con la app vieja corriendo. **El sitio puede quedar roto hasta que un despliegue termine bien.** No se deja así.
- **En `==> Verificación`**: la app nueva ya está corriendo. El mensaje dice qué pedido falló y qué significa.

Qué hacer: leer el error desde el último `==>` del log. Si la causa es obvia (una variable mal escrita, por ejemplo), se corrige y se vuelve a desplegar (4.1). Si no, se vuelve al commit anterior (4.2), se comprueba que el sitio responde, se avisa a Mariano y recién después se investiga.

Para investigar hace falta: la última línea `==>` y las últimas 30 líneas del log, y esto:

```bash
# En el servidor, como root. Solo lee.
LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
tail -n 30 "$(ls -t /root/sigev-deploy-*.log | head -n 1)"
sudo -u sigev -H git -C /srv/sigev/app log -1 --oneline
sudo -u sigev -H git -C /srv/sigev/app status --short
sudo -u sigev -H bash -lc 'pm2 jlist' | node -e "$LISTAR"
```

**Nunca** el contenido del `.env`.

### 4.4 Logs

```bash
# En el servidor, como root. Solo lee.
sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 200 --nostream'              # la app
sudo -u sigev -H bash -lc 'pm2 logs sigev --err --lines 50 --nostream'         # solo los errores
for t in accrual reconcile digest applications reminder; do echo "== $t"; sudo -u sigev -H tail -n 4 "/srv/sigev/logs/cron-$t.log"; done
grep '\[backup\]' /var/log/sigev-backup.log | tail -n 5                        # el backup de cada noche
grep -F 'vecinalciudadela.ar' /var/log/nginx/error.log | tail -n 50 | sed -E 's/, client: .*$//'            # los errores de Nginx de este sitio, sin la dirección del visitante ni la URL
ls -t /root/sigev-deploy-*.log | head -n 3                                     # los últimos despliegues
```

En cada log de las tareas, una corrida son dos líneas: la fecha y la respuesta con su código entre corchetes. Qué significa cada respuesta (200, 207, 401, 503 y los `skipped`) está en `docs/11` Parte H. Los logs de Nginx son los comunes a todos los sitios del servidor (`/var/log/nginx/error.log` y `access.log`) y los lee root: se filtran por el nombre del sitio, y de ahí al chat van cantidades y códigos, no las direcciones de los visitantes.

El log de PM2 no se vacía al reiniciar la app. Para vaciarlo antes de reproducir un problema:

```bash
# En el servidor, como root (corre como sigev).
sudo -u sigev -H bash -lc 'pm2 flush sigev'
```

### 4.5 Verificaciones de salud

```bash
# En el servidor, como root. Solo lee.
LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
systemctl is-active pm2-sigev pm2-root nginx mariadb                           # active, cuatro veces
sudo -u sigev -H bash -lc 'pm2 jlist' | node -e "$LISTAR"                      # pm2-logrotate y sigev: online
ss -tlnH | awk '{print $4}' | grep -E ':3006$'                                 # solo 127.0.0.1:3006
for p in / /ingresar; do curl -s -o /dev/null -m 10 -w "$p %{http_code}\n" -H 'Host: vecinalciudadela.ar' "http://127.0.0.1:3006$p"; done   # 200 y 200
curl -sk -o /dev/null -m 10 -w 'por Nginx %{http_code}\n' --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/   # 200
curl -s -o /dev/null -m 10 -w 'cron sin secreto %{http_code}\n' -X POST -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/api/cron/accrual   # 401
curl -sk -o /dev/null -m 10 -w 'cron por Nginx %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/cron/accrual   # 404
sudo -u sigev cat /var/sigev/backups/LAST_OK                                   # la fecha del último backup completo
grep '\[backup\]' /var/log/sigev-backup.log | tail -n 3                        # [backup] OK
sudo -u sigev crontab -l | grep -c '^[^#].*/api/cron/'                         # 5
crontab -l | grep -c '/etc/sigev/backup.sh'                                    # 1
ls /var/backups/sigev-predeploy/ | tail -n 3                                   # los últimos backups previos
df -h /srv /var
sudo -u sigev -H du -sh /srv/sigev/app/.next/cache /var/sigev/uploads /var/sigev/recibos
```

Y en el panel, `/admin/salud` (superadmin): las cinco tareas y el backup sin alertas.

### 4.6 Cambiar el `.env`

Lo hace **Mariano**, en su propia terminal: los valores nunca pasan por el chat.

```bash
# En el servidor, como root (edita sigev). Lo corre Mariano.
sudo -u sigev -H nano /srv/sigev/app/.env
```

El valor se pega justo después del `=`. Se guarda con `Ctrl+O`, `Enter`, y se sale con `Ctrl+X`. Después:

```bash
# En el servidor, como root. No muestra ningún valor.
stat -c '%a %U %n' /srv/sigev/app/.env                                         # 600 sigev
sudo -u sigev -H grep -o '^[A-Z_][A-Z0-9_]*=' /srv/sigev/app/.env | sort | uniq -d   # nada: ninguna variable repetida
```

Y **siempre un despliegue** (4.1): `AUTH_URL` y `NEXT_PUBLIC_TURNSTILE_SITE_KEY` quedan escritas al compilar, y un reinicio de la app no alcanza.

Lo que `deploy.sh` exige del `.env` antes de cambiar nada:

| Variable | En el servidor | Qué exige `deploy.sh` |
|---|---|---|
| `UPLOADS_DIR` | `/var/sigev/uploads` | Ruta absoluta de una carpeta que existe y en la que `sigev` puede escribir |
| `RECEIPTS_DIR` | `/var/sigev/recibos` | Lo mismo |
| `BACKUP_DIR` | `/var/sigev/backups` | Ruta absoluta de una carpeta que existe y que `sigev` puede leer |

Si faltara una de las dos primeras, la app caería en silencio a `./uploads` o `./recibos` dentro de `/srv/sigev/app`, fuera del backup (`docs/10` §3). `deploy.sh` no crea ninguna carpeta: las tres existen desde la mudanza.

Tres comprobaciones que no muestran secretos:

```bash
# En el servidor, como root. Solo lee.
sudo -u sigev -H grep -n 'SEED_TEST_USERS\|SEED_ALLOW_TEST_USERS' /srv/sigev/app/.env   # nada, o a lo sumo SEED_TEST_USERS="false" (docs/10 §4.0)
sudo -u sigev -H grep -c '^ALLOW_LOCALHOST_BASE_URL=' /srv/sigev/app/.env               # 0
sudo -u sigev -H grep -c '^EMAIL_ALLOWLIST=' /srv/sigev/app/.env                        # 0 es lo esperado: los contadores de producción muestran que no bloquea nada desde al menos el 30/09/2026 (deducido de las corridas; el .env no se leyó). Si da 1, avisar a Mariano
```

`CRON_SECRET` no se cambia a mano: `/srv/sigev/.cron-header` tiene que decir el mismo valor, y rotarlo es una tarea aparte. Si `deploy.sh` termina diciendo que la sonda respondió 401, la cabecera y el `.env` dejaron de coincidir: avisar a Mariano.

### 4.7 Tareas programadas

Las cinco tareas están en el crontab del usuario `sigev` y llaman a la app por `127.0.0.1:3006`, con el secreto en `/srv/sigev/.cron-header`. Desde internet, `/api/cron/` no existe (Nginx contesta 404): ya no se pueden disparar desde la PC. El backup de las 04:00 no está ahí: es la única línea del crontab de root (4.8).

| Hora | Tarea | Cuándo actúa |
|---|---|---|
| 00:30 | `/api/cron/accrual` | El día 1 |
| 03:17 | `/api/cron/reconcile` | Todos los días |
| 07:30 | `/api/cron/digest` | Todos los días; sin novedades no envía |
| 08:05 | `/api/cron/applications` | Todos los días |
| 10:00 | `/api/cron/reminder` | El último día del mes |

#### Instalar o actualizar el crontab de `sigev`

Instalarlo reemplaza **todo** el crontab de `sigev` por `deploy/cron/sigev.crontab`. Primero se trae del último commit a una copia de root y se muestra la diferencia con el instalado:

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

Con el OK de Mariano sobre esa diferencia, se instala. A más de 30 minutos de cualquier tarea programada.

```bash
# En el servidor, como root. Instala el crontab de sigev (lo reemplaza entero).
( set -e
  N=/root/sigev-crontab-nuevo
  test -s "$N" || { echo "FRENAR: falta $N (volver a traerlo)"; exit 1; }
  [ "$(stat -c '%a %U' /srv/sigev/.cron-header)" = "600 sigev" ] || { echo "FRENAR: /srv/sigev/.cron-header tiene que ser 600 de sigev"; exit 1; }
  ( umask 077; sudo -u sigev crontab -l > /root/sigev-crontab.anterior 2>/dev/null || true )
  sudo -u sigev crontab - < "$N"
  rm "$N"
  sudo -u sigev crontab -l
)
```

Vuelta atrás: `sudo -u sigev crontab - < /root/sigev-crontab.anterior`.

El crontab de root no se toca en la operación normal: tiene una sola línea, la del backup. Cambiarla es un paso de root con el OK de Mariano, que se prepara aparte. Nunca se instala un archivo entero sobre el crontab de root sin compararlo antes con el instalado: otro sistema puede haber agregado líneas.

#### Probar la cabecera, sin correr nada

Con un parámetro que la app no acepta (`?force=no`), el devengo comprueba primero el secreto y después rechaza el parámetro, antes de mirar el calendario y de tocar la base. Sirve cualquier día.

```bash
# En el servidor, como root (los pedidos salen como sigev). No escribe nada.
sudo -u sigev -H curl -q -sS -m 60 -X POST -H 'Host: vecinalciudadela.ar' -H @/srv/sigev/.cron-header 'http://127.0.0.1:3006/api/cron/accrual?force=no' -w ' [%{http_code}]\n'   # {"error":"bad_force",...} [400]
sudo -u sigev -H curl -q -s -o /dev/null -m 10 -w 'sin cabecera %{http_code}\n' -X POST -H 'Host: vecinalciudadela.ar' 'http://127.0.0.1:3006/api/cron/accrual?force=no'   # 401
```

Un `[401]` en la primera quiere decir que la cabecera y `CRON_SECRET` del `.env` no coinciden. Un `503`, que falta `CRON_SECRET` en el `.env`.

#### Correr una tarea a mano

Como la correría el crontab, como `sigev` y dejando su log. Sirve para las tres tareas que actúan todos los días. **Ojo**: `reconcile` habla con Mercado Pago y registra los pagos que recupera, y `digest` manda el resumen de verdad si hubo novedades. **Con el OK de Mariano**: correr una tarea a mano no es un despliegue, y "Despliegue sin esperar a Mariano" no lo cubre.

```bash
# En el servidor, como root (corre como sigev). TAREA: reconcile, applications o digest.
( set -e
  TAREA=PEGAR_TAREA
  case "$TAREA" in
    reconcile|applications|digest) ;;
    *) echo "FRENAR: TAREA tiene que ser reconcile, applications o digest (para accrual y reminder están las dos escotillas)"; exit 1 ;;
  esac
  sudo -u sigev -H env TAREA="$TAREA" bash -c '{ date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header "http://127.0.0.1:3006/api/cron/$TAREA" --max-time 900 -w " [%{http_code}]\n"; } >> "/srv/sigev/logs/cron-$TAREA.log" 2>&1'
  sudo -u sigev -H tail -n 2 "/srv/sigev/logs/cron-$TAREA.log"
)
```

`[200]` es una corrida sin errores. `[207]` es que corrió entera pero algún paso falló: los motivos están en `errors` de la respuesta y en `/admin/salud`.

#### Las dos escotillas: el devengo y el recordatorio

`accrual` y `reminder` actúan un solo día del mes. Si esa corrida se perdió, `?force=1` la dispara cualquier día. **Actúan de verdad**: el devengo crea las cuotas del mes vencido y el recordatorio manda correos, salvo que ese correo esté pausado en Configuración → Avisos (nace pausado): entonces no manda ninguno, responde 200 con `sent: 0` y `paused` con los socios que habría avisado, y no escribe filas. **Solo con el OK de Mariano.** Volver a correrlos no duplica nada (`docs/11` Parte H explica qué esperar de cada uno).

```bash
# En el servidor, como root (corre como sigev). El devengo perdido.
sudo -u sigev -H bash -c '{ date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header "http://127.0.0.1:3006/api/cron/accrual?force=1" --max-time 900 -w " [%{http_code}]\n"; } >> /srv/sigev/logs/cron-accrual.log 2>&1'
sudo -u sigev -H tail -n 2 /srv/sigev/logs/cron-accrual.log                    # el resumen con "forced":true y [200]
```

Para devengar solo hasta un mes (el piso y el techo los valida la app: fuera de rango responde 400 con el rango):

```bash
# En el servidor, como root (corre como sigev). HASTA es el último mes a devengar, AAAA-MM.
( set -e
  HASTA=AAAA-MM
  case "$HASTA" in 20[0-9][0-9]-[01][0-9]) ;; *) echo "FRENAR: HASTA tiene que ser AAAA-MM"; exit 1 ;; esac
  sudo -u sigev -H env HASTA="$HASTA" bash -c '{ date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header "http://127.0.0.1:3006/api/cron/accrual?force=1&upTo=$HASTA" --max-time 900 -w " [%{http_code}]\n"; } >> /srv/sigev/logs/cron-accrual.log 2>&1'
  sudo -u sigev -H tail -n 2 /srv/sigev/logs/cron-accrual.log
)
```

```bash
# En el servidor, como root (corre como sigev). El recordatorio perdido. Manda correos.
sudo -u sigev -H bash -c '{ date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header "http://127.0.0.1:3006/api/cron/reminder?force=1" --max-time 900 -w " [%{http_code}]\n"; } >> /srv/sigev/logs/cron-reminder.log 2>&1'
sudo -u sigev -H tail -n 2 /srv/sigev/logs/cron-reminder.log                   # el resumen con "forced":true y [200]
```

`digest` no tiene escotilla: su ventana es el día anterior, y forzarlo sería volver a mandar el resumen de ayer.

### 4.8 Backups

Hay dos, y los dos los corre root desde copias suyas en `/etc/sigev` (regla de 1.2: root no ejecuta nada de `/srv/sigev`).

- **El nocturno**, `/etc/sigev/backup.sh`, a las 04:00 desde el crontab de root. Vuelca las bases `sigev`, `cbinfra` y `sir_database` y empaqueta `uploads` y `recibos`; cifra los cuatro archivos con gpg y la clave de `/root/.sigev_backup_pass`; los deja en `/var/sigev/backups` (30 días) y los sube a `gdrive:sigev-backups` con el rclone de root (30 días). Al terminar bien escribe el sello `/var/sigev/backups/LAST_OK`, que lee `/admin/salud`. Los volcados sin cifrar viven unos segundos en una carpeta privada de root (`.trabajo-*`) y nunca quedan en la carpeta. **Respalda también las bases de CB Infra y de sir**: cambiarlo es un cambio compartido, con el OK de Mariano. No tiene candado: dos corridas a la vez pisarían los mismos archivos.
- **El previo a cada despliegue**, `/etc/sigev/backup-predeploy.sh`: solo la base `sigev`, cifrada con la misma clave, en `/var/backups/sigev-predeploy/` (`700 root`). Comprueba que el volcado llega hasta el final y guarda los últimos 10. Nunca pisa uno que ya existe: su nombre lleva la hora y el minuto, y si ya hay uno de ese mismo minuto frena y pide esperar. No sube nada a Drive.

Si en una noche faltara `uploads` o `recibos`, el nocturno respalda y sube igual las tres bases, no arma el archivo de archivos, no escribe `LAST_OK` y termina con error: `/admin/salud` lo marca cuando pasan 26 horas sin un backup completo. Ninguno de los dos scripts crea carpetas en `/var/sigev`.

#### Instalar o actualizar las copias de `/etc/sigev`

Cuando cambia un script en el repo, primero se despliega (o se trae el código, 4.1), y después se traen las copias del último commit a una carpeta de root y se comparan con las instaladas:

```bash
# En el servidor, como root. Trae las copias y las compara con las instaladas (no instala).
( set -e
  N=/root/sigev-backup-nuevo
  rm -rf "$N"; install -d -m 700 "$N"
  for f in sigev-backup.sh sigev-backup-predeploy.sh; do
    sudo -u sigev -H git -C /srv/sigev/app show "HEAD:deploy/backup/$f" > "$N/$f.tmp"
    mv "$N/$f.tmp" "$N/$f"
  done
  diff /etc/sigev/backup.sh "$N/sigev-backup.sh" || true
  diff /etc/sigev/backup-predeploy.sh "$N/sigev-backup-predeploy.sh" || true
)
```

Se leen las dos copias (`cat /root/sigev-backup-nuevo/sigev-backup.sh` y `cat /root/sigev-backup-nuevo/sigev-backup-predeploy.sh`, que no tienen secretos) y se le muestran a Mariano con sus diferencias. Con su OK se instala exactamente lo que se leyó, lejos de las 04:00:

```bash
# En el servidor, como root. Instala las dos copias, guardando las anteriores.
( set -e
  N=/root/sigev-backup-nuevo
  for f in sigev-backup.sh sigev-backup-predeploy.sh; do
    [ -s "$N/$f" ] || { echo "FRENAR: falta $N/$f (volver a traerlos)"; exit 1; }
    bash -n "$N/$f" || { echo "FRENAR: $N/$f no pasa bash -n (no se instaló nada)"; exit 1; }
  done
  if pgrep -f '[/]etc/sigev/backup' >/dev/null; then echo "FRENAR: hay un backup corriendo"; exit 1; fi
  case "$(date +%H)" in 03|04) echo "FRENAR: muy cerca del backup de las 04:00"; exit 1 ;; esac
  A=/root/sigev-backup-anterior-$(date +%F-%H%M%S)
  install -d -m 700 "$A"
  cp -p /etc/sigev/backup.sh /etc/sigev/backup-predeploy.sh "$A/"
  install -o root -g root -m 700 "$N/sigev-backup.sh" /etc/sigev/backup.sh
  install -o root -g root -m 700 "$N/sigev-backup-predeploy.sh" /etc/sigev/backup-predeploy.sh
  rm -r "$N"
  ls -l /etc/sigev
  echo "Las anteriores quedaron en $A"
)
```

Vuelta atrás: `install -o root -g root -m 700 /root/sigev-backup-anterior-PEGAR_FECHA/backup.sh /etc/sigev/backup.sh`, y lo mismo con `backup-predeploy.sh`. La carpeta es la que nombró el bloque al terminar ("Las anteriores quedaron en …"). Después de cambiar el nocturno se corre una vez a mano, con sus comprobaciones (abajo): es la única forma de saber que el de las 04:00 va a andar.

#### Correr el nocturno a mano

Desprendido de la sesión, con su salida en un log de `/root` (no en `/var/log/sigev-backup.log`, que queda solo para las corridas de cada noche). El bloque frena si ya hay uno corriendo o si es entre las 03:00 y las 05:00.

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

```bash
# En el servidor, como root.
tail -n +1 -f "$(ls -t /root/sigev-backup-a-mano-*.log | head -n 1)"
```

Terminó cuando el log dice `[backup] OK` con la fecha (salió bien) o `[backup] FAILED at line` (salió mal). Después, las comprobaciones, que frenan solas:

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

#### Correr el previo a mano

Es el primer paso de todo despliegue (4.1). Suelto:

```bash
# En el servidor, como root.
/etc/sigev/backup-predeploy.sh
ls -l /var/backups/sigev-predeploy/
```

Tiene que terminar con `[backup-predeploy] OK` y la ruta del archivo. Si dice que el volcado no termina en `-- Dump completed`, ese archivo no cuenta como backup y no se despliega.

#### Restaurar la base

**Reemplaza la base `sigev` entera.** Solo con el OK de Mariano, y sabiendo qué se pierde: todo lo que entró después del backup elegido. La falla peligrosa no es escribir mal el nombre (un archivo que no existe frena el bloque) sino **elegir el backup equivocado**: uno viejo que sí existe se restaura sin chistar. Por eso primero se listan, después se comprueba el elegido, y recién al final se toca la base.

```bash
# En el servidor, como root. Solo lee. Los previos a cada despliegue y los de cada noche.
ls -l --time-style=long-iso /var/backups/sigev-predeploy/
ls -l --time-style=long-iso /var/sigev/backups/ | grep ' sigev-' | tail -n 7
```

```bash
# En el servidor, como root. Solo lee. F se copia tal cual del listado de arriba, con su carpeta.
( set -e -o pipefail
  F=/var/backups/sigev-predeploy/PEGAR_ARCHIVO
  test -s "$F" || { echo "FRENAR: no existe $F"; exit 1; }
  case "${F##*/}" in sigev-*.sql.gz.gpg) ;; *) echo "FRENAR: $F no es un backup de la base sigev (su nombre tiene que empezar con sigev-)"; exit 1 ;; esac
  ls -l --time-style=long-iso "$F"
  gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file /root/.sigev_backup_pass "$F" | gunzip | tail -n 1
)
```

La última línea tiene que decir `-- Dump completed on` con la fecha y la hora del backup que se quiere restaurar. Si no descifra, si no dice eso o si la fecha no es la esperada, se frena acá: todavía no se tocó nada.

**Solo backups de la base `sigev`.** En `/var/sigev/backups` están también los volcados de `cbinfra` y de `sir_database`: cargar uno de esos sobre la base `sigev` no da ningún error, le agrega tablas ajenas y reemplaza las que se llamen igual. Por eso los dos bloques frenan si el nombre del archivo no empieza con `sigev-`. (Los backups previos de antes de la mudanza, `/root/backup-pre-deploy-*`, tampoco pasan esa guarda: si hiciera falta uno, se consulta.)

Con el OK de Mariano, el bloque que restaura. Vuelve a comprobar el archivo, lo copia aparte, guarda el estado de ahora con el backup previo, detiene la app, carga la copia y la borra, borra la caché de datos y arranca la app. La copia hace falta porque el backup previo conserva los últimos 10: si el elegido es el más viejo de ellos, el previo lo borra, y la carga se cortaría con la app ya detenida. Tarda segundos. Se corre a más de 30 minutos de una tarea programada: mientras dura, la app está detenida y una tarea que caiga en ese rato falla.

```bash
# En el servidor, como root. REEMPLAZA la base sigev. F es el mismo archivo del bloque anterior.
( set -e -o pipefail
  F=/var/backups/sigev-predeploy/PEGAR_ARCHIVO
  if pgrep -f '[d]eploy/scripts/deploy.sh' >/dev/null; then echo "FRENAR: hay un despliegue en curso: volvería a arrancar la app a mitad de la carga (no se tocó nada)"; exit 1; fi
  if pgrep -f '[/]etc/sigev/backup' >/dev/null; then echo "FRENAR: hay un backup corriendo (no se tocó nada)"; exit 1; fi
  test -s "$F" || { echo "FRENAR: no existe $F"; exit 1; }
  case "${F##*/}" in sigev-*.sql.gz.gpg) ;; *) echo "FRENAR: $F no es un backup de la base sigev (no se tocó nada)"; exit 1 ;; esac
  FINAL=$(gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file /root/.sigev_backup_pass "$F" | gunzip | tail -n 1)
  case "$FINAL" in
    "-- Dump completed"*) echo "$FINAL" ;;
    *) echo "FRENAR: $F no es un volcado completo (no se tocó nada)"; exit 1 ;;
  esac
  # Se carga una copia: el backup previo de abajo conserva los últimos 10 y puede borrar el elegido.
  R=$(umask 077; mktemp /root/sigev-a-restaurar-XXXXXX.sql.gz.gpg)
  cp -- "$F" "$R"
  echo "Copia para cargar: $R"
  /etc/sigev/backup-predeploy.sh
  sudo -u sigev -H bash -lc 'pm2 stop sigev'
  gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file /root/.sigev_backup_pass "$R" | gunzip | mysql sigev
  rm -f -- "$R"
  sudo -u sigev -H rm -rf /srv/sigev/app/.next/cache/fetch-cache
  sudo -u sigev -H bash -lc 'cd /srv/sigev/app && pm2 start deploy/ecosystem.config.cjs && pm2 save'
  for i in $(seq 1 30); do
    curl -fs -o /dev/null -m 5 -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/ && break
    sleep 2
  done
  curl -s -o /dev/null -m 10 -w 'GET / %{http_code}\n' -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/
)
```

El bloque frena antes de tocar la base si el archivo no es un volcado completo, si no se pudo copiar, si el backup previo falla (también si ya hay uno de este mismo minuto: no lo pisa) o si la app no se pudo detener.

**La copia, `R`.** Es `/root/sigev-a-restaurar-XXXXXX.sql.gz.gpg` (cifrada como el original y legible solo por root; la ruta exacta sale en la línea `Copia para cargar:`), y el bloque la borra apenas termina bien la carga. **Si el bloque se corta después de copiarla, `R` queda en `/root`, a propósito**: puede ser la única copia que queda del backup elegido, porque el backup previo del propio bloque pudo haber borrado `F` al conservar los últimos 10. Para volver a intentar con ese mismo backup se pega la ruta de `R` en `F` (su nombre empieza con `sigev-` y pasa la guarda). Cuando la base quedó bien y ya no hace falta, se borra con `rm -f --` y esa ruta.

**Si se cortó después de detener la app** (por ejemplo, el volcado dio un error a mitad de la carga), la app queda detenida a propósito: la base puede haber quedado a medio cargar, y **no se arranca la app contra una base así**. El estado de antes está en el backup que el propio bloque sacó al empezar (la línea `[backup-predeploy] OK` de su salida, con la ruta): se avisa a Mariano y, con su OK, se vuelve a correr el bloque con ese archivo en `F`. Si esa carga termina bien, el bloque arranca la app solo. Arrancarla a mano (`sudo -u sigev -H bash -lc 'cd /srv/sigev/app && pm2 start deploy/ecosystem.config.cjs && pm2 save'`) queda para cuando se sabe que la base está entera.

Lo que restaurar la base **no** hace:

- No borra las tablas que se crearon después del backup. Si entre el backup y ahora se aplicó una migración que crea tablas, esas tablas quedan, la lista de migraciones aplicadas vuelve a la del backup, y el próximo `migrate deploy` falla al querer crearlas de nuevo: se consulta antes de volver a desplegar.
- No vuelve atrás el código (4.2) ni los archivos subidos (abajo).

El rearmado de la base desde cero es otra cosa: es historia, y está en `docs/10` §4.2.

#### Restaurar archivos

Los archivos de `uploads` y `recibos` de cada noche están en `/var/sigev/backups/files-<fecha>.tar.gz.gpg`. Se abren en una carpeta de root, sin pisar nada:

```bash
# En el servidor, como root. Abre el archivo de un día en una carpeta de root. DIA es la fecha del backup.
( set -e -o pipefail
  DIA=AAAA-MM-DD
  F=/var/sigev/backups/files-$DIA.tar.gz.gpg
  D=/root/sigev-restaurar-$DIA
  test -s "$F" || { echo "FRENAR: no existe $F"; exit 1; }
  if [ -e "$D" ]; then echo "FRENAR: ya existe $D"; exit 1; fi
  install -d -m 700 "$D"
  gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file /root/.sigev_backup_pass "$F" | tar -xzf - -C "$D"
  find "$D" -type f | wc -l
  du -sh "$D/uploads" "$D/recibos"
)
```

**Esa carpeta tiene DNIs sin cifrar.** Se usa y se borra en la misma sesión. Para volver a poner un archivo o una carpeta en su lugar, con el OK de Mariano: lo escribe `sigev` (un archivo escrito por root quedaría de root y la app no podría cambiarlo), y no pisa lo que ya existe.

```bash
# En el servidor, como root (escribe sigev). RUTA es relativa y empieza con uploads/ o recibos/.
( set -e -o pipefail
  DIA=AAAA-MM-DD
  RUTA=uploads/PEGAR_RUTA
  D=/root/sigev-restaurar-$DIA
  case "$RUTA" in *..*) echo "FRENAR: RUTA no puede tener .."; exit 1 ;; esac
  case "$RUTA" in uploads/?*|recibos/?*) ;; *) echo "FRENAR: RUTA tiene que empezar con uploads/ o recibos/"; exit 1 ;; esac
  test -e "$D/$RUTA" || { echo "FRENAR: no existe $D/$RUTA"; exit 1; }
  tar -C "$D" -cf - "$RUTA" | sudo -u sigev tar -C /var/sigev --skip-old-files -xf -
  sudo -u sigev ls -ld "/var/sigev/$RUTA"
)
```

Al terminar:

```bash
# En el servidor, como root. Borra la carpeta con los archivos sin cifrar.
( set -e
  DIA=AAAA-MM-DD
  D=/root/sigev-restaurar-$DIA
  case "$D" in /root/sigev-restaurar-20[0-9][0-9]-[01][0-9]-[0-3][0-9]) ;; *) echo "FRENAR: DIA tiene que ser una fecha AAAA-MM-DD"; exit 1 ;; esac
  rm -rf "$D"
  if [ -e "$D" ]; then echo "FRENAR: sigue existiendo $D"; else echo "ya no existe $D"; fi
)
```

Si lo que falta es el propio servidor, los mismos cuatro archivos de cada día están en Drive:

```bash
# En el servidor, como root. Baja de Drive los archivos de un día a una carpeta de root.
( set -e
  DIA=AAAA-MM-DD
  D=/root/sigev-de-drive-$DIA
  case "$DIA" in 20[0-9][0-9]-[01][0-9]-[0-3][0-9]) ;; *) echo "FRENAR: DIA tiene que ser una fecha AAAA-MM-DD"; exit 1 ;; esac
  if [ -e "$D" ]; then echo "FRENAR: ya existe $D"; exit 1; fi
  install -d -m 700 "$D"
  rclone copy gdrive:sigev-backups "$D" --include "*-$DIA*.gpg"
  ls -l "$D"
)
```

Sin el archivo de la clave (`/root/.sigev_backup_pass`) los backups no se pueden abrir: Mariano la guarda también en su gestor de contraseñas.

### 4.9 Nginx propio

SIGeV tiene un solo archivo: `/etc/nginx/sites-available/vecinalciudadela.ar`, copia de `deploy/nginx/vecinalciudadela.ar.conf`. Nunca se toca el de otro sitio ni `nginx.conf`, y nunca se usa `certbot --nginx`. Una recarga de Nginx es para todos los sitios del servidor: por eso cada paso comprueba antes. Las condiciones para que este cambio salga sin esperar a Mariano están en `docs/proceso-de-trabajo.md`.

Primero, una copia de toda la configuración y las comprobaciones previas. La copia se crea legible solo por root: adentro va todo `/etc/nginx`, también un archivo con un secreto de otro sistema.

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

`nginx -t` tiene que decir `test is successful`, y en la salida del `grep` tiene que haber líneas con `http2` de otros sitios (HTTP/2 es del puerto 443 entero, no de cada sitio).

Después se trae el archivo del último commit a una copia de root y se muestra la diferencia con el instalado:

```bash
# En el servidor, como root. El archivo de Nginx: lo trae y lo compara (no instala).
( set -e
  sudo -u sigev -H git -C /srv/sigev/app show HEAD:deploy/nginx/vecinalciudadela.ar.conf > /root/sigev-vecinalciudadela.ar.conf.tmp
  test -s /root/sigev-vecinalciudadela.ar.conf.tmp
  mv /root/sigev-vecinalciudadela.ar.conf.tmp /root/sigev-vecinalciudadela.ar.conf
  diff /etc/nginx/sites-available/vecinalciudadela.ar /root/sigev-vecinalciudadela.ar.conf || true
)
```

Si la diferencia es la esperada, se instala guardando la anterior con fecha y hora. Si `nginx -t` ya falla antes, no toca nada; si la nueva ya está instalada, no hace nada; si la nueva no pasa, vuelve sola a la anterior. No recarga.

```bash
# En el servidor, como root.
( set -e
  test -s /root/sigev-vecinalciudadela.ar.conf || { echo "FRENAR: falta /root/sigev-vecinalciudadela.ar.conf (volver a traerla)"; exit 1; }
  nginx -t || { echo "FRENAR: nginx -t ya falla antes de cambiar nada (no se tocó nada): avisar"; exit 1; }
  if cmp -s /root/sigev-vecinalciudadela.ar.conf /etc/nginx/sites-available/vecinalciudadela.ar; then echo "La nueva ya está instalada: no se hace nada. Si no se recargó, falta recargar."; exit 0; fi
  A=/root/sigev-vecinalciudadela.ar.conf.anterior-$(date +%F-%H%M%S)
  cp /etc/nginx/sites-available/vecinalciudadela.ar "$A"
  install -o root -g root -m 644 /root/sigev-vecinalciudadela.ar.conf /etc/nginx/sites-available/vecinalciudadela.ar
  if nginx -t; then
    echo "OK: la nueva pasa nginx -t. La anterior quedó en $A. Falta recargar."
  else
    install -o root -g root -m 644 "$A" /etc/nginx/sites-available/vecinalciudadela.ar
    nginx -t || echo "FRENAR YA: tampoco pasa con la anterior: avisar enseguida"
    echo "FRENAR: la nueva no pasa nginx -t y volvió la anterior ($A). No se recargó nada: avisar."
    exit 1
  fi
)
```

Si terminó en `OK`, se recarga. Antes, la guarda: lo único que cambió en `/etc/nginx` desde la última recarga tiene que ser el archivo de SIGeV. Si otra sesión dejó un cambio instalado sin recargar, esta recarga lo pondría en marcha.

```bash
# En el servidor, como root.
( set -e
  nginx -t
  W=$(ps -eo pid=,args= | awk '/nginx: worker process/ && !/shutting down/ && !/awk/ {print $1; exit}')
  T=$(ps -o lstart= -p "$W" 2>/dev/null || true)
  [ -n "$T" ] || { echo "FRENAR: la guarda de cambios sin recargar no sirvió (no encontró el trabajador de Nginx): comparar a ojo"; exit 1; }
  P=$(find /etc/nginx \( -type f -o -type l \) -newermt "$T" -print)
  printf '%s\n' "$P"
  [ "$P" = /etc/nginx/sites-available/vecinalciudadela.ar ] || { echo "FRENAR: en /etc/nginx hay otros cambios sin recargar, o falta el de SIGeV: avisar"; exit 1; }
  systemctl reload nginx
)
```

La comparación a ojo, si la guarda no sirve: la hora de la última recarga se mira en `journalctl -u nginx -n 20 --no-pager`, y se corre `find /etc/nginx \( -type f -o -type l \) -newermt '<fecha y hora de la última recarga>' -print`, que tiene que listar solo el archivo de SIGeV. Recién entonces, `nginx -t && systemctl reload nginx`. Lo que la guarda no ve: un enlace quitado de `sites-enabled` sin recargar (no deja ningún archivo más nuevo).

Después se comprueba, y se saca la foto de después: los demás sitios tienen que responder igual que en la de antes.

```bash
# En el servidor, como root. Solo lee.
curl -sk -o /dev/null -m 10 -w 'raíz %{http_code}\n' --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/                                   # 200
curl -sk -o /dev/null -m 10 -w 'cron por Nginx %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/cron/accrual   # 404
curl -sk -o /dev/null -m 10 -w 'webhook %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/webhooks/mp          # 400: sin topic= no se audita ni se escribe nada
```

Vuelta atrás después de recargar (`ls -t /root/sigev-vecinalciudadela.ar.conf.anterior-*` las lista, la más nueva primero):

```bash
# En el servidor, como root. Vuelve a la anterior más nueva.
( set -e
  A=$(ls -t /root/sigev-vecinalciudadela.ar.conf.anterior-* | head -n 1)
  test -s "$A" || { echo "FRENAR: no hay una anterior guardada"; exit 1; }
  W=$(ps -eo pid=,args= | awk '/nginx: worker process/ && !/shutting down/ && !/awk/ {print $1; exit}')
  T=$(ps -o lstart= -p "$W" 2>/dev/null || true)
  [ -n "$T" ] || { echo "FRENAR: la guarda de cambios sin recargar no sirvió (no encontró el trabajador de Nginx): comparar a ojo, como arriba (no se tocó nada)"; exit 1; }
  P=$(find /etc/nginx \( -type f -o -type l \) -newermt "$T" -print)
  [ -z "$P" ] || [ "$P" = /etc/nginx/sites-available/vecinalciudadela.ar ] || { echo "FRENAR: en /etc/nginx hay cambios de otros sin recargar (no se tocó nada): avisar"; printf '%s\n' "$P"; exit 1; }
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

Las copias `/root/nginx-antes-sigev-*.tgz` guardan todo `/etc/nginx`: sirven para comparar o para recuperar un archivo puntual, nunca para restaurar todo `/etc/nginx` (pisaría los cambios que otros sitios hayan hecho después). Se borran cuando ya no hacen falta.

### 4.10 Correr un script del repo

Siempre como `sigev` y desde la carpeta de la app; **root nunca los corre** (regla de 1.2). Los scripts leen el `.env` y escriben desde esa carpeta (por ejemplo `padron-import-report.txt`, o en `UPLOADS_DIR`).

```bash
# En el servidor, como root (corre como sigev, desde la carpeta de la app). NOMBRE es el archivo de scripts/, sin la extensión.
( set -e
  NOMBRE=PEGAR_NOMBRE
  sudo -u sigev -H test -f "/srv/sigev/app/scripts/$NOMBRE.ts" || { echo "FRENAR: no existe scripts/$NOMBRE.ts en el servidor"; exit 1; }
  sudo -u sigev -H env NOMBRE="$NOMBRE" bash -lc 'cd /srv/sigev/app && npx tsx "scripts/$NOMBRE.ts"'
)
```

Un script que escribe en la base va **con el OK de Mariano** y lleva antes el backup previo (`/etc/sigev/backup-predeploy.sh`). Si la salida nombra socios, se lee en el servidor: al chat van cantidades, estados e ids.

El que sigue pendiente desde el Módulo 6 es `scripts/fix-withdrawal-reasons.ts` (manual T3, §10.6). Primero en seco, que no cambia nada:

```bash
# En el servidor, como root (corre como sigev). En seco: informa y no cambia nada.
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/fix-withdrawal-reasons.ts'
```

Con el informe leído y el OK de Mariano, se aplica:

```bash
# En el servidor, como root. Backup previo, y después aplica (corre como sigev).
( set -e
  /etc/sigev/backup-predeploy.sh
  sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/fix-withdrawal-reasons.ts --apply'
)
```

Las consultas a la base se hacen como root, con `mysql sigev -e '...'`: el usuario `sigev` del sistema no entra a `mysql` sin contraseña. Solo lecturas: en la base de producción no se escribe a mano. El estado de las migraciones se mira como `sigev`:

```bash
# En el servidor, como root (corre como sigev). Solo lee.
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx prisma migrate status'
```

### 4.11 Lo que nunca se hace

- **PM2**: `pm2 kill`, `pm2 delete all`, `pm2 stop all`, `pm2 update`, `pm2 unstartup` sin `-u sigev`, ni ningún `pm2` como root que cambie algo. El PM2 de root es de CB Infra, Hydro y sir. `pm2 env` y `pm2 jlist` crudo muestran secretos.
- **Más de una instancia** de la app, o `instances` distinto de 1.
- **Root ejecutando o abriendo archivos de `/srv/sigev`**, o compilando ahí.
- **Copiar un `.next`** compilado en otra máquina.
- **Nginx**: reiniciarlo (`systemctl restart nginx`; se recarga con `systemctl reload nginx`), recargar sin `nginx -t` OK, tocar el archivo de otro sitio, `certbot --nginx`.
- **La base**: `prisma db push`; escribir a mano en producción; un `DELETE` o un `UPDATE` con un dato a completar adentro de un bloque copiable; restaurar un backup sin haber comprobado cuál es.
- **Un backup sin verificar**: un `.gpg` que no descifra, o cuyo volcado no termina en `-- Dump completed`, no es un backup.
- **Dos backups nocturnos a la vez**, o uno a mano entre las 03:00 y las 05:00.
- **Docker**: `docker system prune`, `docker volume prune` (son de otros sistemas). El usuario `sigev` nunca entra al grupo `docker`.
- **Secretos en pantalla**: `cat` del `.env`, de `/srv/sigev/.cron-header` o de `/root/.sigev_backup_pass`.
- **Probar un cobro en producción.**
- **Tocar lo ajeno**: el crontab de root (salvo su única línea, con OK de Mariano), `/root/.config/rclone`, ufw, SSH, las bases `cbinfra` y `sir_database`, reiniciar el servidor.
