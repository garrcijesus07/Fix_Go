-- Migracion 006: foto de perfil del usuario.
-- Ejecutar con la base seleccionada, tras la migracion 005 y con respaldo.
-- Reejecutable secuencialmente en MySQL 8. No ejecutar migraciones en paralelo.
SET @ddl = IF(EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'usuarios' AND column_name = 'foto_perfil'
), 'SELECT 1', 'ALTER TABLE usuarios ADD COLUMN foto_perfil VARCHAR(255) NULL AFTER telefono');
PREPARE migracion_006 FROM @ddl;
EXECUTE migracion_006;
DEALLOCATE PREPARE migracion_006;
