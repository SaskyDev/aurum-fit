# Imagen de la API para el servidor (SaskyNAS).
FROM python:3.13-slim

# uv instala exactamente las versiones de uv.lock: lo que corre en el servidor
# es lo mismo que pasó las pruebas en el Mac.
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv

WORKDIR /srv
COPY pyproject.toml uv.lock .python-version ./
# --frozen: falla si uv.lock no cuadra con pyproject, en vez de improvisar.
# --no-dev: ni pytest ni nada de pruebas en producción.
RUN uv sync --frozen --no-dev --no-install-project
COPY app ./app
# Permisos de lectura para todos: la SSD del Mac (exFAT) no guarda los de Unix.
RUN chmod -R a+rX /srv

# Sin privilegios: si alguien encontrara un fallo en la API, no sería root.
USER nobody
EXPOSE 8000
# --proxy-headers: detrás de Tailscale Funnel, para ver la IP real del cliente.
CMD ["/srv/.venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
