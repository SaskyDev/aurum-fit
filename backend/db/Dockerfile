# Imagen de MariaDB con el esquema dentro.
# Se copia en vez de enlazarlo desde fuera porque colima solo comparte la
# carpeta de usuario del Mac (no la SSD), y así sirve igual en el servidor.
FROM mariadb:11.8
# chmod: la SSD (exFAT) no guarda permisos Unix y el archivo llegaría ilegible
# para el usuario de MariaDB.
COPY schema.sql /docker-entrypoint-initdb.d/01-schema.sql
RUN chmod 644 /docker-entrypoint-initdb.d/01-schema.sql
