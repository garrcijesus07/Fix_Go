-- Migracion 009: invalidar JWT anteriores al desactivar cuentas, cambiar
-- contrasenas o modificar el rol. Aplicar solo despues de generar respaldo.
-- Reejecutable secuencialmente en MySQL 8.
SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'usuarios' AND column_name = 'auth_version'
), 'SELECT 1', 'ALTER TABLE usuarios ADD COLUMN auth_version INT UNSIGNED NOT NULL DEFAULT 0 AFTER activo');
PREPARE migracion_009 FROM @ddl;
EXECUTE migracion_009;
DEALLOCATE PREPARE migracion_009;
