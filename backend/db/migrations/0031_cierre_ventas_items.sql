-- Snapshot de los ITEMS (productos/cantidades) de cada venta al cerrar.
-- El cierre ya guardaba montos por venta; esto permite ver el detalle de
-- productos sin depender de `venta_detalles` (que puede cambiar o borrarse).
-- Texto JSON por compatibilidad con pg-mem (no jsonb).
ALTER TABLE cierre_ventas ADD COLUMN IF NOT EXISTS detalle_items text;
