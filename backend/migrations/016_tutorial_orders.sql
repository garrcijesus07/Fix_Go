-- Checkout Pro via Orders API. Conserva los IDs anteriores solo en QA local.
ALTER TABLE `tutorial_compras`
  CHANGE COLUMN `preferencia_id` `orden_id` VARCHAR(128) NULL;

ALTER TABLE `tutorial_intentos_pago`
  CHANGE COLUMN `preferencia_id` `orden_id` VARCHAR(128) NULL,
  RENAME INDEX `uq_intento_preferencia` TO `uq_intento_orden`;
