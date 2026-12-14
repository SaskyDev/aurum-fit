# Imagen de MariaDB con el esquema dentro.
# Se copia en vez de enlazarlo desde fuera porque colima solo comparte la
# carpeta de usuario del Mac (no la SSD), y así sirve igual en el servidor.
FROM mariadb:11.8
# chmod: la SSD (exFAT) no guarda permisos Unix y el archivo llegaría ilegible
# para el usuario de MariaDB.
COPY schema.sql /docker-entrypoint-initdb.d/01-schema.sql
RUN chmod 644 /docker-entrypoint-initdb.d/01-schema.sql
# Las migraciones también entran en una instalación nueva, después del esquema.
COPY migrations/ /docker-entrypoint-initdb.d/migrations/
RUN for f in /docker-entrypoint-initdb.d/migrations/*.sql; do \
      cp "$f" "/docker-entrypoint-initdb.d/02-$(basename "$f")"; done \
    && rm -r /docker-entrypoint-initdb.d/migrations && chmod 644 /docker-entrypoint-initdb.d/*.sql
