#!/bin/bash
# Copia diaria de la base de datos de Aurum Fit. Se ejecuta EN SaskyNAS, por
# cron (lo instala saskynas.sh). Guarda 30 días.
#
# Restaurar una copia:
#   gunzip -c /mnt/disk1/appdata/aurum-fit/backups/aurum_fit-FECHA.sql.gz \
#     | docker exec -i aurum-fit-db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" aurum_fit'
set -euo pipefail

DIR=/mnt/disk1/appdata/aurum-fit/backups
FILE=$DIR/aurum_fit-$(date +%Y-%m-%d_%H%M).sql.gz

# --single-transaction: copia coherente sin parar la app (InnoDB).
# Se escribe primero a .tmp y se renombra al final: una copia a medias (disco
# lleno, corte de luz) nunca queda con nombre de copia buena.
docker exec aurum-fit-db sh -c \
  'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --single-transaction --routines aurum_fit' \
  | gzip > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
chmod 600 "$FILE"

find "$DIR" -name 'aurum_fit-*.sql.gz' -mtime +30 -delete
