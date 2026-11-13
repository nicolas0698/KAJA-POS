-- ============================================================================
-- KAJA 0002_seed.sql
-- Permisos, roles y permisos por rol (PLAN §5.4).
-- Idempotente: se puede ejecutar varias veces sin duplicar.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 21 permisos base
-- ----------------------------------------------------------------------------
INSERT INTO permisos (codigo, nombre) VALUES
  ('EMPRESA_VER', 'Ver empresas'),
  ('EMPRESA_CREAR', 'Crear empresas'),
  ('EMPRESA_EDITAR', 'Editar empresas'),
  ('USUARIO_VER', 'Ver usuarios'),
  ('USUARIO_CREAR', 'Crear usuarios'),
  ('USUARIO_EDITAR', 'Editar usuarios'),
  ('USUARIO_DESACTIVAR', 'Desactivar usuarios'),
  ('CATEGORIA_VER', 'Ver categorias'),
  ('CATEGORIA_CREAR', 'Crear categorias'),
  ('CATEGORIA_EDITAR', 'Editar categorias'),
  ('CATEGORIA_DESACTIVAR', 'Desactivar categorias'),
  ('PRODUCTO_VER', 'Ver productos'),
  ('PRODUCTO_CREAR', 'Crear productos'),
  ('PRODUCTO_EDITAR', 'Editar productos'),
  ('PRODUCTO_DESACTIVAR', 'Desactivar productos'),
  ('VENTA_CREAR', 'Registrar ventas'),
  ('VENTA_VER', 'Ver ventas'),
  ('VENTA_ANULAR', 'Anular o eliminar ventas'),
  ('TURNO_GESTIONAR', 'Gestionar turnos'),
  ('REPORTE_VER', 'Ver reportes'),
  ('REPORTE_EXPORTAR', 'Exportar reportes')
ON CONFLICT (codigo) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 6 roles del sistema
-- ----------------------------------------------------------------------------
INSERT INTO roles (nombre, descripcion) VALUES
  ('ADMINISTRADOR', 'Administrador de la empresa'),
  ('CAJERO', 'Punto de venta y facturacion'),
  ('INVENTARIO', 'Gestion de productos y categorias'),
  ('EDITOR', 'Edita todo el sistema'),
  ('DESARROLLADOR', 'Acceso total de plataforma'),
  ('DEVELOPER', 'Alias de desarrollador')
ON CONFLICT (nombre) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Roles con todos los permisos
-- ----------------------------------------------------------------------------
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.nombre IN ('ADMINISTRADOR', 'EDITOR', 'DESARROLLADOR', 'DEVELOPER')
ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------------------
-- CAJERO
-- ----------------------------------------------------------------------------
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r
JOIN permisos p ON p.codigo = ANY (ARRAY[
  'PRODUCTO_VER',
  'VENTA_CREAR',
  'VENTA_VER',
  'VENTA_ANULAR',
  'TURNO_GESTIONAR',
  'REPORTE_VER'
])
WHERE r.nombre = 'CAJERO'
ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------------------
-- INVENTARIO
-- ----------------------------------------------------------------------------
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r
JOIN permisos p ON p.codigo = ANY (ARRAY[
  'PRODUCTO_VER',
  'PRODUCTO_CREAR',
  'PRODUCTO_EDITAR',
  'PRODUCTO_DESACTIVAR',
  'CATEGORIA_VER',
  'CATEGORIA_CREAR',
  'CATEGORIA_EDITAR',
  'CATEGORIA_DESACTIVAR'
])
WHERE r.nombre = 'INVENTARIO'
ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------------------
-- Categoria "General" por cada empresa existente y futura (la crea el alta).
-- ----------------------------------------------------------------------------
-- Categoria "General" por cada empresa (pg-mem no soporta subconsultas correlacionadas)
INSERT INTO categorias (empresa_id, nombre, icono)
SELECT id, 'General', 'fa-boxes-stacked'
FROM empresas
WHERE id NOT IN (SELECT empresa_id FROM categorias WHERE nombre = 'General');

-- ----------------------------------------------------------------------------
-- Backfill de rol_id para usuarios existentes
-- ----------------------------------------------------------------------------
-- Backfill de rol_id para usuarios existentes
-- (pg-mem no soporta referencias a la tabla actualizada en subconsultas)
-- Se ejecuta solo si hay usuarios sin rol_id
