-- ============================================================================
-- KAJA 0028_revocar_compra_ver_cajero.sql
-- FACTURA DE COMPRA: el CAJERO NO debe verla.
-- `0020` concedio `COMPRA_VER` a CAJERO (linea ~81), y `0023` la reforzo;
-- si NO se aplica `0023`, el cajero sigue viendo facturas de compra.
--
-- Esta migracion REVOCA `COMPRA_VER` (y `COMPRA_CREAR`) del rol CAJERO.
-- NO borra facturas, proveedores, inventario, ventas ni usuarios; solo quita
-- filas de `rol_permisos`. No afecta ADMINISTRADOR/DESARROLLADOR/DEVELOPER.
--
-- Ademas, `GET /api/compras` pasa a exigir ADMINISTRADOR (compra.routes.js).
-- Idempotente. NO necesita `0023`.
-- ============================================================================

DELETE FROM rol_permisos
 WHERE rol_id IN (SELECT id FROM roles WHERE nombre = 'CAJERO')
   AND permiso_id IN (SELECT id FROM permisos WHERE codigo = 'COMPRA_VER');

DELETE FROM rol_permisos
 WHERE rol_id IN (SELECT id FROM roles WHERE nombre = 'CAJERO')
   AND permiso_id IN (SELECT id FROM permisos WHERE codigo = 'COMPRA_CREAR');
