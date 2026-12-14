-- Rutinas borradas ("lápidas"). Solo el ID y cuándo: así, si la misma cuenta
-- está en otro móvil, al sincronizar se entera del borrado y la borra también.
CREATE TABLE IF NOT EXISTS deleted_routines (
  user_id    CHAR(36)    NOT NULL,
  routine_id VARCHAR(64) NOT NULL,
  deleted_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id, routine_id),
  CONSTRAINT fk_deleted_routines_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
