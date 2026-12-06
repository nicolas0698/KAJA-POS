-- ============================================================================
-- KAJA 0023_factura_compra_ver_cajero.sql
-- FACTURA DE COMPRA:
--   * solo ADMINISTRADOR registra factura de compra (POST /api/compras).
--   * CAJERO puede VISUALIZAR factura de compra y ver qué se compró (COMPRA_VER).
--   * el aumento de inventario lo realiza el backend en la misma transacción
--     de la factura de compra; el cajero solo puede verlo, no registrarlo.
--
-- No modifica migraciones anteriores; es idempotente. COMPRA_VER ya se concede
-- a CAJERO en 0020. Se quita COMPRA_CREAR a CAJERO por seguridad.
-- ============================================================================

INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
  FROM roles r
  JOIN permisos p ON p.codigo = 'COMPRA_VER'
 WHERE r.nombre = 'CAJERO'
ON CONFLICT (rol_id, permiso_id) DO NOTHING;

DELETE FROM rol_permisos
 WHERE rol_id IN (SELECT id FROM roles WHERE nombre = 'CAJERO')
   AND permiso_id IN (SELECT id FROM permisos WHERE codigo = 'COMPRA_CREAR');

UPDATE permisos
   SET nombre = 'Registrar factura de compra (solo admin)'
 WHERE codigo = 'COMPRA_CREAR';
