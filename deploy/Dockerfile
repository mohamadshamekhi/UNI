# One image for the whole monorepo: the API, the site (web) and the panel (backoffice) are built
# once; docker compose starts each with its own command.
#
# NEXT_PUBLIC_* values are baked into the Next.js builds, so the public addresses are build args.
# base image: Docker Hub by default; on servers in Iran use the Arvan mirror:
#   --build-arg NODE_IMAGE=docker.arvancloud.ir/node:24-alpine
ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE} AS build
ARG NPM_REGISTRY=https://registry.npmjs.org/
ARG NEXT_PUBLIC_PORTAL_URL
ARG NEXT_PUBLIC_BACKOFFICE_URL
ARG TENANT_BASE_DOMAIN
ENV NEXT_PUBLIC_PORTAL_URL=$NEXT_PUBLIC_PORTAL_URL \
    NEXT_PUBLIC_BACKOFFICE_URL=$NEXT_PUBLIC_BACKOFFICE_URL \
    TENANT_BASE_DOMAIN=$TENANT_BASE_DOMAIN \
    NEXT_TELEMETRY_DISABLED=1 \
    npm_config_registry=$NPM_REGISTRY \
    npm_config_fetch_timeout=600000 \
    npm_config_fetch_retries=6 \
    npm_config_fetch_retry_mintimeout=20000 \
    npm_config_fetch_retry_maxtimeout=120000 \
    npm_config_network_concurrency=8
# pnpm from the (mirrored) npm registry; corepack's own download and signature check fail behind mirrors
RUN npm install -g pnpm@11.6.0
WORKDIR /app
# dependencies first, so code changes reuse the cached install
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/backoffice/package.json apps/backoffice/
COPY packages/shared/package.json packages/shared/
# slow or flaky internet: long timeouts and retries above, and the package store is cached between
# builds, so a failed or repeated build does not download everything again
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @uni/api build \
 && pnpm --filter @uni/web build \
 && pnpm --filter @uni/backoffice build

FROM ${NODE_IMAGE}
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN apk add --no-cache tini
WORKDIR /app
COPY --from=build /app /app
USER node
ENTRYPOINT ["/sbin/tini", "--"]
