-- Aplicar una vez en bases existentes, después de respaldar y verificar el esquema.
CREATE TABLE `tutoriales` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `creador_id` INT NOT NULL,
  `taller_id` INT NOT NULL,
  `titulo` VARCHAR(150) NOT NULL,
  `descripcion` TEXT NOT NULL,
  `categoria` VARCHAR(80) NOT NULL,
  `acceso` ENUM('gratuito','pago') NOT NULL DEFAULT 'gratuito',
  `estado` ENUM('borrador','publicado') NOT NULL DEFAULT 'borrador',
  `archivo` VARCHAR(80) NOT NULL,
  `mime` VARCHAR(30) NOT NULL,
  `bytes` BIGINT UNSIGNED NOT NULL,
  `acepto_autorizacion` TINYINT(1) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tutoriales_catalogo` (`estado`,`acceso`,`created_at`),
  KEY `idx_tutoriales_creador` (`creador_id`,`created_at`),
  CONSTRAINT `fk_tutorial_creador` FOREIGN KEY (`creador_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_tutorial_taller` FOREIGN KEY (`taller_id`) REFERENCES `talleres` (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
