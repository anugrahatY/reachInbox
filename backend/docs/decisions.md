# Architecture decisions

## Preserved architecture

- PostgreSQL through Drizzle is the source of truth; Elasticsearch is a derived email search index.
- Campaign rows, recipient email rows and send outbox rows commit together. A separate BullMQ worker handles SMTP.
- BullMQ delayed jobs handle campaign starts, rate-limit waits and retries. The system does not use cron.
- PostgreSQL conditional status transitions and stable email UUID job IDs guard duplicate processing. SMTP cannot guarantee exactly-once if the provider accepts a message and the worker crashes before storing the result.
- Ethereal is for demo previews, not real inbox deliverability.

## Authentication and ownership

- The Next.js client signs in with the configured Neon Auth Google provider and requests Neon Auth JWTs through the Neon SDK. Express verifies those JWTs against the configured Neon JWKS with `jose` before accessing user-scoped routes.
- The verified Neon subject maps to the existing local user row (`google_id` is retained to avoid a schema migration). Ownership always comes from the verified token; the API ignores browser-supplied user IDs.
- Neon Auth JWT/JWKS and Google provider settings live in the Neon Console. `NEON_AUTH_JWKS_URL` is a required server setting; issuer and audience checks can be additionally configured.

## SMTP

- A per-sender Nodemailer transport uses the sender attached to each email and is reused for that sender during worker lifetime.
- SMTP passwords are AES-256-GCM encrypted at rest with `SMTP_CREDENTIAL_ENCRYPTION_KEY`. Keep this key stable; a rotation requires re-encrypting sender credentials.
- Transport verification happens with an actual send so the worker can start even if no senders exist. SMTP failures follow BullMQ retry policy and never log credentials or message bodies.

## Rate limits

- A single Redis Lua reservation checks independent counters for sender, campaign and optional global hourly caps. This preserves independent campaign limits when several campaigns share a sender. Each counter is atomic across workers sharing Redis.
- `GLOBAL_HOURLY_LIMIT` is disabled when unset. Sender and campaign caps come from their database records.
- Minimum spacing is the larger sender/campaign delay and remains a per-sender Redis timestamp.
- Counters use fixed UTC clock-hour windows, which can allow bursts across adjacent hour boundaries. Reservations happen before SMTP, so a crash can consume a slot without sending.

## Elasticsearch reliability

- The worker commits sent status and an `email.index` outbox event in one PostgreSQL transaction. Index retries are durable and independent of delivery success.
- Elasticsearch IDs use email UUIDs, so replay and the batched `npm run search:backfill` command are idempotent. Search filters by user in Elasticsearch and re-hydrates matching IDs from owner-scoped PostgreSQL rows.
- The API logs index initialization failures and remains available; worker outbox retries index work while Elasticsearch is unavailable.

## Known limitations

- PostgreSQL, Redis and Elasticsearch connections were verified. End-to-end auth still needs the Neon Auth URL/JWKS and Google provider configured; sender delivery needs an SMTP sender row and `SMTP_CREDENTIAL_ENCRYPTION_KEY`.
- No test suite existed in the repository. TypeScript checks, production builds and Redis limiter checks pass, but 1,000-recipient, multi-process, SMTP, Slack and restart behavior still need service-backed tests.
- BullMQ job identity and database status checks reduce duplicate processing but cannot provide true exactly-once SMTP delivery.
