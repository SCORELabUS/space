# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e
# Edit docker/release/Dockerfile and refresh the standalone copies (docs/build-deploy.md).
# Compile static assets once on the build host, even for a multi-platform release.
FROM --platform=$BUILDPLATFORM node:22.24.0-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS build
WORKDIR /usr/src/client
RUN npm install -g pnpm@10.9.0 --no-audit --no-fund
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=space-client-pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store

COPY tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src

# Vite inlines these values at build time. Override them with --build-arg if needed.
# The default API URL is relative: serve the client and proxy /api and /static to the SPACE API
# from the same origin, or rebuild with an absolute URL such as https://space.example.com/api/v1.
ARG VITE_ENVIRONMENT=production
ARG VITE_BASE_PATH=/
ARG VITE_SPACE_BASE_URL=/api/v1
ARG SPHERE_PUBLIC_URL=https://sphere.score.us.es
# true only if that SPHERE's editor reads a pricing from #pricing= (View in SPHERE for uploaded pricings)
ARG SPHERE_EDITOR_FRAGMENT=false
ENV VITE_ENVIRONMENT=$VITE_ENVIRONMENT \
    BASE_PATH=$VITE_BASE_PATH \
    VITE_SPACE_BASE_URL=$VITE_SPACE_BASE_URL \
    SPHERE_PUBLIC_URL=$SPHERE_PUBLIC_URL \
    SPHERE_EDITOR_FRAGMENT=$SPHERE_EDITOR_FRAGMENT

RUN pnpm run build

FROM nginx:1.27.3-alpine@sha256:814a8e88df978ade80e584cc5b333144b9372a8e3c98872d07137dbf3b44d0e4 AS runtime
COPY docker/release/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /usr/src/client/dist /usr/share/nginx/html

# The outer Compose proxy strips BASE_PATH before proxying to this port.
FROM runtime AS compose
RUN sed -i 's/listen 80;/listen 5050;/' /etc/nginx/conf.d/default.conf
EXPOSE 5050
# Release only

FROM runtime AS release
EXPOSE 80
