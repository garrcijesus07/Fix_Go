-- Conciliación exacta de ventas y liquidaciones, después de 016.
CREATE TABLE `tutorial_conciliaciones` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `intento_id` BIGINT UNSIGNED NOT NULL,
  `movimiento_id` VARCHAR(100) NOT NULL,
  `reporte_id` VARCHAR(150) NOT NULL,
  `registrado_por` INT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tutorial_conciliacion_intento` (`intento_id`),
  UNIQUE KEY `uq_tutorial_conciliacion_movimiento` (`movimiento_id`),
  CONSTRAINT `fk_tutorial_conciliacion_intento` FOREIGN KEY (`intento_id`) REFERENCES `tutorial_intentos_pago` (`id`),
  CONSTRAINT `fk_tutorial_conciliacion_admin` FOREIGN KEY (`registrado_por`) REFERENCES `usuarios` (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `tutorial_liquidaciones` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `creador_id` INT NOT NULL,
  `importe_centavos` BIGINT UNSIGNED NOT NULL,
  `referencia_transferencia` VARCHAR(120) NOT NULL,
  `comprobante` VARCHAR(500) NOT NULL,
  `registrado_por` INT NOT NULL,
  `fecha_transferencia` DATE NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tutorial_liquidacion_referencia` (`referencia_transferencia`),
  KEY `idx_tutorial_liquidacion_creador` (`creador_id`,`created_at`),
  CONSTRAINT `fk_tutorial_liquidacion_creador` FOREIGN KEY (`creador_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_tutorial_liquidacion_admin` FOREIGN KEY (`registrado_por`) REFERENCES `usuarios` (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
