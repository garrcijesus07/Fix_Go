-- Historial de intentos: una compra puede tener varios intentos sin perder auditoría.
CREATE TABLE `tutorial_intentos_pago` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `compra_id` BIGINT UNSIGNED NOT NULL,
  `estado` ENUM('creando','pendiente','aprobado','rechazado','reembolsado','contracargo') NOT NULL DEFAULT 'creando',
  `precio_centavos` INT UNSIGNED NOT NULL,
  `moneda` CHAR(3) NOT NULL DEFAULT 'MXN',
  `preferencia_id` VARCHAR(128) NULL,
  `checkout_url` VARCHAR(2048) NULL,
  `pago_id` VARCHAR(80) NULL,
  `tarifa_proveedor_centavos` INT UNSIGNED NULL,
  `neto_centavos` INT UNSIGNED NULL,
  `creador_centavos` INT UNSIGNED NULL,
  `fixgo_centavos` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_intento_preferencia` (`preferencia_id`),
  UNIQUE KEY `uq_intento_pago` (`pago_id`),
  KEY `idx_intentos_compra_estado` (`compra_id`,`estado`),
  CONSTRAINT `fk_intento_compra` FOREIGN KEY (`compra_id`) REFERENCES `tutorial_compras` (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
