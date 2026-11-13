#!/usr/bin/env bash
set -euo pipefail

APP_DIR=/opt/kaja
cd "$APP_DIR"

echo "==> git pull"
git pull --ff-only

echo "==> install backend"
cd backend
pnpm install --frozen-lockfile

echo "==> migrate"
pnpm migrate

echo "==> seed prod (idempotente)"
pnpm seed:prod

echo "==> build frontend"
cd ../frontend
pnpm install --frozen-lockfile
pnpm build

echo "==> restart api"
sudo systemctl restart kaja-api

echo "==> reload nginx"
sudo systemctl reload nginx

echo "==> done"
