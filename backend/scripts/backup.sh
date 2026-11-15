#!/usr/bin/env bash
# ==========================================================================
# BACKUP DE POSTGRESQL PARA KAJA
# --------------------------------------------------------------------------
# Uso manual:
#   bash backend/scripts/backup.sh
# Cron sugerido (todos los dias 02:00):
#   0 2 * * * /opt/kaja/backend/scripts/backup.sh >> /var/log/kaja-backup.log 2>&1
#
# Detecta automaticamente el modo de despliegue:
#   - Docker Compose:  docker exec kaja-db pg_dump ...
#   - systemd (host):  usa DATABASE_URL de /opt/kaja/backend/.env
#
# Retencion: 7 backups diarios + los hechos en domingo hasta 28 dias.
# ==========================================================================
set -euo pipefail

RETENCION_DIAS="${RETENCION_DIAS:-7}"
BACKUP_DIR="${BACKUP_DIR:-/opt/kaja/backups}"
APP_DIR="${APP_DIR:-/opt/kaja}"

mkdir -p "$BACKUP_DIR"

FECHA="$(date +%F_%H%M)"
ARCHIVO="$BACKUP_DIR/kaja-$FECHA.sql.gz"

if docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^kaja-db$'; then
  echo "==> backup via docker exec (contenedor kaja-db)"
  docker exec kaja-db pg_dump -U "${POSTGRES_USER:-kaja}" -d "${POSTGRES_DB:-kaja}" | gzip > "$ARCHIVO"
else
  echo "==> backup via pg_dump (PostgreSQL local)"
  if [ -f "$APP_DIR/backend/.env" ]; then
    set -a
    # shellcheck disable=SC1091
    . "$APP_DIR/backend/.env"
    set +a
  fi
  URL="${DATABASE_URL:-postgres://kaja:kaja@localhost:5432/kaja}"
  pg_dump "$URL" | gzip > "$ARCHIVO"
fi

if [ ! -s "$ARCHIVO" ]; then
  rm -f "$ARCHIVO"
  echo "ERROR: el backup salio vacio ($ARCHIVO)" >&2
  exit 1
fi

echo "[$(date '+%F %T')] Backup creado: $ARCHIVO ($(du -h "$ARCHIVO" | cut -f1))"

# --- Retencion ---
# - menor a RETENCION_DIAS dias: siempre se conserva
# - mayor a RETENCION_DIAS: solo se conservan los creados en domingo (semanales)
# - mayor a 28 dias: se borra todo
for f in "$BACKUP_DIR"/kaja-*.sql.gz; do
  [ -e "$f" ] || continue
  mtime="$(stat -c %Y "$f")"
  edad=$(( ( $(date +%s) - mtime ) / 86400 ))
  dia_semana="$(date -d "@$mtime" +%u)"   # 1=lunes ... 7=domingo
  if [ "$edad" -gt 28 ] || { [ "$edad" -gt "$RETENCION_DIAS" ] && [ "$dia_semana" -ne 7 ]; }; then
    rm -f "$f"
    echo "Backup antiguo eliminado: $f"
  fi
done

echo "Listo. Backups en disco: $(ls -1 "$BACKUP_DIR"/kaja-*.sql.gz 2>/dev/null | wc -l)"
