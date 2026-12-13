# Контекст сборки — корень монорепо (см. docker-compose.yml)
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --fetch-timeout=600000 --fetch-retries=5

COPY packages/shared packages/shared
COPY client client
RUN npm run build -w @msave/shared && npm run build -w @msave/client

FROM nginx:alpine
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist /usr/share/nginx/html
EXPOSE 80
