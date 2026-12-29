# SPACE: Subscription and Pricing Access Control Engine

![README HEADER](./images/readme-header.png)

## Table of Contents

1. [Introduction](#introduction)
2. [Running with Docker](#running-with-docker)
3. [Instance Configuration](#instance-configuration)
4. [Development Setup](#development-setup)
5. [Tech Stack](#tech-stack)
6. [Disclaimer & License](#disclaimer--license)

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
