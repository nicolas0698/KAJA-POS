-- ============================================================================
-- KAJA 0026_reconciliar_facturas_mesas.sql
-- Reconciliacion segura de facturas historicas creadas desde mesas.
-- Es idempotente. NO borra nada (sin DELETE/DROP/TRUNCATE).
-- No crea ventas/detalles/pagos duplicados. No re-ajusta stock ni inventario.
--
-- FIX vs version del commit de Copilot 8135279 / 40fed98:
--  * TODO nombre calificado (preventas.*, v.*). Antes `id`/`empresa_id`
--    sueltos se resolvian a `ventas.*`, no a `preventas.*` -> correlacion
--    rota, `v.empresa_id = v.empresa_id` siempre TRUE (perdia filtro por
--    empresa), no idempotente, cross-empresa y duplicacion de ventas.
--  * Filtro por empresa + client_uuid + NOT EXISTS en cada paso.
--  * ON CONFLICT (empresa_id, client_uuid) DO NOTHING (unica de `ventas`).
--  * Incluye venta_detalles + venta_pagos para no dejar ventas huerfanas.
--  * No toca cierres_caja, inventario, empresas ni usuarios. SQL portable.
-- ============================================================================

-- 1. Vincular preventas cerradas con ventas existentes de la MISMA empresa.
UPDATE preventas
SET venta_id = (
  SELECT v.id
  FROM ventas v
  WHERE v.empresa_id = preventas.empresa_id
    AND v.client_uuid = 'preventa-' || preventas.id::text
  LIMIT 1
)
WHERE estado = 'CERRADA'
  AND venta_id IS NULL
  AND EXISTS (
    SELECT 1
    FROM ventas v
    WHERE v.empresa_id = preventas.empresa_id
      AND v.client_uuid = 'preventa-' || preventas.id::text
  );

-- 2. Crear ventas faltantes solo para preventas cerradas huerfanas (sin duplicar).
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
  p.empresa_id,
  p.usuario_id,
  'FAC-PREVENTA-' || p.id::text,
  'Caja principal',
  'EFECTIVO',
  COALESCE(p.subtotal, 0),
  COALESCE(p.iva, 0),
  COALESCE(p.iva_tasa, 19),
  COALESCE(p.total, 0),
  'EMITIDA',
  COALESCE(p.fecha_cierre, p.fecha_creacion, now()),
  'preventa-' || p.id::text
FROM preventas p
WHERE p.estado = 'CERRADA'
  AND p.venta_id IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM ventas v
    WHERE v.empresa_id = p.empresa_id
      AND v.client_uuid = 'preventa-' || p.id::text
  )
  AND NOT EXISTS (
    SELECT 1
    FROM ventas v
    WHERE v.empresa_id = p.empresa_id
      AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text
  )
ON CONFLICT (empresa_id, client_uuid) DO NOTHING;

-- 2b. Detalle para las ventas creadas (sin duplicar lineas).
INSERT INTO venta_detalles (
    venta_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal
)
SELECT
    v.id, d.producto_id, d.codigo, d.nombre_producto, d.cantidad, d.precio_unitario, d.subtotal
  FROM ventas v
  JOIN preventas p
    ON p.empresa_id = v.empresa_id
   AND v.client_uuid = 'preventa-' || p.id::text
  JOIN preventa_detalles d
    ON d.preventa_id = p.id
 WHERE p.estado = 'CERRADA'
   AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text
   AND NOT EXISTS (SELECT 1 FROM venta_detalles vd WHERE vd.venta_id = v.id);

-- 2c. Pago para las ventas creadas. Si existe venta_pagos real, no se toca.
INSERT INTO venta_pagos (venta_id, empresa_id, metodo_pago, monto)
SELECT v.id, v.empresa_id, v.metodo_pago, v.total
  FROM ventas v
  JOIN preventas p
    ON p.empresa_id = v.empresa_id
   AND v.client_uuid = 'preventa-' || p.id::text
 WHERE p.estado = 'CERRADA'
   AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text
   AND NOT EXISTS (SELECT 1 FROM venta_pagos vp WHERE vp.venta_id = v.id);

-- 3. Enlazar la venta con la preventa (misma empresa).
UPDATE preventas
SET venta_id = (
  SELECT v.id
  FROM ventas v
  WHERE v.empresa_id = preventas.empresa_id
    AND v.client_uuid = 'preventa-' || preventas.id::text
  LIMIT 1
)
WHERE estado = 'CERRADA'
  AND venta_id IS NULL
  AND EXISTS (
    SELECT 1
    FROM ventas v
    WHERE v.empresa_id = preventas.empresa_id
      AND v.client_uuid = 'preventa-' || preventas.id::text
  );
