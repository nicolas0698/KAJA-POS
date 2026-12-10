-- ============================================================================
-- KAJA 0033_iva_mesas_default_off.sql
-- IVA DE MESAS Y PREFACTURAS DESACTIVADO POR DEFECTO.
--
-- El código ya no inserta `aplicar_iva=1` al abrir una mesa. Aquí se corrige
-- el DEFAULT de la tabla para cualquier inserción futura y se apagan las
-- mesas ABIERTAS que estén VACÍAS (no cambian totales en curso). Las mesas
-- abiertas con productos conservan su selección actual.
-- ============================================================================

ALTER TABLE preventas ALTER COLUMN aplicar_iva SET DEFAULT 0;
ALTER TABLE preventas ALTER COLUMN iva_tasa SET DEFAULT 0;

UPDATE preventas p
   SET aplicar_iva = 0, iva = 0, iva_tasa = 0
 WHERE p.estado = 'ABIERTA'
   AND p.aplicar_iva = 1
   AND NOT EXISTS (
     SELECT 1 FROM preventa_detalles d WHERE d.preventa_id = p.id
   );
