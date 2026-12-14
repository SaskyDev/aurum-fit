"""Base común de los datos que llegan desde la app."""

import hashlib
import json
from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, PrivateAttr, model_validator
from pydantic.alias_generators import to_camel


class AppModel(BaseModel):
    """Acepta el JSON tal como lo guarda la app.

    - La app escribe en camelCase (startedAt) y Python en snake_case
      (started_at): to_camel traduce de uno a otro.
    - extra="allow": un campo que la API aún no conoce no hace fallar la
      subida (el móvil puede ir por delante del servidor).
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="allow")

    # El JSON tal cual llegó. Se guarda ESTE y no el modelo, porque al volver a
    # escribir el modelo Pydantic rellena valores por defecto y reformatea las
    # fechas ("…00.000Z" pasa a "…00Z"): el móvil restaurado no recibiría
    # exactamente lo que mandó.
    _raw: dict = PrivateAttr(default_factory=dict)

    @model_validator(mode="wrap")
    @classmethod
    def _keep_raw(cls, data, handler):
        instance = handler(data)
        if isinstance(data, dict):
            instance._raw = data
        return instance

    def payload(self) -> dict:
        """Lo que mandó el móvil, sin tocar."""
        return self._raw


def payload_json(model: AppModel) -> str:
    return json.dumps(model.payload(), ensure_ascii=False)


def payload_hash(model: AppModel) -> str:
    # sort_keys: el mismo contenido da siempre el mismo texto, y por tanto el
    # mismo hash, aunque las claves lleguen en otro orden.
    canonical = json.dumps(model.payload(), sort_keys=True)
    return hashlib.sha256(canonical.encode()).hexdigest()


def to_utc(value: datetime | None) -> datetime | None:
    """La app manda "2026-12-14T18:00:00.000Z"; MariaDB guarda UTC sin zona."""
    if value is None or value.tzinfo is None:
        return value
    return value.astimezone(UTC).replace(tzinfo=None)
