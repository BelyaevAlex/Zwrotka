# syntax=docker/dockerfile:1.7
# BottleMap web (landing + developer portal), static build served by nginx.
# Build from the repository root:
#   docker build -f apps/web/Dockerfile --build-arg VITE_API_BASE_URL=http://localhost:3000 -t bottlemap-web .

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
COPY apps/mobile/package.json apps/mobile/
COPY packages/contracts/package.json packages/contracts/
COPY packages/domain/package.json packages/domain/
COPY packages/tokens/package.json packages/tokens/
COPY packages/ui-web/package.json packages/ui-web/
COPY packages/ui-native/package.json packages/ui-native/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@bottlemap/web..."

COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY packages/tokens packages/tokens
COPY packages/ui-web packages/ui-web
COPY apps/web apps/web

ARG VITE_API_BASE_URL=http://localhost:3000
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN pnpm --filter "@bottlemap/web^..." build \
 && pnpm --filter @bottlemap/web build

FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
