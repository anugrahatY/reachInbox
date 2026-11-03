# Implementation status

Reviewed and updated on 2026-11-03. No separate assignment PDF or requirements file was present; `AGENTS.md` contains the acceptance specification.

| Requirement | Status | Implementation and evidence | Remaining limitation |
|---|---|---|---|
| Schedule campaigns through API | done | `src/routes/campaign.routes.ts`, `src/services/campaign.service.ts`, `src/utils/campaign.validation.ts` | Database connectivity is verified; authenticated campaign submission was not exercised. |
| Transactional campaign, recipients, send outbox | done | Campaign service transaction persists all three; stable idempotency key | The transaction was not exercised against the live database. |
| Outbox publishes delayed BullMQ jobs | done | `src/queue/outbox.publisher.ts`, `src/queue/email.producer.ts`; queue name `email-queue` | Live queue was `wait: 0, active: 0, delayed: 3, completed: 11, failed: 0`. |
| Separate worker and concurrency | done | `src/workers/index.ts`, `WORKER_CONCURRENCY` | Worker process not run during this turn. |
| Sender-specific SMTP | partial | `src/services/email.service.ts` caches per-sender Nodemailer transports; `src/services/smtp-crypto.service.ts` AES-GCM encrypt/decrypt; authenticated sender creation added in dashboard route | Encryption round-trip and Nodemailer non-sending SMTP connection check passed using a temporary sender record. Persisted sender delivery is not tested. Configure `SMTP_CREDENTIAL_ENCRYPTION_KEY`. |
| Per-sender, per-campaign, optional global hour limits | partial | Atomic Redis Lua reservations in `src/services/rate-limiter.service.ts`; worker reads `GLOBAL_HOURLY_LIMIT` | Parallel Redis check allowed exactly 5/20 sender reservations and enforced a campaign cap. No multi-process test. Global cap is disabled when unset. Fixed UTC hour allows boundary bursts. |
| Minimum delay and delayed rescheduling | partial | Worker uses max(sender, campaign) delay and BullMQ `moveToDelayed`; all limit buckets share Redis server time | Redis check confirmed a second send is held by minimum delay; BullMQ worker rescheduling was not run. |
| Slack connect, disconnect, reconnect, channel selection, rate-limit notifications | partial | Authenticated OAuth start/settings routes, Redis OAuth state, encrypted token, rate-limit notification service, `/settings` UI | OAuth/message delivery was not exercised; a signed-in user and Slack workspace interaction are still needed for verification. |
| Restart durability and duplicate guards | partial | PostgreSQL outbox, BullMQ stable email IDs, compare-and-set `scheduled -> processing`, retries | SMTP cannot guarantee exactly-once; process restart and duplicate-delivery tests need services. |
| Elasticsearch indexing, search, durable retry, backfill | partial | `email.index` event committed with sent state; outbox retries; authenticated search hydration; `npm run search:backfill` reruns idempotently | Backfill indexed 11 sent PostgreSQL rows with zero failures; ES count is now 11. Temporary-outage retry was not exercised. |
| Bull Board protected | partial | `/admin/queues` uses Basic Auth and returns 503 if credentials are unset | Running API returned 401 without credentials. Live queue contents were not inspected. |
| Neon Auth Google login and server ownership | partial | Frontend uses pinned `@neon/auth@0.8.2`; Express verifies signed JWTs with `jose`/Neon JWKS and derives the local user; campaign, dashboard, search, and Slack routes are protected | Neon Auth endpoint, JWT/JWKS configuration and Google provider must be enabled in Neon Console for end-to-end verification. |
| Frontend workflows | partial | Next.js dashboard, campaign compose/CSV-text input, sender selection/setup, scheduled/sent lists, search, Slack settings and user/logout UI | Requires the Neon Auth URL and API services; SMTP credentials are added in settings. |
| 1,000+ recipients, concurrent workers, retries, restarts, Slack delivery | not verified | No repository test suite or test script exists; code paths are implemented | PostgreSQL, Redis and Elasticsearch are reachable, but large-batch, multi-process, SMTP, Slack and restart acceptance tests remain to be run. |

## Verification run

- Backend `npx tsc --noEmit` and `npm run build`: passed after changes.
- Frontend `npx tsc --noEmit --incremental false` and `npm run build`: passed. Build routes include `/` and `/settings`.
- `npm ls @elastic/elasticsearch --depth=0`: 8.15.0, matching Compose Elasticsearch 8.15.0.
- `npm ls @neon/auth --depth=0`: 0.8.2.
- `git diff --check`: passed.
- `npm run db:check`: PostgreSQL connection successful.
- `npm run redis:check`: Redis 7.4.12 ping successful.
- Live BullMQ queue inspection: 0 waiting, 0 active, 3 delayed, 11 completed, 0 failed.
- AES-GCM SMTP credential round-trip and SMTP `verify()` against the configured SMTP server passed; no email was sent.
- `npm run search:backfill`: 11 sent rows indexed, zero failures; Elasticsearch `_count` returned 11 afterward.
- Elasticsearch 8.15.0 responded; `reachinbox-emails/_count` returned 4 documents.
- `GET /health` returned healthy. Unauthenticated dashboard, search, and Bull Board requests returned 401.
- Docker Compose showed Redis and Elasticsearch healthy. The API responded locally; API/worker were not listed as running Compose services.
- No repository test script exists. PostgreSQL, Redis limiter, API guard, Elasticsearch, TypeScript and production build checks above were run directly. Sender SMTP, authenticated Neon Auth, a real Slack message, 1,000 recipients and multiple worker processes still need their respective configuration or external verification.
