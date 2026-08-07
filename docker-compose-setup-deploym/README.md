# StatusHub — Unified Status Page & Incident Management

StatusHub aggregates health data from monitoring sources and presents a public-facing status dashboard with incident tracking and subscriber notifications.

## Architecture

| Service    | Port | Description                            |
|------------|------|----------------------------------------|
| frontend   | 3000 | Next.js public status dashboard         |
| api        | 3001 | Express REST API & notification worker  |
| db         | 5432 | PostgreSQL 16 primary datastore         |
| redis      | 6379 | Redis cache & job queue                 |

## Quickstart

```bash
# 1. Clone and enter the project
git clone <repo-url> && cd tpl-1f3b40e2-statushub

# 2. Copy the example env file and edit secrets
cp .env.example .env

# 3. Build and start all services
docker compose -f docker-compose-setup-deploym/docker-compose.yml up -d --build

# 4. Open the dashboard
open http://localhost:3000
```

The API is available at `http://localhost:3001`. On first run the API automatically runs database migrations and seeds an admin user (email: `admin@statushub.local`, password: `admin123` — change this immediately).

## Environment Variables

Copy `.env.example` to `.env` and fill in values. All variables have safe defaults for local development.

| Variable              | Default              | Required | Description                           |
|-----------------------|----------------------|----------|---------------------------------------|
| `NODE_ENV`            | `production`         | no       | Node environment                      |
| `POSTGRES_DB`         | `statushub`          | no       | Database name                         |
| `POSTGRES_USER`       | `statushub`          | no       | Database user                         |
| `POSTGRES_PASSWORD`   | `statushub_secret`   | **yes**  | Database password (change in prod)    |
| `REDIS_PASSWORD`      | `redis_secret`       | **yes**  | Redis password (change in prod)       |
| `JWT_SECRET`          | `change_me_in_prod`  | **yes**  | Signing key for auth tokens           |
| `SMTP_HOST`           | —                    | no       | Outbound SMTP host for notifications  |
| `SMTP_PORT`           | `587`                | no       | SMTP port                             |
| `SMTP_USER`           | —                    | no       | SMTP login                            |
| `SMTP_PASS`           | —                    | no       | SMTP password                         |
| `NOTIFY_FROM`         | `noreply@statushub.local` | no  | Sender address for notification emails|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001` | no   | Frontend → API base URL               |

## Useful Commands

```bash
# View logs
docker compose -f docker-compose-setup-deploym/docker-compose.yml logs -f api

# Stop everything
docker compose -f docker-compose-setup-deploym/docker-compose.yml down

# Reset database (destroys data)
docker compose -f docker-compose-setup-deploym/docker-compose.yml down -v
```

## Production Deployment

1. Generate strong values for `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, and `JWT_SECRET`.
2. Set `NEXT_PUBLIC_API_URL` to your public API origin (e.g. `https://api.statushub.example.com`).
3. Configure SMTP credentials for subscriber email notifications.
4. Place a reverse proxy (nginx/Caddy/Cloudflare) in front of ports 3000 and 3001 with TLS.
5. Run `docker compose up -d --build` and verify health at `GET /api/health`.