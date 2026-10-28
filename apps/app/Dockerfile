# syntax=docker/dockerfile:1.7
# BottleMap app (PWA), static build served by nginx.
# Build from the repository root:
#   docker build -f apps/app/Dockerfile -t bottlemap-app .
# VITE_API_BASE_URL is empty by default: the app calls its own origin, which nginx proxies to the API.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS build
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
RUN corepack enable
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml .npmrc package.json ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/app/package.json apps/app/
COPY packages/contracts/package.json packages/contracts/
COPY packages/domain/package.json packages/domain/
COPY packages/landing/package.json packages/landing/
COPY packages/tokens/package.json packages/tokens/
COPY packages/ui-web/package.json packages/ui-web/
COPY packages/ui-app/package.json packages/ui-app/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@bottlemap/app..."

COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY packages/landing packages/landing
COPY packages/tokens packages/tokens
COPY packages/domain packages/domain
COPY packages/ui-app packages/ui-app
COPY apps/app apps/app

ARG VITE_API_BASE_URL=
ARG VITE_MAP_STYLE_URL=
ARG VITE_VAPID_PUBLIC_KEY=
ARG VITE_TURNSTILE_SITE_KEY=
ARG VITE_GOOGLE_CLIENT_ID=
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} \
    VITE_MAP_STYLE_URL=${VITE_MAP_STYLE_URL} \
    VITE_VAPID_PUBLIC_KEY=${VITE_VAPID_PUBLIC_KEY} \
    VITE_TURNSTILE_SITE_KEY=${VITE_TURNSTILE_SITE_KEY} \
    VITE_GOOGLE_CLIENT_ID=${VITE_GOOGLE_CLIENT_ID}
RUN pnpm --filter "@bottlemap/app^..." build \
 && pnpm --filter @bottlemap/app build

FROM nginx:1.27-alpine AS runtime
COPY apps/app/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/app/dist /usr/share/nginx/html
EXPOSE 80
