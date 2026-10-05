# ==========================================================
# KAJA - Imagen de produccion (sirve para Railway y servidor propio)
# Construye backend + frontend en una sola imagen.
#
# Construir y ejecutar en local:
#   docker build -t kaja .
#   docker run -p 3000:3000 --env-file backend/.env kaja
#
# En Railway: detects este Dockerfile automaticamente (deja el
# Root Directory en la raiz del repo).
# ==========================================================

# --- ETAPA 1: dependencias (se cachea mientras no cambie package.json) ---
FROM node:20-alpine AS deps
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --omit=dev

# --- ETAPA 2: ejecucion ---
FROM node:20-alpine
WORKDIR /app

# node:alpine ya incluye el usuario node, sin root para la app.
ENV NODE_ENV=production
ENV PORT=3000
# Imprescindible: si escucha solo en localhost, el proxy no llega.
ENV HOST=0.0.0.0

# Solo dependencias de produccion desde la etapa cacheada.
COPY --from=deps /app/node_modules ./node_modules
COPY backend ./

# El frontend se sirve como estatico desde la carpeta hermana.
COPY frontend ../frontend

# --- BUENA PRACTICA: la app no corre como root ---
USER node

EXPOSE 3000

# Railway usa este path para comprobar que el servicio responde.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]