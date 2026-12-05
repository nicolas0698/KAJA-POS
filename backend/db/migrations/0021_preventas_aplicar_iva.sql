-- ============================================================================
-- KAJA 0021_preventas_aplicar_iva.sql
-- IVA SELECCIONABLE EN MESAS: la preventa deja de aplicar IVA automaticamente.
-- `aplicar_iva` decide si el total de la mesa incluye IVA (tasa empresa.iva_tasa).
-- DEFAULT 1 no pierde IVA en mesas ya creadas; las mesas NUEVAS que abre el
-- POS se crean con aplicar_iva=0 (no automatico) y el usuario lo activa con el
-- boton. `iva_tasa=0` y `iva=0` en `preventas` cuando no aplica.
-- ============================================================================

ALTER TABLE preventas ADD COLUMN IF NOT EXISTS aplicar_iva smallint NOT NULL DEFAULT 1;
