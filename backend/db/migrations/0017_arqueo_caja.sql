-- Arqueo de caja del día: conteo físico, diferencia y desglose completo.
-- Amplía cierres_caja sin romper los cierres existentes.
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS tipo varchar(20) NOT NULL DEFAULT 'CIERRE';
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS base_inicial numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS efectivo_contado numeric(12,2);
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS esperado_efectivo numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS diferencia numeric(12,2);
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS total_otros numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS devoluciones numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS anuladas_total numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS anuladas_count integer NOT NULL DEFAULT 0;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS ingresos_efectivo numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS egresos_efectivo numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS detalle_denominaciones text;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS usuario_nombre varchar(120);

CREATE INDEX IF NOT EXISTS idx_cierres_caja_tipo ON cierres_caja (empresa_id, tipo, fecha);
