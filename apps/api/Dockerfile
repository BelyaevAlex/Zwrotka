# syntax=docker/dockerfile:1.7
# BottleMap API image (read-api, write-api and the migrate job share it).
# Build from the repository root:
#   docker build -f apps/api/Dockerfile -t europe-central2-docker.pkg.dev/<project>/bottlemap/api:<sha> .
# Run:
#   docker run ... api:<sha> read-api   |   write-api   |   migrate

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
RUN corepack enable
WORKDIR /app

# ---- dependencies (cached until a manifest or the lockfile changes) ----
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml .npmrc package.json ./
# Every workspace manifest is copied so the frozen lockfile matches; only the api subtree is installed.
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
    pnpm install --frozen-lockfile --filter "@bottlemap/api..."

# ---- build workspace dependencies and type-check ----
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY packages/domain packages/domain
COPY apps/api apps/api
RUN pnpm --filter "@bottlemap/api^..." build \
 && pnpm --filter @bottlemap/api typecheck

# ---- runtime ----
# node_modules keeps dev dependencies: the API runs through tsx (no emitted JS yet).
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=8080
COPY --from=build --chown=node:node /app /app
COPY --chmod=755 infra/docker/api-entrypoint.sh /usr/local/bin/bottlemap-api
USER node
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/bottlemap-api"]
CMD ["read-api"]
