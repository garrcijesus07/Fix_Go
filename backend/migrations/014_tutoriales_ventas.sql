-- Migración aditiva. Aplicar una vez después de respaldar la base.
ALTER TABLE `tutoriales`
  ADD COLUMN `precio_centavos` INT UNSIGNED NULL AFTER `acceso`,
  ADD COLUMN `acuerdo_ventas_version` VARCHAR(20) NULL AFTER `acepto_autorizacion`,
  MODIFY COLUMN `estado` ENUM('borrador','publicado','retirado') NOT NULL DEFAULT 'borrador';

CREATE TABLE `tutorial_compras` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tutorial_id` INT NOT NULL,
  `comprador_id` INT NOT NULL,
  `estado` ENUM('pendiente','aprobado','reembolsado','contracargo') NOT NULL DEFAULT 'pendiente',
  `precio_centavos` INT UNSIGNED NOT NULL,
  `moneda` CHAR(3) NOT NULL DEFAULT 'MXN',
  `proveedor` VARCHAR(30) NOT NULL DEFAULT 'mercadopago',
  `preferencia_id` VARCHAR(128) NULL,
  `pago_id` VARCHAR(80) NULL,
  `tarifa_proveedor_centavos` INT UNSIGNED NULL,
  `neto_centavos` INT UNSIGNED NULL,
  `creador_centavos` INT UNSIGNED NULL,
  `fixgo_centavos` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tutorial_compra` (`tutorial_id`,`comprador_id`),
  UNIQUE KEY `uq_tutorial_pago` (`pago_id`),
  KEY `idx_tutorial_compras_creador` (`tutorial_id`,`estado`),
  CONSTRAINT `fk_tutorial_compra_video` FOREIGN KEY (`tutorial_id`) REFERENCES `tutoriales` (`id`),
  CONSTRAINT `fk_tutorial_compra_usuario` FOREIGN KEY (`comprador_id`) REFERENCES `usuarios` (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
