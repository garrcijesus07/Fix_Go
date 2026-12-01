-- Instalación inicial de tutoriales en una base de producción donde NO EXISTE ninguna tabla tutorial_*.
-- Antes de ejecutarlo, confirmar con information_schema y revisar el respaldo disponible.
USE `taller_mecanico`;

CREATE TABLE IF NOT EXISTS `tutoriales` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `creador_id` INT NOT NULL,
  `taller_id` INT NOT NULL,
  `titulo` VARCHAR(150) NOT NULL,
  `descripcion` TEXT NOT NULL,
  `categoria` VARCHAR(80) NOT NULL,
  `acceso` ENUM('gratuito','pago') NOT NULL DEFAULT 'gratuito',
  `precio_centavos` INT UNSIGNED NULL,
  `estado` ENUM('borrador','publicado','retirado') NOT NULL DEFAULT 'borrador',
  `archivo` VARCHAR(80) NOT NULL,
  `mime` VARCHAR(30) NOT NULL,
  `bytes` BIGINT UNSIGNED NOT NULL,
  `acepto_autorizacion` TINYINT(1) NOT NULL,
  `acuerdo_ventas_version` VARCHAR(20) NULL,
  `acuerdo_ventas_aceptado_at` TIMESTAMP NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tutoriales_catalogo` (`estado`,`acceso`,`created_at`),
  KEY `idx_tutoriales_creador` (`creador_id`,`created_at`),
  CONSTRAINT `fk_tutorial_creador` FOREIGN KEY (`creador_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_tutorial_taller` FOREIGN KEY (`taller_id`) REFERENCES `talleres` (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `tutorial_compras` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tutorial_id` INT NOT NULL,
  `comprador_id` INT NOT NULL,
  `estado` ENUM('pendiente','aprobado','reembolsado','contracargo') NOT NULL DEFAULT 'pendiente',
  `precio_centavos` INT UNSIGNED NOT NULL,
  `moneda` CHAR(3) NOT NULL DEFAULT 'MXN',
  `proveedor` VARCHAR(30) NOT NULL DEFAULT 'mercadopago',
  `orden_id` VARCHAR(128) NULL,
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

CREATE TABLE IF NOT EXISTS `tutorial_intentos_pago` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `compra_id` BIGINT UNSIGNED NOT NULL,
  `estado` ENUM('creando','pendiente','aprobado','rechazado','reembolsado','contracargo') NOT NULL DEFAULT 'creando',
  `precio_centavos` INT UNSIGNED NOT NULL,
  `moneda` CHAR(3) NOT NULL DEFAULT 'MXN',
  `orden_id` VARCHAR(128) NULL,
  `checkout_url` VARCHAR(2048) NULL,
  `pago_id` VARCHAR(80) NULL,
  `tarifa_proveedor_centavos` INT UNSIGNED NULL,
  `neto_centavos` INT UNSIGNED NULL,
  `creador_centavos` INT UNSIGNED NULL,
  `fixgo_centavos` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_intento_orden` (`orden_id`),
  UNIQUE KEY `uq_intento_pago` (`pago_id`),
  KEY `idx_intentos_compra_estado` (`compra_id`,`estado`),
  CONSTRAINT `fk_intento_compra` FOREIGN KEY (`compra_id`) REFERENCES `tutorial_compras` (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `tutorial_conciliaciones` (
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

CREATE TABLE IF NOT EXISTS `tutorial_liquidaciones` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `creador_id` INT NOT NULL,
  `importe_centavos` BIGINT UNSIGNED NOT NULL,
  `participacion_centavos` BIGINT UNSIGNED NOT NULL,
  `retencion_centavos` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `referencia_transferencia` VARCHAR(120) NOT NULL,
  `comprobante` VARCHAR(500) NOT NULL,
  `comprobante_fiscal` VARCHAR(500) NULL,
  `registrado_por` INT NOT NULL,
  `fecha_transferencia` DATE NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tutorial_liquidacion_referencia` (`referencia_transferencia`),
  KEY `idx_tutorial_liquidacion_creador` (`creador_id`,`created_at`),
  CONSTRAINT `fk_tutorial_liquidacion_creador` FOREIGN KEY (`creador_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_tutorial_liquidacion_admin` FOREIGN KEY (`registrado_por`) REFERENCES `usuarios` (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Deben aparecer exactamente cinco tablas del módulo.
SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('tutoriales','tutorial_compras','tutorial_intentos_pago','tutorial_conciliaciones','tutorial_liquidaciones') ORDER BY table_name;
