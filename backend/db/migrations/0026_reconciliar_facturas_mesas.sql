-- ============================================================================
-- KAJA 0026_reconciliar_facturas_mesas.sql
-- Reconciliacion segura de facturas historicas creadas desde mesas.
-- Es idempotente: no crea ventas, detalles ni pagos duplicados.
-- No vuelve a ajustar stock ni movimientos de inventario.
-- ============================================================================

-- 1. Vincular preventas cerradas con ventas existentes de la misma empresa.
UPDATE preventas
SET venta_id = (
  SELECT v.id
  FROM ventas v
  WHERE v.empresa_id = empresa_id
    AND v.client_uuid = 'preventa-' || id::text
  LIMIT 1
)
WHERE estado = 'CERRADA'
  AND venta_id IS NULL
  AND EXISTS (
    SELECT 1
    FROM ventas v
    WHERE v.empresa_id = empresa_id
      AND v.client_uuid = 'preventa-' || id::text
  );

-- 2. Crear ventas faltantes solo para preventas cerradas huérfanas.
INSERT INTO ventas (
  empresa_id,
  usuario_id,
  numero_factura,
  caja,
  metodo_pago,
  subtotal,
  iva,
  iva_tasa,
  total,
  estado,
  fecha_creacion,
  client_uuid
)
SELECT
  empresa_id,
  usuario_id,
  'FAC-PREVENTA-' || id::text,
  'Caja principal',
  'EFECTIVO',
  COALESCE(subtotal, 0),
  COALESCE(iva, 0),
  COALESCE(iva_tasa, 19),
  COALESCE(total, 0),
  'EMITIDA',
  COALESCE(fecha_cierre, fecha_creacion, now()),
  'preventa-' || id::text
FROM preventas
WHERE estado = 'CERRADA'
  AND venta_id IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM ventas v
    WHERE v.empresa_id = empresa_id
      AND v.client_uuid = 'preventa-' || id::text
  )
  AND NOT EXISTS (
    SELECT 1
    FROM ventas v
    WHERE v.empresa_id = empresa_id
      AND v.numero_factura = 'FAC-PREVENTA-' || id::text
  );

-- 3. Enlazar la venta creada con la preventa.
UPDATE preventas
SET venta_id = (
  SELECT v.id
  FROM ventas v
  WHERE v.empresa_id = empresa_id
    AND v.client_uuid = 'preventa-' || id::text
  LIMIT 1
)
WHERE estado = 'CERRADA'
  AND venta_id IS NULL
  AND EXISTS (
    SELECT 1
    FROM ventas v
    WHERE v.empresa_id = empresa_id
      AND v.client_uuid = 'preventa-' || id::text
  );
