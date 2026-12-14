"""Conexión a MariaDB.

SQL escrito a mano con PyMySQL, sin ORM: cada consulta se ve tal cual llega a
la base de datos y se puede explicar línea a línea. Los valores van SIEMPRE
como parámetros (%s), nunca pegados al texto: eso es lo que evita la inyección
SQL.
"""

import os
from collections.abc import Iterator
from datetime import UTC, datetime

import pymysql
from pymysql.cursors import DictCursor

# Alias corto para el tipo de conexión, que se usa en todas las rutas.
DB = pymysql.connections.Connection


def connect() -> DB:
    # Los datos de conexión salen del entorno (backend/.env), no del código:
    # así el mismo código sirve en el Mac y en el servidor, y las contraseñas
    # no acaban en git.
    return pymysql.connect(
        host=os.environ["DB_HOST"],
        port=int(os.environ["DB_PORT"]),
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        database=os.environ["DB_NAME"],
        charset="utf8mb4",
        # Cada fila llega como diccionario: row["email"] en vez de row[1].
        cursorclass=DictCursor,
        # Sin autocommit: los cambios solo se guardan con commit(). Si algo
        # falla a mitad, no queda nada guardado a medias.
        autocommit=False,
    )


def get_db() -> Iterator[DB]:
    """Dependencia de FastAPI: abre una conexión por petición y la cierra al acabar."""
    connection = connect()
    try:
        yield connection
    finally:
        connection.close()


def utcnow() -> datetime:
    """Hora actual en UTC, sin zona: así la guarda DATETIME en MariaDB.

    Todas las fechas de la base de datos están en UTC; pasarlas a la hora de
    España es cosa de la app al mostrarlas.
    """
    return datetime.now(UTC).replace(tzinfo=None)
