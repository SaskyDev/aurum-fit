-- Cambios del esquema posteriores a la primera instalación.
-- schema.sql solo se ejecuta cuando la base de datos está vacía; estos
-- archivos se aplican además en cada despliegue (deploy/saskynas.sh), por eso
-- todos llevan IF NOT EXISTS: aplicarlos dos veces no hace nada.

-- feedback: sugerencias que mandan los usuarios desde Ajustes.
-- Solo las lee el administrador (ADMIN_EMAILS en el .env del servidor).
CREATE TABLE IF NOT EXISTS feedback (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  -- NULL = sin cuenta. Se permite: también opina quien no se ha registrado.
  -- SET NULL: si alguien borra su cuenta, su sugerencia se queda (sin autor).
  user_id     CHAR(36)     NULL,
  kind        ENUM('idea', 'bug', 'other') NOT NULL DEFAULT 'idea',
  message     VARCHAR(1000) NOT NULL,
  created_at  DATETIME(3)  NOT NULL,
  -- Para marcar "ya lo he visto/hecho" sin borrar nada.
  done        BOOLEAN      NOT NULL DEFAULT FALSE,
  CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_feedback_message CHECK (CHAR_LENGTH(TRIM(message)) >= 3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
