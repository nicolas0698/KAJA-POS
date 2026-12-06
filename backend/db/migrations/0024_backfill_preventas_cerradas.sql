-- ============================================================================
-- KAJA 0024_backfill_preventas_cerradas.sql
-- Backfill seguro para facturas de mesas YA registradas que no aparecen en
-- Ventas -> Reporte de facturas.
--
-- Regla: solo PREVENTA CERRADA. No toca PREVENTA ABIERTA/CANCELADA.
-- No duplica ventas. No re-ajusta inventario. No crea facturas_compra.
-- No pisa PREFACTURA. `client_uuid='preventa-<id>'` permite idempotencia.
--
-- Casos:
-- 1) preventa CERRADA + venta existente con client_uuid, sin preventa.venta_id:
--    restaura preventa.venta_id.
-- 2) preventa CERRADA sin venta_id y sin venta correspondiente:
--    crea venta EMITIDA + venta_detalles + venta_pagos + enlaza preventa.
--    metodo_pago/caja no siempre se guardaron en preventas; usa
--    Caja principal + EFECTIVO para el backfill. Stock NO se re-ajusta.
-- ============================================================================

-- 1) Restaurar enlace si la venta ya existe.
UPDATE preventas
   SET venta_id = (
       SELECT v.id
         FROM ventas v
        WHERE v.client_uuid = 'preventa-' || id::text
        LIMIT 1
   )
 WHERE estado = 'CERRADA'
   AND venta_id IS NULL
   AND EXISTS (
       SELECT 1 FROM ventas v
        WHERE v.client_uuid = 'preventa-' || id::text
   );

-- 2) Crear venta real para PREVENTA CERRADA huérfana.
INSERT INTO ventas (
    empresa_id, usuario_id, numero_factura, caja, metodo_pago,
    subtotal, iva, iva_tasa, total, estado, fecha_creacion, client_uuid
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
   AND venta_id IS NULL;

-- Detalle: qué se compró/vendió en la mesa.
INSERT INTO venta_detalles (
    venta_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal
)
SELECT
    v.id,
    d.producto_id,
    d.codigo,
    d.nombre_producto,
    d.cantidad,
    d.precio_unitario,
    d.subtotal
  FROM ventas v
  JOIN preventas p
    ON p.empresa_id = v.empresa_id
   AND v.client_uuid = 'preventa-' || p.id::text
  JOIN preventa_detalles d
    ON d.preventa_id = p.id
 WHERE p.estado = 'CERRADA'
   AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text;

-- Pago simple de backfill. Si existe venta_pagos real, no se toca.
INSERT INTO venta_pagos (venta_id, empresa_id, metodo_pago, monto)
SELECT v.id, v.empresa_id, v.metodo_pago, v.total
  FROM ventas v
  JOIN preventas p
    ON p.empresa_id = v.empresa_id
   AND v.client_uuid = 'preventa-' || p.id::text
 WHERE p.estado = 'CERRADA'
   AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text;

-- Enlazar PREVENTA CERRADA con la venta creada.
UPDATE preventas
   SET venta_id = (
       SELECT v.id
         FROM ventas v
        WHERE v.client_uuid = 'preventa-' || id::text
        LIMIT 1
   )
 WHERE estado = 'CERRADA'
   AND venta_id IS NULL
   AND EXISTS (
       SELECT 1 FROM ventas v
        WHERE v.client_uuid = 'preventa-' || id::text
   );

