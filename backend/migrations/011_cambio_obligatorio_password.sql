-- Migracion 011: obliga a cambiar la clave temporal asignada por administracion.
-- Requiere 009_version_sesion_usuario.sql para invalidar sesiones anteriores.
-- Las cuentas existentes conservan su acceso normal con valor predeterminado 0.
-- Reejecutable secuencialmente en MySQL 8.
SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'usuarios'
      AND column_name = 'debe_cambiar_password'
), 'SELECT 1', 'ALTER TABLE usuarios ADD COLUMN debe_cambiar_password TINYINT(1) NOT NULL DEFAULT 0 AFTER auth_version');
PREPARE migracion_011 FROM @ddl;
EXECUTE migracion_011;
DEALLOCATE PREPARE migracion_011;
