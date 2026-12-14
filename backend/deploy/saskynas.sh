#!/bin/bash
# Despliega (o actualiza) Aurum Fit en SaskyNAS. Se ejecuta EN el servidor.
#
# Desde el Mac, en backend/:
#   tar --exclude=.venv --exclude=.env --exclude=.pytest_cache --exclude=__pycache__ -cf - . \
#     | ssh -i ~/.ssh/saskynas_ed25519 root@192.168.1.100 \
#       'rm -rf /mnt/disk1/appdata/aurum-fit/src && mkdir -p /mnt/disk1/appdata/aurum-fit/src \
#        && tar -xf - -C /mnt/disk1/appdata/aurum-fit/src \
#        && bash /mnt/disk1/appdata/aurum-fit/src/deploy/saskynas.sh'
#
# Unraid no trae docker compose, así que son órdenes docker normales.
# Los datos viven en /mnt/disk1 y NO dentro de docker.img: Unraid trata esa
# imagen como algo que se puede borrar y regenerar.
set -euo pipefail

BASE=/mnt/disk1/appdata/aurum-fit
SRC=$BASE/src
ENV_FILE=$BASE/.env
NET=aurum-fit

mkdir -p "$BASE/mysql" "$BASE/backups"

# Contraseñas aleatorias, generadas aquí la primera vez y que nunca salen del
# servidor. chmod 600: solo root puede leerlas.
if [[ ! -f $ENV_FILE ]]; then
  umask 077
  cat > "$ENV_FILE" <<EOF
DB_PASSWORD=$(openssl rand -hex 24)
DB_ROOT_PASSWORD=$(openssl rand -hex 24)
DB_HOST=aurum-fit-db
DB_PORT=3306
DB_NAME=aurum_fit
DB_USER=aurum_api
CORS_ORIGINS=https://saskydev.github.io
# Emails que pueden leer las sugerencias, separados por comas.
ADMIN_EMAILS=
EOF
fi
set -a; source "$ENV_FILE"; set +a

docker build -q -t aurum-fit-db "$SRC/db" >/dev/null
docker build -q -t aurum-fit-api "$SRC" >/dev/null
docker network inspect $NET >/dev/null 2>&1 || docker network create $NET >/dev/null

# La base de datos no publica ningún puerto: solo la API la ve, por la red
# interna de Docker.
if ! docker container inspect aurum-fit-db >/dev/null 2>&1; then
  docker run -d --name aurum-fit-db --network $NET --restart unless-stopped \
    -e MARIADB_DATABASE="$DB_NAME" -e MARIADB_USER="$DB_USER" \
    -e MARIADB_PASSWORD="$DB_PASSWORD" -e MARIADB_ROOT_PASSWORD="$DB_ROOT_PASSWORD" \
    -v "$BASE/mysql:/var/lib/mysql" \
    --health-cmd "healthcheck.sh --connect --innodb_initialized" --health-interval 10s \
    aurum-fit-db >/dev/null
fi
until [[ $(docker inspect -f '{{.State.Health.Status}}' aurum-fit-db) == healthy ]]; do sleep 2; done

# Cambios de esquema posteriores a la instalación (todos con IF NOT EXISTS,
# así que repetirlos no hace nada).
for migration in "$SRC"/db/migrations/*.sql; do
  docker exec -i aurum-fit-db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" "$MARIADB_DATABASE"' < "$migration"
done

# La API se recrea en cada despliegue (no guarda nada). Solo escucha en
# 127.0.0.1: desde fuera se llega únicamente por Tailscale Funnel (HTTPS).
# Funnel (una vez, ya hecho): ALLOW_FUNNEL="1" en
# /boot/config/plugins/tailscale/tailscale.cfg y
#   tailscale funnel --bg --https=8443 http://127.0.0.1:8000
# En el 443 no: el plugin lo reserva para la web de Unraid y lo borra.
docker rm -f aurum-fit-api >/dev/null 2>&1 || true
docker run -d --name aurum-fit-api --network $NET --restart unless-stopped \
  --env-file "$ENV_FILE" -p 127.0.0.1:8000:8000 \
  aurum-fit-api >/dev/null

# Copia diaria a las 4:00. Unraid rehace el cron al arrancar desde los
# archivos .cron del pendrive (/boot), así que esto sobrevive a reinicios.
cat > /boot/config/plugins/dynamix/aurum-fit-backup.cron <<EOF
# Copia diaria de Aurum Fit
0 4 * * * bash $SRC/deploy/backup.sh >> $BASE/backups/backup.log 2>&1
EOF
update_cron

for _ in $(seq 1 30); do
  curl -fsS http://127.0.0.1:8000/api/health >/dev/null 2>&1 && { echo "Aurum Fit API en marcha."; exit 0; }
  sleep 1
done
echo "La API no responde. Mira: docker logs aurum-fit-api" >&2
exit 1
