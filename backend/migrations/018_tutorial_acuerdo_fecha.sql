-- Registrar cuándo el creador aceptó la versión comercial al publicar.
ALTER TABLE `tutoriales` ADD COLUMN `acuerdo_ventas_aceptado_at` TIMESTAMP NULL AFTER `acuerdo_ventas_version`;
