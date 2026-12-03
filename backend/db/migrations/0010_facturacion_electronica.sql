-- Facturación electrónica (proveedor HTTP configurable).
-- Sin proveedor configurado las facturas siguen siendo de venta locales.
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS cufe text;
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS qr_data text;
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS dian_estado varchar(20);
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS dian_respuesta text;
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS dian_enviada_at timestamptz;
