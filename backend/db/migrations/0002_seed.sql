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
-- Permisos por rol.
-- Portable: pg-mem evalua mal INSERT..SELECT con joins multi-tabla
-- (duplica la fila -> "duplicate key"). Los ids son deterministas porque
-- permisos/roles se insertan justo arriba en orden (1..21 y 1..6), asi que
-- la matriz se escribe con pares explicitos. En pg-mem se re-seedea en
-- cada reinicio, igual que todo el esquema; en PostgreSQL real corre una
-- sola vez.
--   Roles: 1 ADMINISTRADOR, 2 CAJERO, 3 INVENTARIO, 4 EDITOR,
--          5 DESARROLLADOR, 6 DEVELOPER
--   Permisos: 1-11 empresa/usuario/categoria, 12-15 producto,
--             16-18 venta, 19 turnos, 20-21 reportes
-- ----------------------------------------------------------------------------
DELETE FROM rol_permisos;

INSERT INTO rol_permisos (rol_id, permiso_id) VALUES
  /* DESARROLLADOR y DEVELOPER: plataforma completa (todos) */
  (5,1),(5,2),(5,3),(5,4),(5,5),(5,6),(5,7),(5,8),(5,9),(5,10),(5,11),
  (5,12),(5,13),(5,14),(5,15),(5,16),(5,17),(5,18),(5,19),(5,20),(5,21),
  (6,1),(6,2),(6,3),(6,4),(6,5),(6,6),(6,7),(6,8),(6,9),(6,10),(6,11),
  (6,12),(6,13),(6,14),(6,15),(6,16),(6,17),(6,18),(6,19),(6,20),(6,21),
  /* ADMINISTRADOR: todo excepto crear/editar empresas (solo su empresa) */
  (1,1),(1,4),(1,5),(1,6),(1,7),(1,8),(1,9),(1,10),(1,11),
  (1,12),(1,13),(1,14),(1,15),(1,16),(1,17),(1,18),(1,19),(1,20),(1,21),
  /* EDITOR: productos, categorias, ventas, reportes, turnos (sin empresas/usuarios) */
  (4,8),(4,9),(4,10),(4,11),(4,12),(4,13),(4,14),(4,15),
  (4,16),(4,17),(4,18),(4,19),(4,20),(4,21),
  /* CAJERO: punto de venta */
  (2,12),(2,16),(2,17),(2,18),(2,19),(2,20),
  /* INVENTARIO: categorias y productos */
  (3,8),(3,9),(3,10),(3,11),(3,12),(3,13),(3,14),(3,15);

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
