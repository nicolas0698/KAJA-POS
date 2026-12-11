-- 0034: modulos habilitados por empresa (controlados por el desarrollador)
-- NULL = todos los modulos habilitados (compatibilidad con empresas existentes).
ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS modulos jsonb;

COMMENT ON COLUMN empresas.modulos IS 'Modulos habilitados por empresa. NULL = todos habilitados. Claves: dashboard,ventas,reporte_facturas,mesas,inventario,ajuste_inventario,compras,turnos,cierres_caja,usuarios,roles';
