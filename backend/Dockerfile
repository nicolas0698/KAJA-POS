# API KAJA sobre PostgreSQL (Express 5 + Node 22)
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Instalacion con pnpm + lockfile del workspace (build reproducible).
# Antes se usaba `npm install --omit=dev`, que ignoraba pnpm-lock.yaml.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/package.json
RUN corepack enable && pnpm install --filter @kaja/api... --frozen-lockfile --prod

COPY backend/ ./backend/

ENV PORT=3001
EXPOSE 3001

# Migraciones SQL y seeds viven en backend/db y backend/scripts: ya estan
# dentro de la imagen por el COPY de backend/.

WORKDIR /app/backend

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1

CMD ["node", "src/server.js"]
