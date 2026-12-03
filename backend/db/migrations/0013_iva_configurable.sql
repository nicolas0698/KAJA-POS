-- Tasa de IVA configurable por empresa, congelada en cada factura.
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS iva_tasa numeric(5,2) NOT NULL DEFAULT 19;
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS iva_tasa numeric(5,2) NOT NULL DEFAULT 19;
