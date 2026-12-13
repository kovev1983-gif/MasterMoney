# Контекст сборки — корень монорепо (см. docker-compose.yml)
FROM node:22-alpine AS build
WORKDIR /app

# Сначала только манифесты: слой с зависимостями переживает правку кода
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --fetch-timeout=600000 --fetch-retries=5

COPY packages/shared packages/shared
COPY server server
RUN npm run build -w @msave/shared && npm run build -w @msave/server

# --- то, что поедет на сервер ---
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY server/package.json server/
RUN npm ci --fetch-timeout=600000 --fetch-retries=5 --omit=dev --workspace @msave/server --include-workspace-root

COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/server/dist server/dist

# Миграции лежат рядом с dist: migrate.js ищет их по пути ../../migrations
COPY server/migrations server/migrations

EXPOSE 3000

# Миграции применяются при старте: выкат не требует отдельного ручного шага,
# а забытая миграция — это отказ на первом же запросе к новой таблице
CMD ["sh", "-c", "node server/dist/db/migrate.js && node server/dist/index.js"]
