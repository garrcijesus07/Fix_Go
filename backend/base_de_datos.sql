-- Fix_Go - esquema de inicialización
-- Refleja el esquema real inspeccionado en MySQL.
-- No sustituye a un sistema de migraciones ni debe usarse para sincronizar
-- automáticamente bases existentes. IF NOT EXISTS no altera tablas creadas.

CREATE DATABASE IF NOT EXISTS `taller_mecanico`
    DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE `taller_mecanico`;

CREATE TABLE IF NOT EXISTS `usuarios` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `nombre` VARCHAR(100) NOT NULL,
    `correo` VARCHAR(100) NOT NULL,
    `password` VARCHAR(255) NOT NULL,
    `rol` ENUM('administrador','taller','mecanico','cliente') NOT NULL,
    `telefono` VARCHAR(20) DEFAULT NULL,
    `foto_perfil` VARCHAR(255) DEFAULT NULL,
    `activo` TINYINT(1) DEFAULT 1,
    `auth_version` INT UNSIGNED NOT NULL DEFAULT 0,
    `debe_cambiar_password` TINYINT(1) NOT NULL DEFAULT 0,
    `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `correo` (`correo`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `talleres` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `usuario_id` INT NOT NULL,
    `nombre` VARCHAR(150) NOT NULL,
    -- Campo legado temporal; la fuente oficial es taller_categoria.
    `categoria` VARCHAR(100) NOT NULL DEFAULT 'mecanica_general',
    `descripcion` TEXT,
    `direccion` TEXT,
    `telefono` VARCHAR(20) DEFAULT NULL,
    `activo` TINYINT(1) NOT NULL DEFAULT 1,
    `imagen` VARCHAR(255) DEFAULT NULL,
    `logo` VARCHAR(255) DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `usuario_id` (`usuario_id`),
    CONSTRAINT `talleres_ibfk_1` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Convencion de dia_semana:
-- 0 = domingo, 1 = lunes, 2 = martes, 3 = miercoles,
-- 4 = jueves, 5 = viernes, 6 = sabado.
-- Un taller puede tener varios bloques diferentes en el mismo dia.
CREATE TABLE IF NOT EXISTS `horarios_taller` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `taller_id` INT NOT NULL,
    `dia_semana` TINYINT UNSIGNED NOT NULL,
    `hora_inicio` TIME NOT NULL,
    `hora_fin` TIME NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_horarios_taller_bloque`
        (`taller_id`, `dia_semana`, `hora_inicio`, `hora_fin`),
    CONSTRAINT `horarios_taller_ibfk_1`
        FOREIGN KEY (`taller_id`) REFERENCES `talleres` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `chk_horarios_taller_dia_semana`
        CHECK (`dia_semana` BETWEEN 0 AND 6),
    CONSTRAINT `chk_horarios_taller_intervalo`
        CHECK (`hora_inicio` < `hora_fin`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `categorias` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `nombre` VARCHAR(100) NOT NULL,
    `slug` VARCHAR(100) NOT NULL,
    `activo` TINYINT(1) NOT NULL DEFAULT 1,
    `orden` INT NOT NULL DEFAULT 0,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`)
    ,UNIQUE KEY `uq_categorias_slug` (`slug`)
    ,CONSTRAINT `chk_categorias_activo` CHECK (`activo` IN (0, 1))
    ,CONSTRAINT `chk_categorias_orden` CHECK (`orden` BETWEEN 0 AND 100000)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `taller_categoria` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `taller_id` INT NOT NULL,
    `categoria_id` INT NOT NULL,
    PRIMARY KEY (`id`),
    KEY `taller_id` (`taller_id`),
    KEY `categoria_id` (`categoria_id`),
    UNIQUE KEY `uq_taller_categoria` (`taller_id`, `categoria_id`),
    CONSTRAINT `taller_categoria_ibfk_1` FOREIGN KEY (`taller_id`) REFERENCES `talleres` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `taller_categoria_ibfk_2` FOREIGN KEY (`categoria_id`) REFERENCES `categorias` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Aplicar una vez en bases existentes, después de respaldar y verificar el esquema.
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

-- Conciliación exacta de ventas y liquidaciones, después de 016.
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

-- Politica de esta version: un mecanico solo puede pertenecer a un taller.
-- La clave compuesta tambien impide repetir exactamente una asociacion.
CREATE TABLE IF NOT EXISTS `mecanicos_taller` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `mecanico_id` INT NOT NULL,
    `taller_id` INT NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_mecanicos_taller_asociacion` (`mecanico_id`, `taller_id`),
    UNIQUE KEY `uq_mecanicos_taller_mecanico` (`mecanico_id`),
    KEY `taller_id` (`taller_id`),
    CONSTRAINT `mecanicos_taller_ibfk_1` FOREIGN KEY (`mecanico_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `mecanicos_taller_ibfk_2` FOREIGN KEY (`taller_id`) REFERENCES `talleres` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Horario laboral individual del mecanico. Usa la misma convencion numerica
-- de dia_semana que horarios_taller.
CREATE TABLE IF NOT EXISTS `horarios` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `mecanico_id` INT NOT NULL,
    `dia_semana` TINYINT UNSIGNED NOT NULL,
    `hora_inicio` TIME NOT NULL,
    `hora_fin` TIME NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_horarios_mecanico_bloque`
        (`mecanico_id`, `dia_semana`, `hora_inicio`, `hora_fin`),
    CONSTRAINT `horarios_ibfk_1` FOREIGN KEY (`mecanico_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `chk_horarios_dia_semana`
        CHECK (`dia_semana` BETWEEN 0 AND 6),
    CONSTRAINT `chk_horarios_intervalo`
        CHECK (`hora_inicio` < `hora_fin`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `afiliaciones` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `cliente_id` INT NOT NULL,
    `taller_id` INT NOT NULL,
    `fecha_afiliacion` DATE DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `cliente_id` (`cliente_id`),
    KEY `taller_id` (`taller_id`),
    CONSTRAINT `afiliaciones_ibfk_1` FOREIGN KEY (`cliente_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `afiliaciones_ibfk_2` FOREIGN KEY (`taller_id`) REFERENCES `talleres` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `vehiculos` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `cliente_id` INT NOT NULL,
    `marca` VARCHAR(50) DEFAULT NULL,
    `modelo` VARCHAR(50) DEFAULT NULL,
    `anio` INT DEFAULT NULL,
    `placas` VARCHAR(20) DEFAULT NULL,
    `color` VARCHAR(30) DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `cliente_id` (`cliente_id`),
    CONSTRAINT `vehiculos_ibfk_1` FOREIGN KEY (`cliente_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `citas` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `cliente_id` INT NOT NULL,
    `vehiculo_id` INT NOT NULL,
    `taller_id` INT NOT NULL,
    `mecanico_id` INT DEFAULT NULL,
    `fecha` DATETIME NOT NULL,
    `tipo_cita` ENUM('diagnostico','reparacion') NOT NULL DEFAULT 'diagnostico',
    `descripcion_falla` TEXT NULL,
    `duracion_minutos` INT NOT NULL DEFAULT 60,
    `estado` ENUM('pendiente','aceptada','cancelada','finalizada') DEFAULT 'pendiente',
    `confirmada_mecanico` TINYINT(1) NOT NULL DEFAULT 0,
    `fecha_confirmacion_mecanico` DATETIME NULL,
    PRIMARY KEY (`id`),
    KEY `cliente_id` (`cliente_id`),
    KEY `idx_citas_mecanico_estado_fecha` (`mecanico_id`, `estado`, `fecha`),
    KEY `idx_citas_taller_estado_fecha` (`taller_id`, `estado`, `fecha`),
    KEY `idx_citas_vehiculo_estado_fecha` (`vehiculo_id`, `estado`, `fecha`),
    CONSTRAINT `citas_ibfk_1` FOREIGN KEY (`cliente_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `citas_ibfk_2` FOREIGN KEY (`vehiculo_id`) REFERENCES `vehiculos` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `citas_ibfk_3` FOREIGN KEY (`taller_id`) REFERENCES `talleres` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `citas_ibfk_4` FOREIGN KEY (`mecanico_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `chk_citas_duracion_minutos`
        CHECK (`duracion_minutos` BETWEEN 1 AND 1440),
    CONSTRAINT `chk_citas_confirmada_mecanico`
        CHECK (`confirmada_mecanico` IN (0, 1)),
    CONSTRAINT `chk_citas_fecha_confirmacion_mecanico`
        CHECK (
            `confirmada_mecanico` = 0
            OR `fecha_confirmacion_mecanico` IS NOT NULL
        )
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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

CREATE TABLE IF NOT EXISTS `estados_vehiculo` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `nombre` VARCHAR(100) DEFAULT NULL,
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `historial_vehiculo` (
    `id` INT NOT NULL AUTO_INCREMENT,
    -- NULL sólo para conservar historiales legados sin cita conocida.
    `cita_id` INT NULL,
    `vehiculo_id` INT NOT NULL,
    `mecanico_id` INT NOT NULL,
    `estado_id` INT NOT NULL,
    `comentario` TEXT,
    `fecha` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `vehiculo_id` (`vehiculo_id`),
    KEY `mecanico_id` (`mecanico_id`),
    KEY `estado_id` (`estado_id`),
    KEY `idx_historial_cita_fecha` (`cita_id`, `fecha`, `id`),
    KEY `idx_historial_cita_estado` (`cita_id`, `estado_id`),
    CONSTRAINT `fk_historial_cita` FOREIGN KEY (`cita_id`) REFERENCES `citas` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `historial_vehiculo_ibfk_1` FOREIGN KEY (`vehiculo_id`) REFERENCES `vehiculos` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `historial_vehiculo_ibfk_2` FOREIGN KEY (`mecanico_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `historial_vehiculo_ibfk_3` FOREIGN KEY (`estado_id`) REFERENCES `estados_vehiculo` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `evidencias` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `historial_id` INT NOT NULL,
    `imagen` VARCHAR(255) DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `historial_id` (`historial_id`),
    CONSTRAINT `evidencias_ibfk_1` FOREIGN KEY (`historial_id`) REFERENCES `historial_vehiculo` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `resenas` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `cita_id` INT NULL,
    `cliente_id` INT NOT NULL,
    `taller_id` INT NOT NULL,
    `calificacion` INT DEFAULT NULL,
    `comentario` TEXT,
    `fecha` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_resenas_cita` (`cita_id`),
    KEY `cliente_id` (`cliente_id`),
    KEY `taller_id` (`taller_id`),
    CONSTRAINT `fk_resenas_cita` FOREIGN KEY (`cita_id`) REFERENCES `citas` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `resenas_ibfk_1` FOREIGN KEY (`cliente_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `resenas_ibfk_2` FOREIGN KEY (`taller_id`) REFERENCES `talleres` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `resenas_chk_1` CHECK (`calificacion` BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `foro_publicaciones` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `usuario_id` INT NOT NULL,
    `titulo` VARCHAR(255) DEFAULT NULL,
    `contenido` TEXT,
    `fecha` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `usuario_id` (`usuario_id`),
    CONSTRAINT `foro_publicaciones_ibfk_1` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `foro_comentarios` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `publicacion_id` INT NOT NULL,
    `usuario_id` INT NOT NULL,
    `comentario` TEXT,
    `fecha` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `publicacion_id` (`publicacion_id`),
    KEY `usuario_id` (`usuario_id`),
    CONSTRAINT `foro_comentarios_ibfk_1` FOREIGN KEY (`publicacion_id`) REFERENCES `foro_publicaciones` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION,
    CONSTRAINT `foro_comentarios_ibfk_2` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)
        ON UPDATE NO ACTION ON DELETE NO ACTION
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Catálogo de seguimiento, sin asumir IDs ni duplicar nombres existentes.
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

-- El catálogo de categorías no se modifica en esta fase.
