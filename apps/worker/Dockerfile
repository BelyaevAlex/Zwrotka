# syntax=docker/dockerfile:1.7
# BottleMap worker image (stream consumers + scheduled jobs).
# Build from the repository root:
#   docker build -f apps/worker/Dockerfile -t europe-central2-docker.pkg.dev/<project>/bottlemap/worker:<sha> .

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
RUN corepack enable
WORKDIR /app

# ---- dependencies ----
FROM base AS deps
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
    pnpm install --frozen-lockfile --filter "@bottlemap/worker..."

# ---- build ----
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY packages/domain packages/domain
COPY apps/api apps/api
COPY apps/worker apps/worker
RUN pnpm --filter "@bottlemap/worker^..." build \
 && pnpm --filter @bottlemap/worker typecheck

# ---- runtime ----
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=8080
COPY --from=build --chown=node:node /app /app
COPY --chown=node:node infra/docker/worker-entry.mjs /app/infra/docker/worker-entry.mjs
USER node
WORKDIR /app/apps/worker
EXPOSE 8080
# /healthz on $PORT (Cloud Run) + the worker itself.
CMD ["node", "--import", "tsx", "/app/infra/docker/worker-entry.mjs"]
