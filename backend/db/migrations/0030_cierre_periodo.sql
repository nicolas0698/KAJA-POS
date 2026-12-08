-- Cierre de caja POR PERIODO: cada cierre cubre TODO lo vendido desde el
-- cierre anterior hasta el momento de cerrar (no un dia calendario).
-- Asi las ventas de la noche anterior (tras cerrar a las 02:00) entran en el
-- siguiente cierre y nada queda "huerfano" fuera de todo rango.
--
-- Compatibilidad (pg-mem en dev NO soporta subconsultas correlionadas, LAG
-- ni casts date->text):
--  - `periodo_hasta` de los cierres existentes = su propia fecha_creacion:
--    con eso el encadenamiento nuevo parte del ultimo cierre real.
--  - `periodo_desde` del PREVIO se resuelve con auto-join + GROUP BY; el
--    primer cierre de cada empresa queda NULL (el frontend muestra el dia
--    de `fecha` como alternativa).
--  - Ambos backfills son idempotentes (guardas `IS NULL`).

ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS periodo_desde timestamptz;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS periodo_hasta timestamptz;

-- 1) Backfill: hasta = momento en que se registro el cierre.
UPDATE cierres_caja
   SET periodo_hasta = fecha_creacion
 WHERE periodo_hasta IS NULL
   AND tipo = 'CIERRE'
   AND fecha_creacion IS NOT NULL;

-- 2) Backfill: desde = creacion del cierre PREVIO de la misma empresa
--    (auto-join; sin LAG/correlacion para que funcione en pg-mem).
UPDATE cierres_caja
   SET periodo_desde = v.previo
  FROM (
    SELECT a.id, MAX(b.fecha_creacion) AS previo
      FROM cierres_caja a
      INNER JOIN cierres_caja b
        ON b.empresa_id = a.empresa_id
       AND b.tipo = 'CIERRE'
       AND (b.fecha_creacion < a.fecha_creacion
            OR (b.fecha_creacion = a.fecha_creacion AND b.id < a.id))
     WHERE a.tipo = 'CIERRE'
     GROUP BY a.id
  ) v
 WHERE cierres_caja.id = v.id
   AND cierres_caja.periodo_desde IS NULL;

-- 3) INVARIANTE: un solo CIERRE puede INICIAR un periodo dado. Si dos
--    cierres concurrentes calculan el mismo `periodo_desde`, el segundo
--    recibe violacion de unico y el modelo la traduce a HTTP 409.
--    Excluye NULL (cierres legacy cuyo `desde` no se pudo determinar).
CREATE UNIQUE INDEX IF NOT EXISTS uq_cierres_caja_periodo
  ON cierres_caja (empresa_id, periodo_desde)
 WHERE tipo = 'CIERRE' AND periodo_desde IS NOT NULL;

-- Buscar el ultimo cierre de la empresa rapido (periodo abierto).
CREATE INDEX IF NOT EXISTS idx_cierres_caja_empresa_periodo
  ON cierres_caja (empresa_id, tipo, fecha_creacion DESC);
