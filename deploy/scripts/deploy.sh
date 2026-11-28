#!/usr/bin/env bash
# Despliegue de SIGeV en el VPS. Lo corre el usuario sigev (nunca root):
#
#   sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh
#
# En el servidor se corre desprendido de la sesión, con nohup y la salida en un
# log de /root (docs/infra/runbook.md, "Desplegar"): así un corte de luz o de
# la sesión SSH no lo deja a la mitad.
#
# Revisa el .env (UPLOADS_DIR, RECEIPTS_DIR y BACKUP_DIR), trae el código
# (git pull --ff-only), instala dependencias, aplica las migraciones, corre la
# semilla, compila CON el .env del servidor, recarga la app en el PM2 de sigev
# y comprueba que responde. Si un paso falla, se detiene ahí.
#
# Vuelta atrás: `git checkout <commit>` y correr este script; con el HEAD
# separado no hace git pull (docs/infra/runbook.md, "Volver atrás").
#
# Por qué se compila acá y no en otra máquina: AUTH_URL y
# NEXT_PUBLIC_TURNSTILE_SITE_KEY quedan escritas al compilar. Por eso, después
# de cambiar el .env, hay que volver a correr este script.
#
# Mientras compila (uno a tres minutos) la app vieja sigue en PM2, pero ya sin
# sus archivos: el sitio puede dar errores hasta que termina. Desplegar en un
# horario tranquilo.

# Todo va dentro de funciones (main y las que usa, definidas antes): bash lee
# el script de a pedazos, y git pull puede reemplazar este archivo mientras
# corre. Una función se lee entera antes de ejecutarse.

# El valor de una variable del .env de la carpeta actual, leído sin ejecutar el
# archivo y como lo lee la app (las reglas de dotenv): vale la última línea de
# esa variable; sin comillas, el valor termina en el primer # y se le sacan los
# espacios de los costados; entre comillas, se le sacan las comillas; y no
# cuenta el fin de línea de Windows. Nunca se muestra en pantalla.
leer_env() {
  sed -n "s/^$1=//p" .env | tail -n 1 | sed -e 's/\r$//' -e 's/[[:space:]]*#.*$//' -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}

# Las tres carpetas del .env, antes de cambiar nada. Es la guarda contra la
# caída silenciosa a ./uploads y ./recibos dentro de la app (docs/10 §3): ahí
# los archivos quedan fuera del backup y la app deja de ver los que ya había.
# - UPLOADS_DIR y RECEIPTS_DIR: rutas absolutas de carpetas que existen y en
#   las que este usuario puede escribir (en el servidor, /var/sigev/uploads y
#   /var/sigev/recibos).
# - BACKUP_DIR: ruta absoluta de una carpeta que este usuario puede leer (en el
#   servidor, /var/sigev/backups: de ahí lee /admin/salud el sello LAST_OK).
# Los mensajes nombran la variable y nunca su valor.
revisar_env() {
  local variable valor
  for variable in UPLOADS_DIR RECEIPTS_DIR BACKUP_DIR; do
    valor=$(leer_env "$variable")
    case "$valor" in
      /?*) ;;
      "")
        echo "deploy.sh: falta $variable en .env (docs/infra/runbook.md, \"Cambiar el .env\"). No se cambió nada." >&2
        exit 1
        ;;
      *)
        echo "deploy.sh: $variable en .env tiene que ser una ruta absoluta, fuera de la app (docs/infra/runbook.md, \"Cambiar el .env\"). No se cambió nada." >&2
        exit 1
        ;;
    esac
    if [ ! -d "$valor" ]; then
      echo "deploy.sh: la carpeta de $variable (.env) no existe o no es una carpeta. No se crea: docs/infra/runbook.md, \"Cambiar el .env\". No se cambió nada." >&2
      exit 1
    fi
    if [ "$variable" = BACKUP_DIR ]; then
      if ! { [ -r "$valor" ] && [ -x "$valor" ]; }; then
        echo "deploy.sh: $(id -un) no puede leer la carpeta de $variable (.env). No se cambió nada." >&2
        exit 1
      fi
    elif ! { [ -w "$valor" ] && [ -x "$valor" ]; }; then
      echo "deploy.sh: $(id -un) no puede escribir en la carpeta de $variable (.env). No se cambió nada." >&2
      exit 1
    fi
  done
}

# El código HTTP de un pedido a la app por 127.0.0.1:3006, con el Host del
# sitio (000 si no contestó). Con tiempo máximo: una app colgada no deja el
# script esperando. -q: sin ~/.curlrc.
#   codigo_http <MÉTODO> <ruta> [más opciones de curl]
codigo_http() {
  local metodo=$1 ruta=$2
  shift 2
  curl -q -s -o /dev/null --max-time 10 -w '%{http_code}' -X "$metodo" -H 'Host: vecinalciudadela.ar' "$@" "http://127.0.0.1:3006$ruta" || true
}

# Frena el despliegue si un pedido no responde el código esperado.
#   exigir <código> <qué significa otro código> <MÉTODO> <ruta> [más opciones de curl]
exigir() {
  local esperado=$1 pista=$2
  shift 2
  local obtenido
  obtenido=$(codigo_http "$@")
  if [ "$obtenido" != "$esperado" ]; then
    echo "deploy.sh: $1 $2 respondió $obtenido y tenía que responder $esperado. $pista" >&2
    exit 1
  fi
  echo "$1 $2 $obtenido"
}

main() {
  set -euo pipefail

  local app_dir
  app_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  cd "$app_dir"

  if [ "$(id -un)" != sigev ]; then
    echo "deploy.sh: correr como sigev: sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh" >&2
    exit 1
  fi
  # El HOME de sigev aunque falte el -H de sudo: de él salen la clave de GitHub
  # (~/.ssh), el PM2 de sigev (~/.pm2) y la cabecera de las tareas.
  HOME="$(getent passwd sigev | cut -d: -f6)"
  export HOME

  local comando
  for comando in git node npm npx pm2 curl flock ss; do
    command -v "$comando" >/dev/null || { echo "deploy.sh: falta '$comando' en el PATH" >&2; exit 1; }
  done
  node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)' ||
    { echo "deploy.sh: hace falta Node 22.13 o más (hay $(node -v))" >&2; exit 1; }

  [ -f .env ] || { echo "deploy.sh: falta $app_dir/.env (ver docs/infra/runbook.md)" >&2; exit 1; }

  # Un despliegue a la vez.
  exec 9>"$HOME/.deploy.lock"
  flock -n 9 || { echo "deploy.sh: ya hay un despliegue en curso" >&2; exit 1; }

  # Sin telemetría de Next ni avisos de Prisma hacia afuera.
  export NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1
  # Con un NODE_ENV=production heredado, npm ci no instala las devDependencies, y prisma generate y la semilla fallan con node_modules ya reemplazado.
  unset NODE_ENV

  revisar_env

  echo "==> Código"
  if git symbolic-ref -q HEAD >/dev/null; then
    git pull --ff-only
  else
    echo "HEAD separado (vuelta atrás): no se hace git pull."
  fi
  git log -1 --format='Desplegando %h %s (%ci)'

  echo "==> Dependencias"
  # OJO: sin --omit=dev y sin NODE_ENV=production. Las devDependencies hacen
  # falta en el servidor: el `postinstall` corre `prisma generate` (el CLI
  # `prisma` y `dotenv` son devDependencies) y `prisma db seed` corre con `tsx`
  # (también devDependency). Podarlas rompe el despliegue.
  npm ci --no-audit --no-fund

  echo "==> Base de datos"
  npx prisma migrate deploy
  # La semilla SÍ corre en cada despliegue, y tiene que correr acá: es
  # idempotente (todos sus upsert llevan `update: {}`, nunca pisan lo que el
  # superadmin editó desde el panel) y es lo único que crea las claves de
  # `configuration` que estrena cada módulo. Sin este paso, una clave nueva
  # -por ejemplo `terms_text` y `privacy_consent_text` del M3- simplemente no
  # existe en el servidor, y el panel le muestra al operador un formulario
  # vacío donde docs/10 le dice que revise los textos legales.
  #
  # Va ANTES de compilar a propósito: /asociate se prerenderiza leyendo esos
  # textos.
  #
  # NODE_ENV=production SOLO en esta línea (no exportada: el `npm ci` de arriba
  # tiene que seguir instalando las devDependencies). Es cinturón y tirantes:
  # la guarda real de las cuentas de prueba es el opt-in explícito
  # SEED_ALLOW_TEST_USERS (ver prisma/seed-guard.ts), que ya falla cerrado sin
  # esta variable; con NODE_ENV=production además la semilla ROMPE el
  # despliegue si alguien activara el opt-in en el .env del servidor, en vez de
  # crear un admin con contraseña conocida.
  NODE_ENV=production npx prisma db seed

  echo "==> Compilación"
  # La caché de datos (unstable_cache: configuración pública, noticias y
  # actividades) sobrevive a `next build`, que borra .next salvo la carpeta
  # cache, y no tiene vencimiento. Se borra para que las páginas se armen
  # leyendo la base; la app la vuelve a llenar sola.
  rm -rf .next/cache/fetch-cache
  npm run build

  echo "==> PM2"
  # El PM2 de sigev: este script nunca corre como root.
  pm2 startOrReload deploy/ecosystem.config.cjs --update-env
  pm2 save

  echo "==> Verificación"
  local intento
  for intento in $(seq 1 30); do
    curl -q -fs -o /dev/null -m 5 -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/ && break
    [ "$intento" = 30 ] || sleep 2
  done
  exigir 200 "La app no contesta bien: sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 50 --nostream'." GET /
  exigir 200 "La app no contesta bien: sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 50 --nostream'." GET /ingresar
  # Sin secreto, la guarda de las tareas programadas contesta 401.
  exigir 401 "Un 503 quiere decir que falta CRON_SECRET en el .env." POST /api/cron/accrual
  # La cabecera de las tareas y el CRON_SECRET del .env tienen que coincidir.
  # Es una sonda: con un parámetro que la app no acepta, comprueba el secreto y
  # responde 400 sin correr nada, ningún día (src/app/api/cron/accrual/route.ts).
  if [ -f "$HOME/.cron-header" ]; then
    exigir 400 "Un 401 quiere decir que $HOME/.cron-header y CRON_SECRET del .env no coinciden (docs/infra/runbook.md, \"Tareas programadas\")." POST '/api/cron/accrual?force=no' -H @"$HOME/.cron-header"
  else
    echo "No existe $HOME/.cron-header: no se prueba la cabecera de las tareas programadas."
  fi
  # Solo en 127.0.0.1: desde afuera se llega por Nginx.
  local escucha
  escucha=$(ss -tlnH | awk '{print $4}' | grep -E ':3006$' | sort -u | tr '\n' ' ' || true)
  if [ "$escucha" != "127.0.0.1:3006 " ]; then
    echo "deploy.sh: el 3006 tiene que escuchar solo en 127.0.0.1 y escucha en: ${escucha:-nada}" >&2
    exit 1
  fi
  echo "Escucha en 127.0.0.1:3006"
  echo "Listo: $(git rev-parse --short HEAD) desplegado; /, /ingresar y la guarda de las tareas programadas responden."
}

main "$@"
exit
