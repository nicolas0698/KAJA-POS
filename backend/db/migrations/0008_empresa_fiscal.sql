-- ============================================================================
-- KAJA 0008_empresa_fiscal.sql
-- Datos fiscales de la empresa para la factura de venta.
-- Antes la factura imprimia NIT 900000001-1 y una "Resolucion DIAN" inventada
-- porque estos campos no existian en la BD ni se capturaban en el panel.
-- Idempotente: se puede ejecutar varias veces sin duplicar.
-- ============================================================================

ALTER TABLE empresas ADD COLUMN IF NOT EXISTS direccion varchar(200);
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS telefono varchar(40);
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS regimen varchar(80);
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS resolucion varchar(255);
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS prefijo varchar(20);
