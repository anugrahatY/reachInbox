# ReachInbox

Express API and BullMQ worker for scheduled outreach. PostgreSQL is the source of truth; Elasticsearch is a derived search index. The API and sender worker run as separate processes.

## Local setup

1. Copy the variable names from `.env.example` into `../.env` (the repository root). The API, worker, Redis and database clients load that file when started from `backend/`.
2. Start Redis and Elasticsearch with `docker compose up -d redis elasticsearch` from the repository root. Do not remove the named volumes when restarting.
3. Configure the Neon Auth endpoint and enable Google as an OAuth provider in the Neon Console. Obtain `NEON_AUTH_JWKS_URL` from the Neon project environment output. Add the frontend origin (`http://localhost:3001`) to Neon Auth trusted origins.
4. Run `npm install`, `npm run db:migrate`, then run the API and worker in separate terminals with `npm run dev` and `npm run dev:worker`.
5. Start the frontend from `../frontend` with `npm install && npm run dev -- --port 3001`. Set `NEXT_PUBLIC_API_URL=http://localhost:3000` and `NEXT_PUBLIC_NEON_AUTH_URL` in its `.env.local`.

Inside Compose, Redis and Elasticsearch are reached as `redis` and `elasticsearch`; local WSL processes use `localhost`. PostgreSQL is expected to be a configured Neon/Postgres database. SMTP accounts are added in workspace settings; their password is encrypted using `SMTP_CREDENTIAL_ENCRYPTION_KEY` before storage.

## Environment variables

See `.env.example` for the complete name list. Key settings:

- `DATABASE_URL` is the application Postgres connection; `DIRECT_URL` is used for Drizzle migrations.
- `REDIS_URL` and `ELASTICSEARCH_URL` configure queue/rate-limit coordination and search.
- `NEON_AUTH_JWKS_URL` is required for server-side JWT verification. `NEON_AUTH_ISSUER` and `NEON_AUTH_AUDIENCE` can further restrict accepted tokens when available.
- `SMTP_CREDENTIAL_ENCRYPTION_KEY` is a 32-byte key as 64 hexadecimal characters. Keep it stable and secret; changing it requires re-encrypting stored sender passwords.
- `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_REDIRECT_URI`, and `SLACK_TOKEN_ENCRYPTION_KEY` configure Slack. Configure the redirect URI as `http://localhost:3000/api/slack/callback` locally.
- `WORKER_CONCURRENCY` controls parallel worker jobs. `GLOBAL_HOURLY_LIMIT`, when set, caps all senders collectively. Per-sender and per-campaign hourly caps are stored on sender and campaign rows.
- `BULL_BOARD_USER` and `BULL_BOARD_PASSWORD` protect `/admin/queues`; the route returns 503 until both are configured.
- `FRONTEND_URL` sets Slack OAuth callback redirects and CORS origin; `PORT` defaults to 3000.

Never commit `.env` or include secret values in logs.

## Docker Compose deployment

See [DEPLOY_DOCKER_COMPOSE.md](./DEPLOY_DOCKER_COMPOSE.md) for deployment on an Azure Linux VM using Docker Compose. The compose stack runs the existing API, worker, Redis, Elasticsearch, and frontend services.

## Useful commands

```bash
npm run dev
npm run dev:worker
npm run build
npx tsc --noEmit
npm run db:migrate
npm run db:check
npm run redis:check
npm run search:backfill
```

The backfill reads sent rows from PostgreSQL in batches and re-indexes by stable email UUID. It is safe to rerun. A non-zero result means one or more rows failed and should be rerun after Elasticsearch is healthy.

## API routes

- `GET /health`
- `POST /api/campaigns` — create a scheduled campaign transactionally with recipient rows and send outbox events.
- `GET /api/dashboard/me`, `/senders`, `/campaigns`, `/emails` — authenticated dashboard data.
- `POST /api/dashboard/senders` — add a sender and encrypt its SMTP password.
- `POST /api/dashboard/senders/:id/verify` - verify an owned, active sender SMTP connection without sending an email.
- `GET /api/search/emails?q=...&page=1&limit=20` — authenticated Elasticsearch search, hydrated from PostgreSQL.
- `/api/slack/connect`, `/callback`, `/status`, `/channels`, `/channel`, `/disconnect` — Slack OAuth and settings.
- `/admin/queues` — Bull Board, protected with HTTP Basic authentication.

All user-scoped routes verify a Neon Auth JWT and derive the local user identity from its verified subject. The browser must not send a user ID.

## Architecture overview

### Scheduling and restart persistence

1. The authenticated campaign API validates the request and writes the campaign, its recipient email rows, and `email.send` outbox events in one PostgreSQL transaction. A client idempotency key prevents duplicate campaign creation on request retries.
2. The worker process runs an outbox publisher. It claims pending events in small batches with database row locks (`SKIP LOCKED`) and enqueues each send as a BullMQ job using the email UUID as the stable job ID.
3. BullMQ stores queued and delayed jobs in Redis. A job's delay is based on its scheduled timestamp; rate-limited jobs are moved to a later eligible time and remain in the queue.
4. On delivery, the worker conditionally changes the email from `scheduled` to `processing`, sends through the selected sender's SMTP transport, then stores the result in PostgreSQL. Sent status and the Elasticsearch indexing outbox event are committed together.

PostgreSQL is the source of truth for campaigns, email status, and pending outbox work. Redis-backed BullMQ retains queued/delayed work across API or worker restarts; when the worker starts again, its outbox publisher can enqueue any still-pending database events. Stable job IDs and the database status transition guard duplicate processing. SMTP cannot guarantee exactly-once delivery if a worker crashes after the SMTP server accepts a message but before success is committed.

### Rate limits and concurrency

`WORKER_CONCURRENCY` sets the number of email jobs a worker may process in parallel (defaults to 5). BullMQ applies that concurrency per worker process, so multiple worker processes can scale delivery independently.

Before SMTP, each worker calls a Redis Lua script to reserve capacity atomically across workers. It checks per-sender and per-campaign hourly limits, plus the optional `GLOBAL_HOURLY_LIMIT`; the effective hourly cap is the lowest applicable cap. The same reservation enforces the larger of sender and campaign minimum delays. Redis server time is used for fixed UTC clock-hour windows. A rejected reservation moves the BullMQ job to its next eligible time instead of failing or dropping it. Reservations are keyed by email UUID to make retries idempotent. Fixed clock-hour windows can allow bursts across adjacent hour boundaries, and a crash after reservation can consume a slot.

## Implemented feature map

| Area | Features | Main implementation |
|---|---|---|
| Backend: scheduler | Campaign scheduling API; future start times; BullMQ delayed send jobs; rescheduling for minimum delay and hourly limits | `src/routes/campaign.routes.ts`, `src/services/campaign.service.ts`, `src/queue/` |
| Backend: persistence | Transactional campaign, recipient, and outbox writes; PostgreSQL source of truth; stable email IDs; conditional status transitions; durable search-index outbox and rerunnable backfill | `src/services/campaign.service.ts`, `src/db/`, `src/queue/outbox.publisher.ts`, `src/scripts/backfill-elasticsearch.ts` |
| Backend: rate limiting | Atomic Redis Lua reservations for sender, campaign, and optional global hourly caps; minimum delay; Slack notification on hourly limit | `src/services/rate-limiter.service.ts`, `src/workers/index.ts`, `src/services/slack.service.ts` |
| Backend: concurrency and delivery | Separate BullMQ worker; configurable per-process concurrency; per-sender SMTP transport with encrypted stored credentials; retry and graceful shutdown paths | `src/workers/index.ts`, `src/services/email.service.ts`, `src/services/smtp-crypto.service.ts` |
| Backend: auth, search, integrations | Neon Auth JWT verification and ownership-scoped dashboard/campaign/search/Slack routes; Elasticsearch search; protected Bull Board | `src/middleware/`, `src/routes/`, `src/services/elasticsearch.service.ts`, `src/server.ts` |
| Frontend | Google login gate; authenticated profile and logout; overview dashboard; campaign compose with CSV/text recipients and scheduling controls; campaign, scheduled, and sent tables; Elasticsearch search; sender and Slack settings | `../frontend/app/`, `../frontend/components/`, `../frontend/lib/` |

Google login and authenticated frontend workflows require the Neon Auth URL, Google provider, trusted frontend origin, and backend JWKS configuration. Slack connection and notifications require Slack OAuth credentials. These integrations are implemented but need their external configuration for end-to-end use.

## Reliability notes

- Campaign, recipient and outbox inserts share one database transaction. A worker publishes delayed BullMQ jobs and sends SMTP independently.
- Sender, campaign and optional global send reservations are atomic in Redis Lua. The hour windows are fixed UTC hours and can allow adjacent-hour boundary bursts. A reservation happens before SMTP, so a crash can consume a slot.
- Successful delivery status and the Elasticsearch indexing event are committed together. Indexing retries do not determine SMTP success. Search indexing is idempotent by email UUID.
- SMTP delivery cannot guarantee exactly once if a process crashes after provider acceptance but before the database records success.
- Ethereal SMTP is useful for previews but does not deliver to real inboxes.
- No cron scheduler is used; BullMQ delayed jobs and the outbox runner handle timing.
# Queue monitoring

The email worker queue monitor uses the existing `email-queue` BullMQ queue and Redis connection. Set `ADMIN_EMAILS` to a comma-separated list of verified Neon Auth emails allowed to use the queue APIs and dashboard. Queue APIs under `/api/queues` require a Neon bearer token and an allowlisted email.

Bull Board is mounted at `/admin/queues` and protected by the backend Basic Auth values `BULL_BOARD_USER` and `BULL_BOARD_PASSWORD`. The frontend exposes it through its same-origin `/admin/queues` proxy, which also checks the signed-in Neon session and the same admin allowlist. Configure `ADMIN_EMAILS`, `BULL_BOARD_USER`, and `BULL_BOARD_PASSWORD` in both server environments. Leave `ADMIN_EMAILS` empty to deny access.

The worker publishes a short-lived Redis heartbeat every five seconds while running. Health reports an unavailable worker when no live heartbeat exists; Redis connectivity alone is not used as a worker health signal.
