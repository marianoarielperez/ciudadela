#!/usr/bin/env bash
# Backup nocturno: dumps de MariaDB + uploads y recibos, cifrado GPG, subida a
# Drive. Respalda TAMBIÉN cbinfra y sir_database (docs/09: el VPS no tiene
# ningún otro backup de esas bases).
#
# Dónde vive y quién lo corre: en el servidor corre la COPIA de root
# /etc/sigev/backup.sh, desde la única línea del crontab de root:
#   0 4 * * * /etc/sigev/backup.sh >> /var/log/sigev-backup.log 2>&1
# Nunca se ejecuta desde /srv/sigev: lo que está ahí lo puede cambiar el usuario
# sigev, y root no ejecuta archivos que sigev puede modificar. La copia se
# instala y se actualiza con los bloques de docs/infra/runbook.md ("Backups").
#
# Variables de entorno, solo para probarlo fuera del servidor
# (tests/deploy-files.test.ts). La línea del crontab no define ninguna: en el
# servidor corre siempre con los valores por defecto.
#   SIGEV_BACKUP_WORK       carpeta de trabajo       (/var/sigev/backups)
#   SIGEV_BACKUP_PASS_FILE  archivo de la clave      (/root/.sigev_backup_pass)
#   SIGEV_BACKUP_DATA       de donde salen uploads y recibos  (/var/sigev)
#   SIGEV_BACKUP_REMOTE     remoto de rclone         (gdrive:sigev-backups)
# Las tres rutas, sin definir o vacías, valen la de siempre. El remoto es
# distinto: sin definir vale el de siempre, y definido VACÍO quiere decir "sin
# remoto": no sube ni borra nada en Drive.
#
# No tiene candado: dos corridas a la vez pisarían los mismos archivos. A mano
# se corre lejos de las 04:00 (docs/infra/runbook.md, "Backups").
set -euo pipefail
# Todo lo que este script crea nace legible solo por root.
umask 077
# Sin esto, un fallo a mitad de camino sale mudo salvo por el exit code: el log
# del cron no dice en qué paso se cortó. Con errtrace el aviso vale también
# para lo que falla adentro de una función.
set -o errtrace
trap 'echo "[backup] FAILED at line $LINENO" >&2' ERR

STAMP=$(date +%F)
WORK=${SIGEV_BACKUP_WORK:-/var/sigev/backups}
PASS_FILE=${SIGEV_BACKUP_PASS_FILE:-/root/.sigev_backup_pass}
DATA=${SIGEV_BACKUP_DATA:-/var/sigev}
REMOTE=${SIGEV_BACKUP_REMOTE-gdrive:sigev-backups}
RETENTION_DAYS=30

# Corta con un mensaje y con la misma línea que deja el trap de error.
cortar() {
  echo "[backup] $1" >&2
  echo "[backup] FAILED at line ${BASH_LINENO[0]}" >&2
  exit 1
}

# Este script no crea ninguna carpeta. Como root, y con el umask de arriba, una
# carpeta de trabajo nueva quedaría en 700 y /admin/salud no podría leer el
# sello; y `uploads` o `recibos` quedarían de root, y la app perdería la
# escritura. Si falta la de trabajo, falla acá y no la crea.
[ -d "$WORK" ] || cortar "no existe la carpeta de trabajo $WORK. No se crea: tiene que ser root:sigev 750 (docs/infra/runbook.md)."

# Restos de una corrida cortada.
rm -rf "$WORK"/.trabajo-*

# Los volcados en claro se escriben y se cifran en una carpeta privada (700,
# de root), que se borra siempre al salir. La carpeta de trabajo es legible por
# el grupo sigev (para el sello), y ahí solo pueden quedar los .gpg.
TMP=$(mktemp -d "$WORK/.trabajo-XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# Cifra un archivo de la carpeta privada y deja solo el .gpg, en la de trabajo.
# El mv reemplaza al del mismo día si ya había uno: queda en 600 aunque el
# anterior tuviera otros permisos.
cifrar() {
  gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-file "$PASS_FILE" "$TMP/$1"
  rm "$TMP/$1"
  mv "$TMP/$1.gpg" "$WORK/$1.gpg"
}

# Sube al remoto los .gpg de hoy. Cuando corre, en la carpeta privada no queda
# ningún .gpg: el --include coincide a cualquier profundidad y los subiría dos
# veces.
subir() {
  [ -n "$REMOTE" ] || return 0
  rclone copy "$WORK" "$REMOTE" --include "*-$STAMP*.gpg"
}

# Las bases van primero y se respaldan siempre: una carpeta de SIGeV que falte
# no puede dejar sin backup a las bases de CB Infra y de sir.
for db in sigev cbinfra sir_database; do
  mysqldump --single-transaction --routines "$db" | gzip > "$TMP/$db-$STAMP.sql.gz"
  cifrar "$db-$STAMP.sql.gz"
done
subir

# Recién ahora, los archivos de SIGeV. Si falta una carpeta no se crea: las
# bases ya están subidas, no se arma el archivo de archivos y no se escribe
# LAST_OK (Salud lo marca cuando pasan 26 horas sin un backup completo).
for d in uploads recibos; do
  [ -d "$DATA/$d" ] || cortar "falta la carpeta $DATA/$d. No se crea. Las tres bases ya quedaron respaldadas; no se respaldaron los archivos ni se escribió LAST_OK (docs/infra/runbook.md)."
done
tar -czf "$TMP/files-$STAMP.tar.gz" -C "$DATA" uploads recibos
cifrar "files-$STAMP.tar.gz"
subir

find "$WORK" -name '*.gpg' -mtime +"$RETENTION_DAYS" -delete
# Acotado a *.gpg: sin el filtro, la poda por antigüedad barre cualquier archivo
# que viva en el remoto, no solo los backups que sube este script.
if [ -n "$REMOTE" ]; then
  rclone delete "$REMOTE" --min-age "${RETENTION_DAYS}d" --include "*.gpg"
fi

# Sello de última corrida buena: /admin/salud lee su antigüedad para avisar si
# los backups se cortaron sin que nadie mire el log. Lo lee el usuario sigev:
# por eso 644 explícito (con el umask de arriba nacería en 600 y el panel diría
# "sin permiso"). Es lo último que se escribe.
date -u +%FT%TZ > "$TMP/LAST_OK"
chmod 644 "$TMP/LAST_OK"
mv "$TMP/LAST_OK" "$WORK/LAST_OK"
echo "[backup] OK $STAMP"
