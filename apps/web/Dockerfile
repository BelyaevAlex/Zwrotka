# syntax=docker/dockerfile:1.7
# BottleMap web (landing + developer portal), static build served by nginx.
# Build from the repository root:
#   docker build -f apps/web/Dockerfile -t bottlemap-web .
# The API URL is NOT a build argument: it is read from $API_BASE_URL when the container
# starts, so the same image works on localhost and on any server.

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
    pnpm install --frozen-lockfile --filter "@bottlemap/web..."

COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY packages/landing packages/landing
COPY packages/tokens packages/tokens
COPY packages/ui-web packages/ui-web
COPY apps/web apps/web

RUN pnpm --filter "@bottlemap/web^..." build \
 && pnpm --filter @bottlemap/web build

FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
# Empty means "the origin the page was served from", which nginx proxies to the API.
# Point it at an absolute URL only when the API has its own public hostname.
ENV API_BASE_URL=""
COPY --chmod=755 infra/docker/web-runtime-config.sh /docker-entrypoint.d/30-bottlemap-runtime-config.sh
EXPOSE 80
