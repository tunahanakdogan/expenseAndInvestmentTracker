# Web imajı: Angular prod build'i + Caddy (statik dosyalar, /api yönlendirmesi, otomatik HTTPS).
FROM node:26-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/dist/finans-takip/browser /srv
