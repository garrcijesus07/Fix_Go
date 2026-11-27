-- Migracion 008: una reseña por cita finalizada.
-- cita_id permanece nullable para conservar reseñas legadas que no puedan
-- asociarse de forma fiable a una cita existente.
SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'resenas' AND column_name = 'cita_id'
), 'SELECT 1', 'ALTER TABLE resenas ADD COLUMN cita_id INT NULL AFTER id');
PREPARE migracion_008_columna FROM @ddl;
EXECUTE migracion_008_columna;
DEALLOCATE PREPARE migracion_008_columna;

SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'resenas' AND index_name = 'uq_resenas_cita'
), 'SELECT 1', 'ALTER TABLE resenas ADD UNIQUE KEY uq_resenas_cita (cita_id)');
PREPARE migracion_008_unico FROM @ddl;
EXECUTE migracion_008_unico;
DEALLOCATE PREPARE migracion_008_unico;

SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_schema = DATABASE() AND table_name = 'resenas'
      AND constraint_name = 'fk_resenas_cita' AND constraint_type = 'FOREIGN KEY'
), 'SELECT 1', 'ALTER TABLE resenas ADD CONSTRAINT fk_resenas_cita FOREIGN KEY (cita_id) REFERENCES citas(id)');
PREPARE migracion_008_fk FROM @ddl;
EXECUTE migracion_008_fk;
DEALLOCATE PREPARE migracion_008_fk;
