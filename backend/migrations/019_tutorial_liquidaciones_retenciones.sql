-- Aplicar una sola vez después de 018. Conserva el historial de liquidaciones previas.
-- TiDB valida cada ALTER contra el esquema vigente; por eso se agregan por separado.
ALTER TABLE tutorial_liquidaciones
  ADD COLUMN participacion_centavos BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER importe_centavos;

ALTER TABLE tutorial_liquidaciones
  ADD COLUMN retencion_centavos BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER participacion_centavos;

ALTER TABLE tutorial_liquidaciones
  ADD COLUMN comprobante_fiscal VARCHAR(500) NULL AFTER comprobante;

UPDATE tutorial_liquidaciones
SET participacion_centavos = importe_centavos
WHERE participacion_centavos = 0;
