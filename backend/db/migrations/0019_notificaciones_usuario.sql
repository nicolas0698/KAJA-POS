-- ============================================================================
-- KAJA 0019_notificaciones_usuario.sql
-- NOTIFICACIONES DIRIGIDAS.
-- usuario_id NULL  -> notificacion de empresa (a todos los usuarios).
-- usuario_id = X   -> notificacion solo para ese usuario (ej. factura de
--                     compra generada por un admin avisa al cajero, no al admin).
-- ============================================================================

ALTER TABLE notificaciones
  ADD COLUMN IF NOT EXISTS usuario_id integer;

CREATE INDEX IF NOT EXISTS idx_notificaciones_usuario ON notificaciones (empresa_id, usuario_id);

ALTER TABLE notificaciones
  ADD CONSTRAINT fk_notificaciones_usuario
  FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE;
