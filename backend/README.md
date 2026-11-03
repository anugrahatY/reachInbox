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
- `GET /api/search/emails?q=...&page=1&limit=20` — authenticated Elasticsearch search, hydrated from PostgreSQL.
- `/api/slack/connect`, `/callback`, `/status`, `/channels`, `/channel`, `/disconnect` — Slack OAuth and settings.
- `/admin/queues` — Bull Board, protected with HTTP Basic authentication.

All user-scoped routes verify a Neon Auth JWT and derive the local user identity from its verified subject. The browser must not send a user ID.

## Reliability notes

- Campaign, recipient and outbox inserts share one database transaction. A worker publishes delayed BullMQ jobs and sends SMTP independently.
- Sender, campaign and optional global send reservations are atomic in Redis Lua. The hour windows are fixed UTC hours and can allow adjacent-hour boundary bursts. A reservation happens before SMTP, so a crash can consume a slot.
- Successful delivery status and the Elasticsearch indexing event are committed together. Indexing retries do not determine SMTP success. Search indexing is idempotent by email UUID.
- SMTP delivery cannot guarantee exactly once if a process crashes after provider acceptance but before the database records success.
- Ethereal SMTP is useful for previews but does not deliver to real inboxes.
- No cron scheduler is used; BullMQ delayed jobs and the outbox runner handle timing.
