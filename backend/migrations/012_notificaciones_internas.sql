-- Migracion 012: notificaciones internas persistentes para clientes, talleres y mecanicos.
-- No modifica registros existentes; puede repetirse de forma segura.
CREATE TABLE IF NOT EXISTS `notificaciones` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `usuario_id` INT NOT NULL,
    `titulo` VARCHAR(120) NOT NULL,
    `mensaje` VARCHAR(500) NOT NULL,
    `tipo` VARCHAR(50) NOT NULL,
    `cita_id` INT NULL,
    `leida` TINYINT(1) NOT NULL DEFAULT 0,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_notificaciones_usuario_fecha` (`usuario_id`, `created_at`, `id`),
    KEY `idx_notificaciones_usuario_leida_fecha` (`usuario_id`, `leida`, `created_at`, `id`),
    KEY `idx_notificaciones_cita` (`cita_id`),
    CONSTRAINT `fk_notificaciones_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `fk_notificaciones_cita` FOREIGN KEY (`cita_id`) REFERENCES `citas` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `chk_notificaciones_leida` CHECK (`leida` IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
