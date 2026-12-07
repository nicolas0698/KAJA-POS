-- ============================================================================
-- KAJA 0029_revocar_anular_cajero.sql
-- ANULAR FACTURAS: SOLO ADMINISTRADOR y DESARROLLADOR/DEVELOPER.
--
-- `0009` concedio `VENTA_ANULAR` al CAJERO (linea ~55) y por eso el cajero
-- veia el boton "Anular" en el POS. Se revoca para que el cajero solo
-- venda y consulte; el backend exige ademas `soloAdministrador` en
-- PATCH /api/ventas/:id/anular, DELETE /api/ventas/:id y /:id/purgar.
--
-- OJO: `VENTA_ANULAR` tambien gobernaba las DEVOLUCIONES / notas credito
-- (`POST /api/ventas/:id/devolucion`), operacion normal del mostrador.
-- Por eso se crea el permiso dedicado `VENTA_DEVOLUCION` y se concede a
-- CAJERO/EDITOR/ADMINISTRADOR: nadie pierde la capacidad de devolver.
--
-- PORTABLE: se usan subconsultas escalares en el VALUES (y NO
-- `INSERT .. SELECT .. JOIN`), que en pg-mem evalua mal el JOIN y escribe
-- ids de permiso equivocados (mismo motivo por el que `0002` escribe la
-- matriz con pares explicitos).
--
-- NO borra ventas, facturas ni stock; solo toca `permisos` y `rol_permisos`.
-- Idempotente (ON CONFLICT + DELETE sobre claves inexistentes = no-op).
-- ============================================================================

-- 1) Permiso nuevo para devoluciones / notas credito.
INSERT INTO permisos (codigo, nombre)
VALUES ('VENTA_DEVOLUCION', 'Registrar devoluciones y notas credito')
ON CONFLICT (codigo) DO NOTHING;

-- 2) Quienes hoy pueden anular siguen pudiendo devolver (el desarrollador
--    se salta los permisos por rol, pero se asigna igual por coherencia).
INSERT INTO rol_permisos (rol_id, permiso_id) VALUES
  ((SELECT id FROM roles WHERE nombre = 'CAJERO'),         (SELECT id FROM permisos WHERE codigo = 'VENTA_DEVOLUCION')),
  ((SELECT id FROM roles WHERE nombre = 'EDITOR'),         (SELECT id FROM permisos WHERE codigo = 'VENTA_DEVOLUCION')),
  ((SELECT id FROM roles WHERE nombre = 'ADMINISTRADOR'),  (SELECT id FROM permisos WHERE codigo = 'VENTA_DEVOLUCION')),
  ((SELECT id FROM roles WHERE nombre = 'DESARROLLADOR'),  (SELECT id FROM permisos WHERE codigo = 'VENTA_DEVOLUCION')),
  ((SELECT id FROM roles WHERE nombre = 'DEVELOPER'),      (SELECT id FROM permisos WHERE codigo = 'VENTA_DEVOLUCION'))
ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- 3) REVOCAR anular al cajero (no toca ADMINISTRADOR/DESARROLLADOR/EDITOR).
DELETE FROM rol_permisos
 WHERE rol_id IN (SELECT id FROM roles WHERE nombre = 'CAJERO')
   AND permiso_id IN (SELECT id FROM permisos WHERE codigo = 'VENTA_ANULAR');
