-- Migracion 007: logo independiente de la portada del taller.
-- No mueve datos de imagen: cualquier reclasificacion requiere revision manual.
SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'talleres' AND column_name = 'logo'
), 'SELECT 1', 'ALTER TABLE talleres ADD COLUMN logo VARCHAR(255) NULL AFTER imagen');
PREPARE migracion_007 FROM @ddl;
EXECUTE migracion_007;
DEALLOCATE PREPARE migracion_007;
