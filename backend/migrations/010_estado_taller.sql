-- Migracion 010: estado independiente del establecimiento.
-- Los talleres existentes quedan activos por defecto; no se tocan sus cuentas,
-- citas, afiliaciones ni datos historicos. Reejecutable secuencialmente MySQL 8.
SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'talleres' AND column_name = 'activo'
), 'SELECT 1', 'ALTER TABLE talleres ADD COLUMN activo TINYINT(1) NOT NULL DEFAULT 1 AFTER telefono');
PREPARE migracion_010 FROM @ddl;
EXECUTE migracion_010;
DEALLOCATE PREPARE migracion_010;
