-- ============================================================================
-- KAJA 0024_backfill_preventas_cerradas.sql
-- Backfill seguro para facturas de mesas YA registradas que no aparecen en
-- Ventas -> Reporte de facturas.
--
-- Regla: solo PREVENTA CERRADA. No toca PREVENTA ABIERTA/CANCELADA.
-- NO borra nada. No duplica ventas/detalles/pagos. No re-ajusta inventario.
-- No crea facturas_compra. `client_uuid='preventa-<id>'` permite idempotencia.
--
-- FIX (vs version Copilot): TODO nombre va CALIFICADO (preventas.*, p.*, v.*)
-- dentro de subconsultas. Antes `id`/`empresa_id` sueltos se resolvian a
-- `ventas.*`, no a `preventas.*`, lo que rompia la correlacion, perdia el
-- filtro por empresa y duplicaba. Ahora se filtra por empresa + client_uuid +
-- NOT EXISTS + ON CONFLICT (empresa_id, client_uuid). SQL portable.
-- ============================================================================

-- 1) Restaurar enlace si la venta ya existe (misma empresa).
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
       SELECT 1 FROM ventas v
        WHERE v.empresa_id = preventas.empresa_id
          AND v.client_uuid = 'preventa-' || preventas.id::text
   );

-- 2) Crear venta real para PREVENTA CERRADA huerfana (sin duplicar).
INSERT INTO ventas (
    empresa_id, usuario_id, numero_factura, caja, metodo_pago,
    subtotal, iva, iva_tasa, total, estado, fecha_creacion, client_uuid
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
       SELECT 1 FROM ventas v
        WHERE v.empresa_id = p.empresa_id
          AND v.client_uuid = 'preventa-' || p.id::text
   )
   AND NOT EXISTS (
       SELECT 1 FROM ventas v
        WHERE v.empresa_id = p.empresa_id
          AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text
   )
ON CONFLICT (empresa_id, client_uuid) DO NOTHING;

-- Detalle: que se compro/vendio en la mesa (sin duplicar lineas).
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
   AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text
   AND NOT EXISTS (SELECT 1 FROM venta_detalles vd WHERE vd.venta_id = v.id);

-- Pago simple de backfill. Si existe venta_pagos real, no se toca.
INSERT INTO venta_pagos (venta_id, empresa_id, metodo_pago, monto)
SELECT v.id, v.empresa_id, v.metodo_pago, v.total
  FROM ventas v
  JOIN preventas p
    ON p.empresa_id = v.empresa_id
   AND v.client_uuid = 'preventa-' || p.id::text
 WHERE p.estado = 'CERRADA'
   AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text
   AND NOT EXISTS (SELECT 1 FROM venta_pagos vp WHERE vp.venta_id = v.id);

-- Enlazar PREVENTA CERRADA con la venta creada (misma empresa).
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
       SELECT 1 FROM ventas v
        WHERE v.empresa_id = preventas.empresa_id
          AND v.client_uuid = 'preventa-' || preventas.id::text
   );
