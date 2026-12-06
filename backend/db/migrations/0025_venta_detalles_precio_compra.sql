-- Utilidad REAL: snapshot del precio de compra al momento de la venta.
-- (Sin backfill SQL: `kpisQuery` hace COALESCE(d.precio_compra_unitario,
--  p.precio_compra, 0) para ventas históricas; pg-mem no soporta UPDATE..FROM.)
ALTER TABLE venta_detalles ADD COLUMN IF NOT EXISTS precio_compra_unitario numeric(12,2);
