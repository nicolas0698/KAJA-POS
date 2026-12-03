-- Venta offline: identificador generado POR EL CLIENTE para que el reenvio
-- de la cola (tras una caida de internet) nunca duplique la factura.
-- El frontend envia client_uuid en POST /api/ventas; si ya existe esa venta
-- para la empresa, el backend devuelve la existente en vez de crear otra.
ALTER TABLE ventas ADD COLUMN client_uuid varchar(64);

-- Unica por empresa: NULL (ventas creadas sin cola offline) no colisiona.
CREATE UNIQUE INDEX IF NOT EXISTS uk_ventas_empresa_client_uuid
  ON ventas (empresa_id, client_uuid);
