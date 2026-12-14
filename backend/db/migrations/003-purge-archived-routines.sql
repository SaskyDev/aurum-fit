-- Desde el 14/12/2026 "Eliminar rutina" borra de verdad en vez de archivar.
-- Las archivadas que quedaban no las veía nadie: se borran. Las sesiones no
-- dependen de ellas (guardan su propia copia del nombre y el color).
DELETE FROM routines WHERE status = 'archived';
