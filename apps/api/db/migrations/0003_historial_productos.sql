-- ============================================================================
-- KAJA 0003_historial_productos.sql
-- Permite borrar definitivamente un producto sin perder el historial de
-- movimientos de inventario. El detalle de la venta ya es NULL-able desde
-- 0001; aqui se alinea movimientos_inventario con la misma regla.
--
-- Es idempotente sobre una base ya creada con 0001 (DROP IF EXISTS + ADD).
-- ============================================================================

ALTER TABLE movimientos_inventario
  ALTER COLUMN producto_id DROP NOT NULL;

ALTER TABLE movimientos_inventario
  DROP CONSTRAINT IF EXISTS fk_movimientos_producto;

ALTER TABLE movimientos_inventario
  ADD CONSTRAINT fk_movimientos_producto
  FOREIGN KEY (producto_id) REFERENCES productos_producto (id) ON DELETE SET NULL;
