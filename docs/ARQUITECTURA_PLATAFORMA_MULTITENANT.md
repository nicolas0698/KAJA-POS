# Arquitectura de plataforma y multitenencia (KAJA)

Documento de referencia para evolucionar KAJA hacia un modelo con **desarrollador/plataforma total**, gestión centralizada de empresas y, a futuro, **aislamiento por base de datos por empresa**.

## 1. Estado actual (resumen)

- **Modelo:** multitenencia lógica en una sola base de datos PostgreSQL, con aislamiento por `empresa_id`.
- **Roles clave:** `DESARROLLADOR`/`DEVELOPER` (plataforma), `ADMINISTRADOR`, `CAJERO`, `INVENTARIO`, `EDITOR`.
- **Alta de empresa:** `POST /api/empresas` (solo desarrollador). Crea la empresa y su usuario administrador inicial en una transacción (`services/empresa.service.js`).
- **Alta de usuarios por empresa:** `POST /api/usuarios` (roles: `ADMINISTRADOR`, `CAJERO`, `INVENTARIO`, `EDITOR`; `DESARROLLADOR`/`DEVELOPER` solo los asigna un desarrollador), sujeto a permisos y límites por plan.
- **Planes/límites:** FREE/PRO con enforcement en backend: `requirePlan('PRO')` en `/api/turnos`, `LIMITE_USUARIOS` en `POST /api/usuarios` y `LIMITE_PRODUCTOS` en `POST /api/productos` + importación. Las exportaciones XLSX se rigen por `REPORTE_EXPORTAR`, no por el plan.
- **Esquema:** migraciones versionadas en `backend/db/migrations/` aplicadas por `backend/src/db/migrate.js` (`pnpm migrate` o `MIGRATE_ON_BOOT`); en desarrollo con `USE_PG_MEM=true` se aplican al arrancar.

### Fortalezas
- Operación simple, migraciones y backups centralizados.
- Aislamiento por `empresa_id` ya presente en la mayor parte del dominio.

### Riesgos y limitaciones
- Alta concentración de privilegios en el rol desarrollador (requiere auditoría y controles).
- Una sola BD implica vecindad ruidosa y mayor impacto ante errores de filtrado.
- Clientes con requisitos de aislamiento/compliance pueden exigir separación física.

## 2. Objetivo: “Desarrollador total” (plataforma)

Separar claramente dos planos:

1. **Control plane (plataforma)**
   - Actores: `DESARROLLADOR`/`DEVELOPER` (y futuro `PLATFORM_OWNER`).
   - Responsabilidades: crear/gestionar empresas, planes y límites, soporte, observabilidad, acciones administrativas globales.

2. **Data plane (operación por empresa)**
   - Actores: `ADMINISTRADOR`, `CAJERO`, `INVENTARIO`, etc.
   - Responsabilidades: operación diaria de su empresa (inventario, ventas, usuarios de su tenant, turnos/reportes según plan).

### Controles recomendados (hardening)
- Auditoría obligatoria de acciones privilegiadas (crear empresa, cambiar plan/límites, crear/desactivar/resetear usuarios, accesos de soporte).
- MFA y sesiones con vida acotada para cuentas de plataforma.
- Confirmación explícita para acciones destructivas (eliminar empresa, purgas).
- (Opcional) Impersonación controlada: token temporal con motivo y traza en auditoría.
- Principio de mínimo privilegio: cuentas de plataforma separadas de cuentas operativas.

## 3. Flujos de alta

### 3.1 Crear empresa
- **Quién:** desarrollador/plataforma.
- **Entrada:** datos de empresa (nombre, NIT, plan/límites) + datos del administrador inicial.
- **Resultado (actual):** empresa + admin creados en la misma BD; se siembran estructuras base necesarias.
- **Mejoras sugeridas:** activación por invitación/enlace de primer acceso en lugar de compartir contraseña en texto plano; validar dominio de correo/contacto.

### 3.2 Crear cajero o admin por empresa
- **Quién:** administrador de la empresa (dentro de su tenant) o desarrollador/plataforma (soporte/onboarding).
- **Roles típicos:** `ADMINISTRADOR`, `CAJERO`, `INVENTARIO`.
- **Reglas:** validar permisos, unicidad de usuario, contraseña segura y límites por plan.
- **Mejora incremental implementada (backend):** los endpoints de usuarios permiten que un `DESARROLLADOR` indique `empresa_id` (query/body) para listar/crear/editar/cambiar estado o contraseña de usuarios en una empresa específica, manteniendo el alcance por empresa para usuarios no desarrolladores.

## 4. Estrategia de datos: BD compartida vs BD por empresa

### Opción A — BD compartida con `empresa_id` (corto/mediano plazo, recomendada inicialmente)
- **Ventajas:** simplicidad operativa, menor costo, despliegue y migraciones únicas.
- **Requisitos de robustez:**
  - Forzar contexto de tenant en todas las consultas (nunca confiar en IDs enviados sin validar alcance).
  - Índices por `empresa_id` en tablas de alto tráfico.
  - Límites y cuotas por plan (usuarios, productos, exportaciones, reportes, almacenamiento).
  - Pruebas de aislamiento entre empresas.

### Opción B — Base de datos por empresa (aislamiento fuerte, mediano/largo plazo)
- **Ventajas:** aislamiento de datos/rendimiento, backup/restore por tenant, posibilidad de mover clientes a infraestructura dedicada.
- **Costos:** mayor complejidad (provisioning, migraciones en N BDs, pools de conexión, observabilidad, jobs).
- **Arquitectura propuesta:**
  - **BD central (control plane / catálogo):** tenants/empresas, estado, plan, límites, metadatos de conexión, usuarios de plataforma, auditoría global, facturación.
  - **BD por tenant (data plane):** esquema operativo (usuarios de empresa, productos, ventas, turnos, movimientos, etc.).
  - **Enrutamiento de conexión por solicitud:** resolver `tenant_id/empresa_id` → obtener configuración/pool de la BD del tenant.
  - **Provisioning automatizado al crear empresa:** crear BD/esquema, aplicar migraciones, sembrar roles/permisos/categorías base, crear admin inicial y registrar el tenant en el catálogo.
  - **Migraciones:** pipeline que aplique cambios de esquema a todas las BDs tenant (con control de versión por tenant y reintentos).

### Opción C — Esquema por empresa (intermedio)
- Útil en algunos motores/entornos; depende del proveedor y de límites operativos. Evaluar compatibilidad con el hosting objetivo.

## 5. Plan de implementación por fases

### Fase 1 — Consolidación sobre BD compartida
- Endurecer aislamiento por `empresa_id` y cobertura de permisos.
- Completar auditoría de acciones de plataforma y de empresa.
- Consolidar consola/flujo de desarrollador para: crear empresas, gestionar planes, y crear usuarios (admin/cajero/inventario) por empresa.
- Documentar runbooks de soporte (reset de credenciales, alta/baja de empresas).

### Fase 2 — Abstracción de tenant (preparación)
- Introducir una capa de “contexto de tenant” y resolución de conexión (aunque hoy apunte a una sola BD).
- Parametrizar acceso a datos para desacoplar lógica de negocio de la ubicación física de la BD.
- Estandarizar migraciones y semillas como artefactos reutilizables por tenant.

### Fase 3 — BD por empresa (cuando el negocio lo requiera)
- Implementar BD catálogo (control plane) y provisioning.
- Enrutador de conexiones y gestión de pools por tenant.
- Estrategia híbrida posible: clientes FREE en BD compartida y clientes PRO/enterprise en BD dedicada.
- Herramientas de migración de un tenant desde BD compartida a BD dedicada.

## 6. Consideraciones operativas

- **Seguridad:** secretos por entorno, rotación de credenciales, TLS a BD en producción (`DATABASE_SSL`), mínimo privilegio en cuentas de BD.
- **Backups y recuperación:** políticas por tenant si hay BD dedicada; pruebas periódicas de restore.
- **Observabilidad:** métricas y logs etiquetados por `empresa_id/tenant_id`.
- **Cumplimiento:** retención/borrado de datos por empresa y trazabilidad de accesos.

## 7. Decisiones abiertas

- Proveedor/estrategia para BD por empresa en entorno de bajo costo (creación dinámica, límites de instancias).
- Modelo comercial: qué capacidades quedan en FREE vs PRO (p.ej. aislamiento dedicado solo PRO).
- Mecanismo de invitación/onboarding y recuperación de credenciales sin exponer contraseñas.
