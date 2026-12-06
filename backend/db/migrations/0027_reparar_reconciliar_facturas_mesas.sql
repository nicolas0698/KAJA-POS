-- ============================================================================
-- KAJA 0027_reparar_reconciliar_facturas_mesas.sql
-- Reparacion SEGURA para bases de datos que ya aplicaron la version defectuosa
-- de 0024 / 0026 (commit de Copilot 8135279 / 40fed98).
--
-- NO borra nada. Sin DELETE / DROP / TRUNCATE. No re-ajusta inventario.
-- Solo:
--   * limpia enlaces `preventas.venta_id` rotos o CROSS-EMPRESA (venta_id=NULL;
--     NO borra la venta, solo quita el enlace incorrecto),
--   * re-enlaza a la venta correcta de la MISMA empresa,
--   * crea la venta faltante si de verdad no existe (sin duplicar),
--   * completa venta_detalles / venta_pagos sin duplicar,
--   * NO toca cierres_caja, inventario, empresas ni usuarios. SQL portable.
--
-- NOTA: si la version defectuosa llego a crear ventas DUPLICADAS
-- (`numero_factura='FAC-PREVENTA-...'` / `client_uuid='preventa-...'`), esta
-- migracion NO las borra (tu regla: no eliminar datos). Quedan listadas para
-- revision manual con backup previo; nunca se elimina automaticamente.
-- ============================================================================

-- 1a. Quitar enlaces a venta inexistente (no borra venta).
UPDATE preventas
   SET venta_id = NULL
 WHERE venta_id IS NOT NULL
   AND venta_id NOT IN (SELECT v.id FROM ventas v);

-- 1b. Quitar enlaces CROSS-EMPRESA: venta_id apunta a venta de OTRA empresa.
UPDATE preventas
   SET venta_id = NULL
 WHERE venta_id IS NOT NULL
   AND venta_id IN (
       SELECT v.id FROM ventas v
        WHERE v.empresa_id <> preventas.empresa_id
   );

-- 2. Re-enlazar a la venta correcta de la MISMA empresa.
UPDATE preventas
   SET venta_id = (
       SELECT v.id FROM ventas v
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

-- 3. Crear venta faltante si NO existe ninguna (misma empresa, sin duplicar).
INSERT INTO ventas (
    empresa_id, usuario_id, numero_factura, caja, metodo_pago,
    subtotal, iva, iva_tasa, total, estado, fecha_creacion, client_uuid
)
SELECT
    p.empresa_id, p.usuario_id, 'FAC-PREVENTA-' || p.id::text, 'Caja principal', 'EFECTIVO',
    COALESCE(p.subtotal, 0), COALESCE(p.iva, 0), COALESCE(p.iva_tasa, 19), COALESCE(p.total, 0),
    'EMITIDA', COALESCE(p.fecha_cierre, p.fecha_creacion, now()), 'preventa-' || p.id::text
  FROM preventas p
 WHERE p.estado = 'CERRADA'
   AND p.venta_id IS NULL
   AND NOT EXISTS (
       SELECT 1 FROM ventas v
        WHERE v.empresa_id = p.empresa_id AND v.client_uuid = 'preventa-' || p.id::text
   )
   AND NOT EXISTS (
       SELECT 1 FROM ventas v
        WHERE v.empresa_id = p.empresa_id AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text
   )
ON CONFLICT (empresa_id, client_uuid) DO NOTHING;

-- 3b. Detalle sin duplicar.
INSERT INTO venta_detalles (
    venta_id, producto_id, codigo, nombre_producto, cantidad, precio_unitario, subtotal
)
SELECT v.id, d.producto_id, d.codigo, d.nombre_producto, d.cantidad, d.precio_unitario, d.subtotal
  FROM ventas v
  JOIN preventas p ON p.empresa_id = v.empresa_id AND v.client_uuid = 'preventa-' || p.id::text
  JOIN preventa_detalles d ON d.preventa_id = p.id
 WHERE p.estado = 'CERRADA'
   AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text
   AND NOT EXISTS (SELECT 1 FROM venta_detalles vd WHERE vd.venta_id = v.id);

-- 3c. Pago sin duplicar. Si existe venta_pagos real, no se toca.
INSERT INTO venta_pagos (venta_id, empresa_id, metodo_pago, monto)
SELECT v.id, v.empresa_id, v.metodo_pago, v.total
  FROM ventas v
  JOIN preventas p ON p.empresa_id = v.empresa_id AND v.client_uuid = 'preventa-' || p.id::text
 WHERE p.estado = 'CERRADA'
   AND v.numero_factura = 'FAC-PREVENTA-' || p.id::text
   AND NOT EXISTS (SELECT 1 FROM venta_pagos vp WHERE vp.venta_id = v.id);

-- 4. Enlazar (misma empresa).
UPDATE preventas
   SET venta_id = (
       SELECT v.id FROM ventas v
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
