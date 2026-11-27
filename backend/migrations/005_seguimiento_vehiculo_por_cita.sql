-- Migración 005: seguimiento independiente del estado general de la cita.
-- Ejecutar con la base seleccionada, tras la migración 004 y con respaldo.
-- Reejecutable secuencialmente en MySQL 8. No ejecutar migraciones en paralelo.
-- Las filas históricas conservan cita_id NULL: no se infieren asociaciones.
SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'historial_vehiculo' AND column_name = 'cita_id'
), 'SELECT 1', 'ALTER TABLE historial_vehiculo ADD COLUMN cita_id INT NULL AFTER id');
PREPARE migracion_005 FROM @ddl;
EXECUTE migracion_005;
DEALLOCATE PREPARE migracion_005;

SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'historial_vehiculo' AND index_name = 'idx_historial_cita_fecha'
), 'SELECT 1', 'ALTER TABLE historial_vehiculo ADD KEY idx_historial_cita_fecha (cita_id, fecha, id)');
PREPARE migracion_005 FROM @ddl;
EXECUTE migracion_005;
DEALLOCATE PREPARE migracion_005;

SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'historial_vehiculo' AND index_name = 'idx_historial_cita_estado'
), 'SELECT 1', 'ALTER TABLE historial_vehiculo ADD KEY idx_historial_cita_estado (cita_id, estado_id)');
PREPARE migracion_005 FROM @ddl;
EXECUTE migracion_005;
DEALLOCATE PREPARE migracion_005;

SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.key_column_usage
    WHERE table_schema = DATABASE() AND table_name = 'historial_vehiculo'
      AND column_name = 'cita_id' AND referenced_table_name = 'citas' AND referenced_column_name = 'id'
), 'SELECT 1', 'ALTER TABLE historial_vehiculo ADD CONSTRAINT fk_historial_cita FOREIGN KEY (cita_id) REFERENCES citas (id) ON UPDATE NO ACTION ON DELETE NO ACTION');
PREPARE migracion_005 FROM @ddl;
EXECUTE migracion_005;
DEALLOCATE PREPARE migracion_005;

-- Conserva IDs y nombres anteriores, incluso si existen otros estados legados.
INSERT INTO estados_vehiculo (nombre)
SELECT 'Recibido' WHERE NOT EXISTS (SELECT 1 FROM estados_vehiculo WHERE nombre = 'Recibido');
INSERT INTO estados_vehiculo (nombre)
SELECT 'En diagnóstico' WHERE NOT EXISTS (SELECT 1 FROM estados_vehiculo WHERE nombre = 'En diagnóstico');
INSERT INTO estados_vehiculo (nombre)
SELECT 'En reparación' WHERE NOT EXISTS (SELECT 1 FROM estados_vehiculo WHERE nombre = 'En reparación');
INSERT INTO estados_vehiculo (nombre)
SELECT 'En pruebas' WHERE NOT EXISTS (SELECT 1 FROM estados_vehiculo WHERE nombre = 'En pruebas');
INSERT INTO estados_vehiculo (nombre)
SELECT 'Listo para entrega' WHERE NOT EXISTS (SELECT 1 FROM estados_vehiculo WHERE nombre = 'Listo para entrega');
