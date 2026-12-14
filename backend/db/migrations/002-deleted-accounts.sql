-- Cuentas borradas por la cuenta maestra. Solo se guarda el ID (nada
-- personal) para que la app de esa persona, al conectarse, sepa que su cuenta
-- ya no existe y vacíe también los datos del móvil.
CREATE TABLE IF NOT EXISTS deleted_accounts (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  deleted_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
