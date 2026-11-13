# API KAJA sobre PostgreSQL (Express 5 + Node 22)
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Solo el manifiesto de la API: npm resuelve las dependencias dentro del contenedor.
COPY apps/api/package.json ./package.json
RUN npm install --omit=dev

COPY apps/api/ ./

ENV PORT=3001
EXPOSE 3001

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1

CMD ["node", "src/server.js"]
