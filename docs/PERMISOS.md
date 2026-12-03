# Permisos y roles

## Roles
`ADMINISTRADOR`, `CAJERO`, `INVENTARIO`, `DESARROLLADOR`, `EDITOR`, `DEVELOPER`.

## Reglas
- Solo `DESARROLLADOR`/`DEVELOPER` tienen bypass total. `ADMINISTRADOR` y `EDITOR` usan los permisos sembrados (`rol_permisos`).
- Solo `DESARROLLADOR`/`DEVELOPER` crean empresas, editan roles y cambian planes.
- Un `ADMINISTRADOR` solo gestiona **su** empresa (`empresa_id` del JWT).
- El plan se lee de la BD en cada petición, **no viaja en el JWT**.
- Toda consulta filtra por `empresa_id` salvo roles/permisos (globales).

## Permisos base (21)
```
EMPRESA_VER, EMPRESA_CREAR, EMPRESA_EDITAR,
USUARIO_VER, USUARIO_CREAR, USUARIO_EDITAR, USUARIO_DESACTIVAR,
CATEGORIA_VER, CATEGORIA_CREAR, CATEGORIA_EDITAR, CATEGORIA_DESACTIVAR,
PRODUCTO_VER, PRODUCTO_CREAR, PRODUCTO_EDITAR, PRODUCTO_DESACTIVAR,
VENTA_CREAR, VENTA_VER, VENTA_ANULAR,
TURNO_GESTIONAR, REPORTE_VER, REPORTE_EXPORTAR
```
