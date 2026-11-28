#!/usr/bin/env bash
# Backup previo a cada despliegue: solo la base `sigev`, comprimida y cifrada
# con la misma clave del backup nocturno, con el final del volcado verificado.
# Guarda los últimos 10. No sube nada a Drive.
#
# Dónde vive y quién lo corre: en el servidor corre la COPIA de root
# /etc/sigev/backup-predeploy.sh, a mano y antes de cada despliegue
# (docs/infra/runbook.md, "Desplegar"). Nunca se ejecuta desde /srv/sigev: lo
# que está ahí lo puede cambiar el usuario sigev, y root no ejecuta archivos
# que sigev puede modificar.
#
# Deja los archivos en /var/backups/sigev-predeploy (700, de root), fuera de
# /var/sigev/backups a propósito: la limpieza por antigüedad y la subida a
# Drive del backup nocturno recorren esa carpeta.
#
# Variables de entorno, solo para probarlo fuera del servidor
# (tests/deploy-files.test.ts). En el servidor nadie las define: corre siempre
# con los valores por defecto. Sin definir o vacías, valen la de siempre.
#   SIGEV_PREDEPLOY_DIR     carpeta de destino     (/var/backups/sigev-predeploy)
#   SIGEV_BACKUP_PASS_FILE  archivo de la clave    (/root/.sigev_backup_pass)
set -euo pipefail
# Todo lo que este script crea nace legible solo por root.
umask 077
trap 'echo "[backup-predeploy] FAILED at line $LINENO" >&2' ERR

DEST=${SIGEV_PREDEPLOY_DIR:-/var/backups/sigev-predeploy}
PASS_FILE=${SIGEV_BACKUP_PASS_FILE:-/root/.sigev_backup_pass}
KEEP=10

# Corta con un mensaje y con la misma línea que deja el trap de error.
cortar() {
  echo "[backup-predeploy] $1" >&2
  echo "[backup-predeploy] FAILED at line ${BASH_LINENO[0]}" >&2
  exit 1
}

# Exige root. Se saltea solo cuando la carpeta de destino viene por variable,
# que es el caso de la prueba; en el servidor nadie la define.
if [ -z "${SIGEV_PREDEPLOY_DIR:-}" ] && [ "$(id -u)" != 0 ]; then
  cortar "hay que correrlo como root: /etc/sigev/backup-predeploy.sh"
fi
[ -s "$PASS_FILE" ] || cortar "falta el archivo de la clave ($PASS_FILE)."

# La carpeta de destino, solo para root (700), si todavía no existe.
if [ ! -d "$DEST" ]; then
  mkdir -p "$DEST"
  chmod 700 "$DEST"
fi

OUT="$DEST/sigev-$(date +%F-%H%M).sql.gz.gpg"
PARCIAL="$OUT.parcial"
# Nunca pisa un backup. El nombre lleva la hora y el minuto: uno del mismo
# minuto puede ser el único que guarda el estado anterior (el que se sacó
# recién, antes de restaurar la base, por ejemplo).
[ ! -e "$OUT" ] || cortar "ya existe $OUT (un backup de este mismo minuto) y no se pisa. Esperar un minuto y volver a correrlo."
# Si algo falla, no queda un archivo a medias con nombre de backup.
trap 'rm -f "$PARCIAL"' EXIT

# El volcado nunca toca el disco sin cifrar.
mysqldump --single-transaction --routines sigev \
  | gzip \
  | gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-file "$PASS_FILE" -o "$PARCIAL"

# Se vuelve a abrir: un .gpg que no descifra, o cuyo volcado no llega hasta el
# final, no es un backup. --no-symkey-cache: que descifre con el archivo de la
# clave y no con lo que gpg-agent recuerde del cifrado de recién.
FINAL=$(gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file "$PASS_FILE" "$PARCIAL" | gunzip | tail -n 1)
case "$FINAL" in
  "-- Dump completed"*) ;;
  *) cortar "el volcado no termina en '-- Dump completed': ese archivo no cuenta como backup y se borró. No desplegar." ;;
esac
mv "$PARCIAL" "$OUT"

# Quedan los últimos $KEEP (el nombre lleva la fecha y la hora: el orden por
# nombre es el orden en el tiempo).
ls -1 "$DEST"/sigev-*.sql.gz.gpg | sort -r | tail -n +"$((KEEP + 1))" | while IFS= read -r viejo; do
  rm -f -- "$viejo"
done

echo "[backup-predeploy] OK $OUT"
