-- ============================================================================
-- KAJA 0009_permisos_por_nombre.sql
-- Reconstruye la matriz rol_permisos resolviendo los ids POR NOMBRE.
-- Idempotente: PK (rol_id, permiso_id) + ON CONFLICT DO NOTHING.
-- ============================================================================
-- Solo se limpian los roles del sistema que vamos a reinsertar.
DELETE FROM rol_permisos
 WHERE rol_id IN (
   SELECT id FROM roles
    WHERE nombre IN ('ADMINISTRADOR', 'CAJERO', 'INVENTARIO', 'EDITOR', 'DESARROLLADOR', 'DEVELOPER')
 );

-- DESARROLLADOR: plataforma completa.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT (SELECT MAX(id) FROM roles WHERE nombre = 'DESARROLLADOR'), id
  FROM permisos
 WHERE EXISTS (SELECT 1 FROM roles WHERE nombre = 'DESARROLLADOR')
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- DEVELOPER: plataforma completa.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT (SELECT MAX(id) FROM roles WHERE nombre = 'DEVELOPER'), id
  FROM permisos
 WHERE EXISTS (SELECT 1 FROM roles WHERE nombre = 'DEVELOPER')
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- ADMINISTRADOR: todo menos crear/editar EMPRESAS.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT (SELECT MAX(id) FROM roles WHERE nombre = 'ADMINISTRADOR'), id
  FROM permisos
 WHERE codigo NOT IN ('EMPRESA_CREAR', 'EMPRESA_EDITAR')
   AND EXISTS (SELECT 1 FROM roles WHERE nombre = 'ADMINISTRADOR')
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- EDITOR: catalogo, ventas, turnos y reportes.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT (SELECT MAX(id) FROM roles WHERE nombre = 'EDITOR'), id
  FROM permisos
 WHERE codigo IN (
     'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
     'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR',
     'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR',
     'TURNO_GESTIONAR', 'REPORTE_VER', 'REPORTE_EXPORTAR'
   )
   AND EXISTS (SELECT 1 FROM roles WHERE nombre = 'EDITOR')
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- CAJERO: punto de venta.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT (SELECT MAX(id) FROM roles WHERE nombre = 'CAJERO'), id
  FROM permisos
 WHERE codigo IN ('PRODUCTO_VER', 'VENTA_CREAR', 'VENTA_VER', 'VENTA_ANULAR', 'TURNO_GESTIONAR', 'REPORTE_VER')
   AND EXISTS (SELECT 1 FROM roles WHERE nombre = 'CAJERO')
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- INVENTARIO: categorias y productos.
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT (SELECT MAX(id) FROM roles WHERE nombre = 'INVENTARIO'), id
  FROM permisos
 WHERE codigo IN (
     'CATEGORIA_VER', 'CATEGORIA_CREAR', 'CATEGORIA_EDITAR', 'CATEGORIA_DESACTIVAR',
     'PRODUCTO_VER', 'PRODUCTO_CREAR', 'PRODUCTO_EDITAR', 'PRODUCTO_DESACTIVAR'
   )
   AND EXISTS (SELECT 1 FROM roles WHERE nombre = 'INVENTARIO')
 ON CONFLICT (rol_id, permiso_id) DO NOTHING;
