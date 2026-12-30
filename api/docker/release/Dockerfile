# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e
# Edit docker/release/Dockerfile and refresh the standalone copies (docs/build-deploy.md).
ARG NODE_IMAGE=node:22.24.0-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

# TypeScript produces the same JS for amd64 and arm64. Compile on the build host.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /usr/src/server
RUN npm install -g pnpm@10.9.0 --no-audit --no-fund
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=space-api-pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store

# Flatten src/main to keep dist/index.js and the ESM route loader in sync.
COPY tsconfig.json ./
COPY src/main ./src
RUN pnpm run build && pnpm exec tsc-alias --project ./tsconfig.json --resolve-full-paths

# Resolve runtime dependencies for the target, independently of application edits.
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /usr/src/server
RUN npm install -g pnpm@10.9.0 --no-audit --no-fund
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=space-api-pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --store-dir=/pnpm/store

FROM ${NODE_IMAGE} AS compose
WORKDIR /usr/src/server
ENV NODE_ENV=production
COPY --from=dependencies /usr/src/server/node_modules ./node_modules
COPY --from=build /usr/src/server/dist ./dist
COPY package.json ./
EXPOSE 3000
CMD ["node", "dist/index.js"]
# Release only

# Published images run as node. Compose preserves access to existing root-owned volumes.
FROM compose AS release
RUN mkdir -p public private keys && chown node:node public private keys
USER node
