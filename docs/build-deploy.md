# Building and checking SPACE images

Run these commands from the repository root with Docker Buildx and Compose v2. They build images locally and validate the two Compose definitions. They do not start the stack or publish images.

```sh
docker compose -f docker/local/docker-compose.yml config --no-env-resolution --quiet
docker compose -f docker/production/docker-compose.yml config --no-env-resolution --quiet

docker buildx build --load -t space-api:check -f api/docker/release/Dockerfile api
docker buildx build --load -t space-client:check -f frontend/docker/release/Dockerfile frontend
docker buildx build --load -t space-client:compose --target compose \
  --build-arg VITE_BASE_PATH=/space --build-arg VITE_SPACE_BASE_URL=/space/api/v1 \
  -f frontend/docker/release/Dockerfile frontend
```

The local and production Compose files select the `compose` target in each release Dockerfile. Direct builds using the old `docker/local/Dockerfile` or `docker/production/Dockerfile` paths keep the same ports and volume permissions without additional flags.

| Target | API on port 3000 | Client |
| --- | --- | --- |
| `release` (default) | Runs as `node`. Provide writable mounts for `public`, `private` and `keys` under `/usr/src/server`. | Static nginx site on port 80 with API URL `/api/v1` by default. |
| `compose` | Keeps the existing permissions for root-owned named volumes. | Static nginx site on port 5050, behind the local or production reverse proxy. |

The proxy removes the configured prefix before forwarding requests. To serve under `/space`, pass `BASE_PATH=/space` to Compose during both build and startup. Set `SPACE_HOST` to the origin without the prefix or trailing slash. The frontend embeds the path, API URL, environment, `SPHERE_PUBLIC_URL` and `SPHERE_EDITOR_FRAGMENT` at build time. Rebuild after changing them. Keep credentials in the server's runtime configuration.

## MongoDB credentials

Set `DATABASE_ROOT_USERNAME` and `DATABASE_ROOT_PASSWORD` in the Compose environment. Both stacks map these to the Mongo image's `MONGO_INITDB_ROOT_*` variables. The health check and the first-run initialization script read them inside the container. The application user is created with `DATABASE_USERNAME`, `DATABASE_PASSWORD` and `DATABASE_NAME`. Keep these separate from the root credentials.

MongoDB runs initialization only on an empty data volume. Changing environment variables does not update existing database accounts. For an existing volume, keep the settings in sync with the accounts in MongoDB. If the application password contains URI delimiters, provide `MONGO_URI` with URL-encoded credentials and keep the raw password in `DATABASE_PASSWORD`.

The API omits the connection URI from startup diagnostics. A connection failure reports a numeric driver code when available. Check the settings and MongoDB health without logging the URI.

## Check a running instance

Change `origin` to the public origin plus any configured prefix. Reloading a nested route should return the same HTML as the home page, with `Cache-Control: no-cache`. Vite assets carry immutable cache headers. A missing bundle returns 404.

```sh
origin=http://127.0.0.1:5403
curl -fsS "$origin/api/v1/healthcheck"
curl -fsSI "$origin/contracts"
curl -sS -o /dev/null -w '%{http_code}\n' "$origin/assets/missing.js"
```

On pull requests to main, the rate-limit workflow starts disposable services, checks the client and API containers, compares the route responses, verifies an actual JavaScript asset and runs the existing rate-limit test. The integration workflow runs on pull requests to main and develop. It runs both package test scripts, the .NET interoperability check and the separate SPHERE identity suite. Each workflow cancels superseded runs for the same pull request.

## Rebuilds and releases

- Node 22.24.0 and pnpm 10.9.0 install each package from its frozen lockfile. CI caches the pnpm store by operating system, architecture and lockfile. Docker caches installs separately from source and Vite configuration.
- Buildx compiles TypeScript and Vite on the build host. The API installs production dependencies for each target architecture. The runtime includes dotenv for startup, migrations and the default administrator seed.
- Release publishing keeps separate API and client caches. A published `vX.Y.Z` release or a manual rebuild of an existing tag produces `linux/amd64` and `linux/arm64` images. Prerelease events skip `latest`. Manual rebuilds retain QEMU support for older Dockerfiles.
- When updating a base image, use `docker buildx imagetools inspect IMAGE:TAG` and pin the multi-platform index digest in every affected Dockerfile. Check both architectures before publishing. Refresh action commit pins together with their version comments.

## Maintaining standalone builds

BuildKit loads the Dockerfile separately and may fail to follow a link to a sibling directory. After changing the shared stages in a release Dockerfile, refresh the standalone copies from the repository root. CI compares their contents with those shared stages.

```sh
for package in api frontend; do
  sed '/^# Release only/,$d' "$package/docker/release/Dockerfile" \
    | tee "$package/docker/local/Dockerfile" > "$package/docker/production/Dockerfile"
done
```
