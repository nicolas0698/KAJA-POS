-- ============================================================================
-- KAJA 0009_permisos_por_nombre.sql
-- Reconstruye la matriz rol_permisos resolviendo los ids POR NOMBRE.
-- Idempotente: PK (rol_id, permiso_id) + ON CONFLICT DO NOTHING.
-- ============================================================================

DELETE FROM rol_permisos
 WHERE rol_id IN (
   SELECT id FROM roles
    WHERE nombre IN ('ADMINISTRADOR', 'CAJERO', 'INVENTARIO', 'EDITOR', 'DESARROLLADOR', 'DEVELOPER')
 );

-- DESARROLLADOR: plataforma completa.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
  FROM roles r
  JOIN permisos p ON TRUE
 WHERE r.nombre = 'DESARROLLADOR'
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- DEVELOPER: plataforma completa.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
  FROM roles r
  JOIN permisos p ON TRUE
 WHERE r.nombre = 'DEVELOPER'
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- ADMINISTRADOR: todo menos crear/editar EMPRESAS.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
  FROM roles r
  JOIN permisos p ON p.codigo NOT IN ('EMPRESA_CREAR', 'EMPRESA_EDITAR')
 WHERE r.nombre = 'ADMINISTRADOR'
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- EDITOR: catálogo, ventas, turnos y reportes.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
  FROM roles r
  JOIN permisos p ON p.codigo IN (
     'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
     'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR',
     'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR',
     'TURNO_GESTIONAR', 'REPORTE_VER', 'REPORTE_EXPORTAR'
   )
 WHERE r.nombre = 'EDITOR'
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- CAJERO: punto de venta.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
  FROM roles r
  JOIN permisos p ON p.codigo IN (
     'PRODUCTO_VER', 'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR',
     'TURNO_GESTIONAR', 'REPORTE_VER'
   )
 WHERE r.nombre = 'CAJERO'
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- INVENTARIO: categorías y productos.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
  FROM roles r
  JOIN permisos p ON p.codigo IN (
     'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
     'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR'
   )
 WHERE r.nombre = 'INVENTARIO'
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;
