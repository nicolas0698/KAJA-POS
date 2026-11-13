-- ============================================================================
-- KAJA 0007_fix_permisos_roles.sql
-- Reasigna los permisos por rol con la matriz diferenciada correcta.
-- Elimina la asignacion anterior (donde ADMINISTRADOR y EDITOR tenian todos)
-- y reinserta la nueva. Idempotente.
-- ============================================================================
DELETE FROM rol_permisos;

INSERT INTO rol_permisos (rol_id, permiso_id) VALUES
  /* DESARROLLADOR y DEVELOPER: plataforma completa (todos) */
  (5,1),(5,2),(5,3),(5,4),(5,5),(5,6),(5,7),(5,8),(5,9),(5,10),(5,11),
  (5,12),(5,13),(5,14),(5,15),(5,16),(5,17),(5,18),(5,19),(5,20),(5,21),
  (6,1),(6,2),(6,3),(6,4),(6,5),(6,6),(6,7),(6,8),(6,9),(6,10),(6,11),
  (6,12),(6,13),(6,14),(6,15),(6,16),(6,17),(6,18),(6,19),(6,20),(6,21),
  /* ADMINISTRADOR: todo excepto crear/editar empresas */
  (1,1),(1,4),(1,5),(1,6),(1,7),(1,8),(1,9),(1,10),(1,11),
  (1,12),(1,13),(1,14),(1,15),(1,16),(1,17),(1,18),(1,19),(1,20),(1,21),
  /* EDITOR: productos, categorias, ventas, reportes, turnos (sin empresas/usuarios) */
  (4,8),(4,9),(4,10),(4,11),(4,12),(4,13),(4,14),(4,15),
  (4,16),(4,17),(4,18),(4,19),(4,20),(4,21),
  /* CAJERO: punto de venta */
  (2,12),(2,16),(2,17),(2,18),(2,19),(2,20),
  /* INVENTARIO: categorias y productos */
  (3,8),(3,9),(3,10),(3,11),(3,12),(3,13),(3,14),(3,15);
