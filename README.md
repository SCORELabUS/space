# SPACE: Subscription and Pricing Access Control Engine

![README HEADER](./images/readme-header.png)

The signed-in account in the sidebar and Settings uses the [SCORETech Identity
avatar](docs/scoretech-sign-in.md#account-avatar) when shared. Local accounts keep their initials.

## SPACE 2.0.0 event migration

**Breaking change.** Upgrade clients before the server. Socket.IO now authenticates both
`/pricings` and `/contracts` on the `/events` transport path. Each socket receives only its
organization's events. Supply `auth: { apiKey }` with an organization key of any scope.
With a user key, supply `auth: { apiKey, organizationId }` for an organization you can access.
Missing or invalid credentials cause `connect_error`. Revoking access disconnects the socket.

Every new version, including a SPHERE import, emits `PRICING_CREATED` before activation.
Refresh on `PRICING_ACTIVATED` only. Its deprecated alias `PRICING_ACTIVED` follows with
the same `eventId`, timestamp and details. Updated SDKs deliver the pair once.
See the [release notes](docs/releases/2.0.0.md) for rollout and contract event changes.

## Table of Contents

1. [Introduction](#introduction)
2. [Running with Docker](#running-with-docker)
3. [Instance Configuration](#instance-configuration)
4. [Development Setup](#development-setup)
5. [Organization activity](#organization-activity)
6. [Isolated design review](#isolated-design-review)
7. [Tech Stack](#tech-stack)
8. [Disclaimer & License](#disclaimer--license)

## Introduction

SPACE is a modular platform for managing users, services, contracts, and pricing strategies for SaaS applications. It provides a modern, animated dashboard UI, user and service management, analytics, and settings, all with full dark mode support. The backend exposes RESTful APIs and analytics endpoints.

## Running with Docker

1. **Prerequisites:**
   - [Docker](https://www.docker.com/) and [Docker Compose](https://docs.docker.com/compose/) installed.

2. **Clone the repository & run the application:**

   ```sh
   git clone https://github.com/SCORELabUS/space.git
   cd space
   cp .env.template .env
   docker compose --env-file .env -f docker/local/docker-compose.yml up -d
   ```

   This will launch MongoDB, Redis, the backend API, the frontend client, and Nginx as a reverse proxy.

Then point your browser to [http://localhost:5403](http://localhost:5403), you should see this page: 

![Login View](./images/login-view.png)

Then log using:

- **Username:** `admin`
- **Password:** `space4all`

and you will be redirected to this page:

![Dashboard View](./images/dashboard-view.png)

## Instance Configuration

Edit the root `.env` before first startup. Change the administrator and MongoDB credentials and generate passwords with `openssl rand -hex 32`. Existing MongoDB volumes keep their original credentials. Leave `BASE_PATH` empty for the root URL or set it to `/space` for a subpath. Rebuild with `docker compose --env-file .env -f docker/local/docker-compose.yml up -d --build` after changing frontend build settings.

See [feature evaluation](./docs/feature-evaluation.md) for the default access rules introduced in 1.10.

> [!CAUTION]
> Pricing tokens are signed with an ES256 key whose public part SPACE publishes at `/api/v1/.well-known/jwks.json`, so your services verify tokens with public keys only ([docs/pricing-tokens.md](./docs/pricing-tokens.md)). The docker compose files generate that key on first start and keep it in the `space-keys` volume: keep (and back up) that volume, or provide your own key with `PRICING_TOKEN_PRIVATE_KEY` / `PRICING_TOKEN_PRIVATE_KEY_FILE` (`openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out pricing-token-key.pem`). Outside development SPACE refuses to start without a key. `JWT_SECRET` and `JWT_SALT` only sign tokens in the deprecated `PRICING_TOKEN_ALG=HS256` mode; if you use it, change both, since anyone who knows them can mint valid tokens for any user.

## Development Setup

1. **Clone the repository**

```sh
git clone https://github.com/SCORELabUS/space.git
cd space
```

2. **Install dependencies**
   
```sh
npm i
```

> [!TIP]
>We recommend using [pnpm](https://pnpm.io/) for package management, as it is faster and more efficient than npm or yarn. If you don't have pnpm installed, you can install it globally:
>
> ```sh
> npm install -g pnpm
> ```
>
> Then run:
>
> ```sh
> pnpm install
> ```
>
> This will install all dependencies for both the backend and frontend.

3. **Configure environment**

For development purposes, SPACE can be configured using a `.env` file in both the `api/` and `frontend/` directories. Inside each one you'll find a `.env.example` file that you can use to configure your `.env` as desired.

> [!TIP]
> If you don't care about the `.env` file configuration. You can also run: 
>
> ```sh
> pnpm run dev:setup:test
> ```
>
> This will create both `.env` files in the `api/` and `frontend/` directories with default values for development.

4. **Start the development instance**

To run SPACE in development mode, you can just run:

```sh
pnpm run dev
```

to start both the backend and frontend servers concurrently.

If you have used the default configuration, i.e. you executed `pnpm run dev:setup:test`, you can then access the frontend of SPACE at [http://localhost:5173](http://localhost:5173), and can log in as an admin user using these credentials:

- **Username:** `testAdmin`
- **Password:** `test4dm1n`

> [!NOTE]
> The SPACE server will run on port `3000` with this default configuration.

## Organization activity

The [SPACE console](./DESIGN.md) groups work by organization. Use Cmd/Ctrl + K to find an organization, a page, a service or a customer. The overview keeps the last five visited service and contract identifiers in session storage, separately per user and organization. A return link restores the filters of the list you opened.

Workspace links use `/organizations/{id}/…` so each tab and shared link keeps its organization. Old links use the selected organization. Switching workspaces returns to the equivalent section and clears customer-specific filters. The arrows on a detail page follow the list you opened it from. Returning to the list restores its filters, page and scroll position.

Use the star to pin an organization, contract or service. Apply filters in Services or Contracts and choose **Save view** to name a shortcut. Favorites and saved views belong to the private SPACE user profile and may include search terms. The console imports previous browser favorites on sign-in and removes each local copy after confirmation. It refreshes on focus and every 30 seconds while visible. Manage shortcuts in Profile settings or the sidebar. The API uses GET and PATCH on `/users/me/favorites` for per-item updates. Existing profiles start with no saved items and need no migration. Recent items stay in the tab. In **Cmd/Ctrl + K**, use the arrows and Enter to open a result. Cross-organization resource search is opt-in and returns up to five services and five contracts per organization.

Managers can use **Create contract** to subscribe a customer to a single service, active pricing version and plan using the default billing period. Use the API for multi-service contracts, add-ons or custom billing.

On Overview the organization name opens the switcher. Elsewhere the name returns to Overview and the chevron opens the switcher. Owners and platform admins can choose an organization icon and color under Organization → Settings or restore the automatic icon. Older organizations use their automatic icon until a choice is saved.

Choose **Upload logo** to use a PNG, JPEG or WebP image up to 5 MB and 25 megapixels. Drag or use the arrow keys to position it, adjust zoom, or select **Fit image** to show the whole logo. SPACE sends only the cropped 128 × 128 pixels and stores a PNG on the organization. **Remove logo** restores the previous icon. Saving a preset replaces the uploaded logo.

Choose **Services → Add service** for a YAML file, a URL or a SPHERE link. On a manual service, **Add version** accepts an iPricing file or URL. Use the version menu to download, archive or activate it. A disabled service can be reactivated via **Add service** with the same SaaS name. Linked services have their own sync controls. **Contracts → Analysis** includes all pages of the current filters. One contract may include multiple plans across services. The service chart opens the matching list. Upcoming period ends count each active contract once for today and the next 27 UTC dates, grouped by automatic renewal setting.

Contract details request `includeUsageLimits=true` on the organization-scoped contract GET. SPACE resolves the contracted version, plan and add-on quantities without storing the resulting quotas. When a numeric limit cannot be resolved, the recorded usage remains visible without a percentage. The warning starts at 75% of a positive limit.

**Monitoring** shows seven UTC calendar days including today so far. API calls count responses that reach the tracker after authentication, excluding health probes, favorites polling and analytics. Completed evaluations use the same decision rules as the organization report. The two views cover different dates because Organizations compares complete days only.

SPACE writes both counters together in MongoDB when a response finishes. A graceful shutdown waits for pending writes. Upgrade all API instances together. Existing daily documents stay visible, including any inaccuracies from the previous tracker. Redis counters without a reliable date cannot be backfilled. A day with no stored counter appears as zero. Check server logs for failed writes before interpreting a gap as inactivity.

Platform administrators can open **Administration → Organizations** to rank organizations by access evaluations. Select a name to open its workspace. Only users with the platform `ADMIN` role can read this report through [`GET /api/v1/analytics/organizations`](./api/docs/space-api-docs.yaml). Organization owners, organization admins and organization API keys have no platform access through those permissions.

The report measures **use of the access control engine**. Each completed request to evaluate one or more features counts once if SPACE returns at least one access decision. Both grants and denials count. Errors, pricing tokens, consumption reversals, idempotent replays and decisions made offline are excluded. The daily records store counts and the last evaluation time by organization, without user identities or request contents.

Choose **24 h** (`?period=24h`) to rank organizations over the last 1,440 complete minutes. The chart shows 24 one-hour intervals in UTC and refreshes every minute while visible. SPACE keeps minute counts for today and the preceding two UTC dates. Tracking starts on upgrade for existing organizations. A partial count shows confirmed activity but has no comparison. Missing coverage without observed activity appears as No data. Earlier daily totals cannot supply hourly history.

For daily reports choose **7 or 30 complete UTC days** ending yesterday (7 by default). The chart compares those dates with the preceding interval of the same length. The last evaluation can fall outside the chart, including today. Search, filters, sorting and pagination affect the table only. The default order uses the evaluation count, then the latest evaluation, organization name and ID. Contract counts provide context.

| Status | How to read it |
| --- | --- |
| Active | Every day is covered and at least one evaluation was recorded. |
| Inactive | Every day is covered and no evaluations were recorded. |
| No data | At least one day is missing or incomplete. The organization is excluded from the platform total. |

Daily tracking begins with the first UTC midnight after deployment or organization creation. SPACE does not reconstruct earlier history from global traffic. A missed midnight snapshot leaves a coverage gap. The total stays unavailable until at least one organization has complete coverage. A comparison requires previous coverage for the same organizations, and a percentage change requires a positive previous count. If the report is unavailable, the directory still lets administrators find and open organizations.

## Session continuity and workspace tools

SCORETech sign-in keeps the refresh credential on the server. A successful rotation renews the server entry and the opaque browser cookie using the issuer's positive `refresh_expires_in` value in seconds. Without that value the local handle has a rolling 90-day lifetime. The provider can refuse renewal earlier. Existing password-only legacy sessions still last eight hours. A provider outage returns 503. The console rechecks on foregrounding and reconnecting, follows deep links after sign-in and shares explicit sign-out between tabs of the same origin.

**Activity** opens an organization's current sync problems, up to 50 high usage levels (at least 75% of a known positive allowance) and the next 50 active contracts ending within seven days with automatic renewal off. The header and Activity share an inbox checked each minute while visible. The server shares a scan of active contracts across viewers of an organization for 30 seconds. The bell shows up to 15 active alerts ordered by first detection. Read status follows the member across devices. Marking all read covers the full list, including alerts outside the preview. A change of quota band (75%, 90%, 100%) or a condition observed again after clearing creates a new notification. Detection time is the first observation, not the time the condition started. Usage shows completed per-feature decisions over seven UTC dates, so one batch evaluation may contribute several decisions. Statistics start when tracking is enabled. Zero means no successful recording for that bucket.

Managers, owners and administrators can inspect the latest 100 successful management requests in Audit. These best-effort records identify the account or organization credential type, operation and resource. Request bodies and credentials are excluded. Background changes, rejected requests, previews and simulations are outside this log. MongoDB TTL indexes expire audit and feature aggregates after 90 days. The audit is not a transactional change feed.

**Playground** accepts a customer, service, client or server evaluation and hypothetical usage. It reads a pricing snapshot, applies elapsed metric resets in memory and reports inactive billing or services separately. Search contracts by customer, service or status. Select Client or Server, then enter expected consumption for one request or test the exact limit and one unit over. Search features and click a name to isolate it. Managers can open Compare pricing to choose a version, plan and add-on quantities on each side. Side A starts with the contract, side B with the first alternative plan if available. Differences are relative to A. Both scenarios start from recorded usage. A starts with the contract add-ons and B retains compatible ones for its initial plan. Switching to another version clears the proposed add-ons. Use current restores the contract selection. The URL identifies the contract, service and tab. Hypothetical values stay in the browser session while the form is open. Unsupported rules appear as unavailable. An access comparison is a point-in-time estimate. Only the novation preview validates a change against subscription policy.

**Contracts** opens the playground for a customer. Press / to focus search. Export the selection or all matches as CSV or Excel XML. **Bulk changes** previews plan, version and automatic renewal changes one contract at a time. Review excludes invalid, changed or dormant contracts. Application is conditional on each contract's version and can partially succeed. Consumption can change independently. Check unconfirmed rows before retrying. **History** can restore a previous subscription as a new guarded change when its service set still matches and its versions remain valid. Current usage and billing dates are retained.

## Isolated design review

For production builds, Compose targets and CI checks, see [Build and deployment](./docs/build-deploy.md).

Use a clean checkout with Node.js, pnpm and Docker. Start in the repository root in two Bash terminals. These steps keep review data in dedicated loopback services and a separate private directory. Skip the usual development seeder for this review.

**Terminal 1 — local data and API**

Install dependencies and start fresh MongoDB and Redis containers. Wait for both containers to be ready before running the seed.

```bash
pnpm install
docker run --detach --name space-redesign-mongo --publish 127.0.0.1:27936:27017 mongo:7.0.16
docker run --detach --name space-redesign-redis --publish 127.0.0.1:6396:6379 redis:7.4.2
```

Set the API environment in this terminal. The mock SPHERE source stays local with automatic synchronization disabled.

```bash
cd api
export ENVIRONMENT=development AUTH_PROVIDER=local
export DATABASE_TECHNOLOGY=mongoDB DATABASE_NAME=space_redesign_review
export MONGO_URI=mongodb://127.0.0.1:27936/space_redesign_review
export REDIS_URL=redis://127.0.0.1:6396/5
export SERVER_PORT=3076 SERVER_BIND_ADDRESS=127.0.0.1
export SPACE_PRIVATE_FILES_DIR="$PWD/private/space-redesign-review"
export SEED_ON_STARTUP=false SEED_RESET_DATABASE=false
export SPHERE_SYNC_ENABLED=false SPHERE_ALLOW_LOCAL_HTTP=false
export SPHERE_PUBLIC_URL=http://127.0.0.1:3076
```

Run [the review seed](./api/scripts/seed-review.ts) **once, before starting the API**. Choose a new local password of at least five characters. The script accepts only the MongoDB URI above, requires an empty database and never replaces existing files. It creates 12 fictional organizations, 40 services and 1,544 contracts.

```bash
printf 'Review password: '
read -r -s SPACE_REVIEW_PASSWORD
printf '\n'
SPACE_REVIEW_PASSWORD="$SPACE_REVIEW_PASSWORD" pnpm exec tsx scripts/seed-review.ts
unset SPACE_REVIEW_PASSWORD
```

After a successful seed, start the API and check [its health endpoint](http://127.0.0.1:3076/api/v1/healthcheck).

```bash
pnpm exec tsx src/main/index.ts
```

**Terminal 2 — frontend**

Use the login page and let Vite proxy requests to the local API.

```bash
cd frontend
export VITE_ENVIRONMENT=production VITE_SPACE_BASE_URL=/api/v1
export VITE_API_PROXY_TARGET=http://127.0.0.1:3076
export BASE_PATH=/ SPHERE_PUBLIC_URL=http://127.0.0.1:3076
pnpm exec vite --host 127.0.0.1 --port 5174 --strictPort
```

When testing another local build, `SPACE_REVIEW_API_PORT` in `frontend/.env.development.local` overrides the API port only for a development proxy already pointing at 127.0.0.1. Remove that setting to use the default review API again.

Open [SPACE on localhost](http://127.0.0.1:5174/) in a fresh browser profile. Sign in as `admin` with the review password. Compare organization activity over 30 days, open **Norte Labs** and find the contract for `marta.vega`. Its Atlas API pricing is a local snapshot with a simulated synchronization issue. Sign out and try `manager` or `evaluator` with the same password to compare permissions.

Stop each process with Ctrl+C and stop the containers with `docker stop space-redesign-mongo space-redesign-redis`. To resume, use `docker start space-redesign-mongo space-redesign-redis`, restore the same environment and private directory, and start the API and frontend without reseeding.

## Tech Stack

<div align="center">

| Frontend         | Backend         | Tooling & DevOps      | Other                |
|------------------|----------------|-----------------------|----------------------|
| ![React](https://img.shields.io/badge/-React-61DAFB?logo=react&logoColor=white&style=for-the-badge) | ![Express](https://img.shields.io/badge/-Express-000?logo=express&logoColor=white&style=for-the-badge) | ![Docker](https://img.shields.io/badge/-Docker-2496ED?logo=docker&logoColor=white&style=for-the-badge) | ![TypeScript](https://img.shields.io/badge/-TypeScript-3178C6?logo=typescript&logoColor=white&style=for-the-badge) |
| ![Vite](https://img.shields.io/badge/-Vite-646CFF?logo=vite&logoColor=white&style=for-the-badge) | ![Node.js](https://img.shields.io/badge/-Node.js-339933?logo=node.js&logoColor=white&style=for-the-badge) | ![pnpm](https://img.shields.io/badge/-pnpm-F69220?logo=pnpm&logoColor=white&style=for-the-badge) | ![TailwindCSS](https://img.shields.io/badge/-TailwindCSS-06B6D4?logo=tailwindcss&logoColor=white&style=for-the-badge) |
| ![Framer Motion](https://img.shields.io/badge/-Framer%20Motion-EF008F?logo=framer&logoColor=white&style=for-the-badge) | ![Helmet](https://img.shields.io/badge/-Helmet-000?logo=helmet&logoColor=white&style=for-the-badge) | ![ESLint](https://img.shields.io/badge/-ESLint-4B32C3?logo=eslint&logoColor=white&style=for-the-badge) | ![Prettier](https://img.shields.io/badge/-Prettier-F7B93E?logo=prettier&logoColor=white&style=for-the-badge) |

</div>

## Disclaimer & License

> **LICENSE**  
> This project is licensed under the MIT License. See [LICENSE](./LICENSE) for details

> **DISCLAIMER**
> This tool is part of ongoing research by the [ISA group](https://github.com/isa-group) in pricing-driven development and operation of SaaS. It is in a **very early stage** and is not intended for production use. The ISA group does not accept responsibility for any issues or damages that may arise from its use in real-world environments
### Public SPHERE pricing synchronization

Create a service from a SPHERE permanent pricing link and choose how new public versions affect contracts. See [configuration, policies, recovery, retention and testing](docs/sphere-synchronization.md). The periodic worker is opt-in through `SPHERE_SYNC_ENABLED=true`; manual synchronization is also available.
