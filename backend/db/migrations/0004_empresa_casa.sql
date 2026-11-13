-- ============================================================================
-- KAJA 0004_empresa_casa.sql
-- Marca de "empresa casa matriz": la empresa interna de la plataforma (KAJA),
-- vinculada al usuario desarrollador para que pueda probar todo el sistema.
-- NO es un cliente: no se lista en la seccion Empresas y no se puede
-- eliminar ni desactivar.
-- Idempotente: se puede ejecutar varias veces sin duplicar.
-- ============================================================================

ALTER TABLE empresas ADD COLUMN IF NOT EXISTS es_casa smallint NOT NULL DEFAULT 0;
