# AGENTS.md --- ReachInbox.ai

## Mission

You are the implementation agent for the ReachInbox.ai hiring
assignment. Continue from the existing repository. Inspect first,
complete remaining requirements, verify every feature, and keep the
application runnable.

**Do not restart the project or rewrite working systems.** Preserve
existing architecture and make targeted changes. Prioritize assignment
completeness and correctness over visual polish.

Before editing: 1. Inspect repository structure, package scripts,
environment variables, schema, routes, services, queues, workers, and
frontend. 2. Read the original assignment/requirements file if present.
3. Check git status and preserve all uncommitted user changes. 4. Verify
actual implementation rather than assuming the handoff notes are still
accurate. 5. Create/update `IMPLEMENTATION_STATUS.md` and
`docs/decisions.md`.

## Product requirements

Stack: - Backend: TypeScript + Express. - Queue: BullMQ + Redis. -
Database: PostgreSQL (Neon) + Drizzle ORM. - Email: Nodemailer +
Ethereal SMTP for demo delivery. - Search: Elasticsearch. - Queue
dashboard: Bull Board. - Frontend: existing Next.js/React + TypeScript +
Tailwind/styling system. - Authentication: Google login using the
selected Neon Auth integration. - Notifications: real Slack OAuth and
messages when hourly sending limits are reached. - Docker Compose may
run Redis, Elasticsearch, and optionally PostgreSQL.

Do not use cron libraries, OS cron, or periodic cron scheduling. Use
BullMQ delayed jobs and the existing transactional outbox approach.

### Backend acceptance requirements

1.  API accepts campaign scheduling requests.
2.  Campaign, recipient email rows, and outbox events are persisted
    transactionally in PostgreSQL.
3.  Outbox publisher enqueues BullMQ delayed jobs.
4.  Separate worker process sends email.
5.  Multiple senders are supported, using each sender's SMTP
    configuration.
6.  Enforce configurable worker concurrency.
7.  Enforce minimum delay between individual sends.
8.  Enforce configurable hourly limits globally/per sender/campaign.
9.  Rate limiting is atomic across workers/instances using Redis or DB
    state, never in-memory counters.
10. When a limit is reached, reschedule jobs for the next eligible time;
    never drop them or permanently fail them just for rate limiting.
11. Slack notification is sent when hourly limit is reached. Slack is
    optional if not connected. Connect/disconnect/reconnect and channel
    selection must work without redeployment.
12. Scheduling survives restarts and duplicate processing is guarded.
13. Emails are indexed in Elasticsearch and searchable through an API.
14. Bull Board displays live queue state and is not publicly exposed
    without protection.

### Frontend acceptance requirements

-   Google login.
-   Authenticated dashboard showing user name, email, avatar, and
    logout.
-   Scheduled and sent campaign/email views.
-   Compose campaign modal/page.
-   Subject and body fields.
-   Recipient upload supporting CSV and plain-text input, with parsing,
    validation, and recipient count.
-   Sender selection.
-   Start date/time, minimum delay, hourly limit.
-   Scheduled and sent lists with status/details.
-   Elasticsearch-backed email search.
-   Slack settings: connection status, connect, disconnect, channel
    selection.
-   Loading, empty, validation, success, and error states.
-   Responsive, accessible UI and reusable typed components.

Figma reference:
https://www.figma.com/design/kOTwGlESjijCYnMgtHfvfU/Outbox-Labs-Assignment?node-id=59-4050&p=f&m=dev

## Handoff: verified state as of 2026-11-03

Re-check these claims before modifying them.

### Backend and infrastructure

-   Express + TypeScript API runs locally on port `3000`.
-   `/health` previously returned
    `{"status":"healthy","service":"reachInbox-backend"}`.
-   PostgreSQL + Drizzle schema/migrations and campaign creation are
    implemented.
-   Campaign creation writes campaign, email rows, and outbox events
    transactionally.
-   Redis and Elasticsearch run through Docker Compose and are reachable
    from local WSL processes via `localhost`.
-   Local `.env` is loaded from `../.env` by existing dotenv
    configuration.
-   Local Redis URL: `redis://localhost:6379`.
-   Local Elasticsearch URL: `http://localhost:9200`.
-   Frontend URL configured as `http://localhost:3001`.
-   API and worker are run locally in WSL; Redis and Elasticsearch are
    in Docker.
-   If API/worker run inside Docker, use Compose service names
    (e.g. `redis`, `elasticsearch`), not `localhost`.

### BullMQ and email delivery

-   BullMQ delayed jobs and transactional outbox publisher are
    implemented.
-   Worker concurrency is configured by `WORKER_CONCURRENCY`; tested
    value was `5`.
-   API and worker are separate processes.
-   Ethereal SMTP verification and test email sending succeeded. Two
    test messages were accepted and preview URLs logged.
-   Delayed scheduling and minimum-delay rescheduling were observed
    working.
-   Queue is declared in `src/queue/email.queue.ts`; inspect its actual
    name rather than assuming.
-   One queue inspection showed `wait: 0`, `active: 0`, `delayed: 5`,
    `completed: 7`, `failed: 0`. Delayed jobs included future campaign
    start times and rate-limit reschedules.

### Rate limiter

-   `src/services/rate-limiter.service.ts` uses a Redis Lua script for
    atomic per-sender rate-limit reservations.
-   It uses Redis server time, a fixed UTC clock-hour window,
    reservation keys, and a next-send timestamp.
-   Result shape: `allowed`, `retryAfterMs`, `reason` (`hourly_limit`,
    `min_delay`, or `null`).
-   Effective hourly limit = minimum of campaign and sender limits.
-   Effective minimum delay = maximum of campaign and sender minimum
    delays.
-   Rejected jobs are rescheduled using BullMQ delayed-job mechanisms.
-   Reservations make retries for the same email idempotent with respect
    to slot reservation.
-   Fixed UTC hour windows can allow bursts across adjacent hour
    boundaries. Preserve/document this unless intentionally improving
    and testing it.
-   Reservation before SMTP is conservative if a worker crashes after
    reserving but before sending.
-   SMTP cannot guarantee true exactly-once delivery; never claim it
    does.

### Slack

-   Slack OAuth routes and token encryption have been implemented.
-   Bot scopes used: `chat:write`, `channels:read`.
-   Local redirect URI used: `http://localhost:3000/api/slack/callback`.
-   Slack connection succeeded; workspace name was `New Workspace`.
-   Channel listing and selection succeeded; selected channel ID was
    stored.
-   Token encryption uses AES-256-GCM and `SLACK_TOKEN_ENCRYPTION_KEY`
    (64 hex characters). Never print/request secret values.
-   Slack notification uses Redis deduplication per sender/hour and
    sends a real message on hourly-limit events.
-   Slack routes currently use `DEV_USER_ID`; replace with authenticated
    identity when Google/Neon Auth is implemented.
-   Frontend `/settings` did not exist at handoff; Slack callback
    redirected there and got a frontend 404. Implement settings
    UI/route.
-   Verify actual Slack notification delivery; OAuth connection alone
    does not prove notification delivery.

### Elasticsearch

-   Elasticsearch server version is `8.15.0`.
-   Node client was initially v9 and caused
    `Accept version must be either version 8 or 7, but found 9`.
-   Fixed by installing exact `@elastic/elasticsearch@8.15.0`. Verify
    with `npm ls @elastic/elasticsearch`; keep client/server major
    versions aligned.
-   `src/services/elasticsearch.service.ts` creates index
    `reachinbox-emails`, defines mappings, indexes documents by email
    UUID, and provides search.
-   `src/routes/search.routes.ts` exposes
    `GET /api/search/emails?q=...&page=1&limit=20`.
-   Worker indexes email after successful SMTP delivery and successful
    DB status update.
-   A two-recipient test campaign was indexed successfully;
    Elasticsearch `_count` returned `2`.
-   Emails sent before Elasticsearch integration are not automatically
    backfilled.
-   Indexing errors are logged but not yet durably retried. Add a
    retryable outbox event or equivalent.
-   PostgreSQL remains source of truth; Elasticsearch is derived.

### Current gaps / not verified complete

-   Frontend dashboard and required workflows are not yet
    complete/verified.
-   Google authentication is not implemented/verified. Neon Auth was the
    intended approach; inspect installed SDK/config before choosing
    implementation details.
-   `DEV_USER_ID` remains in some user-scoped routes (especially
    Slack/search and possibly others). Replace with verified identity
    and enforce ownership everywhere.
-   Sender-specific SMTP transport selection is not complete/verified.
    Sender rows store SMTP settings, but email service may still use one
    global SMTP transport.
-   Historical Elasticsearch backfill is outstanding.
-   Durable Elasticsearch indexing retry/outbox is outstanding.
-   Bull Board may have been added; verify route, queue wiring, and
    authentication.
-   1000+ recipient and multi-worker rate-limit overflow tests are
    outstanding.
-   Actual Slack message on hourly-limit event needs verification.
-   Final security, production configuration, and deployment checks are
    outstanding.

## Architecture decisions to preserve

1.  PostgreSQL is the source of truth. Elasticsearch is a derived search
    index.
2.  Drizzle ORM provides typed schema access and migrations.
3.  Transactional outbox: campaign, emails, and outbox events are
    committed in one DB transaction; publisher later enqueues BullMQ
    jobs.
4.  Separate API and worker processes allow independent scaling and
    isolate SMTP work from request handling.
5.  BullMQ delayed jobs handle scheduling and retry timing; no cron.
6.  Stable email UUID is used as job identity to reduce duplicate
    enqueues. DB state checks remain necessary; BullMQ IDs do not
    guarantee exactly-once sends.
7.  Conditional DB status transitions protect against concurrent
    workers; preserve compare-and-set semantics.
8.  Redis Lua limiter makes rate-limit reservations atomic across
    processes.
9.  Effective hourly limit is `min(campaign limit, sender limit)`;
    effective minimum delay is
    `max(campaign delay, sender minimum delay)`.
10. Ethereal is for test/demo delivery and preview links, not production
    inbox deliverability.
11. Elasticsearch document ID is email UUID so re-indexing is
    idempotent.
12. All user-scoped reads/writes must be scoped to verified
    authenticated user identity. Never trust browser-supplied user IDs.
13. SMTP passwords, OAuth secrets/tokens, encryption keys, database
    URLs, and auth secrets must remain in environment variables or
    encrypted storage. Never commit `.env`.

## Implementation priorities

### P0 --- inspect and protect existing work

-   Inspect git status/diff. Do not overwrite uncommitted user changes.
-   Inspect package scripts, schema, routes, queue, worker, services,
    frontend, Docker Compose, and env variable names.
-   Run backend type checks and existing tests.
-   Verify Elasticsearch client is `8.15.0` and server is `8.15.0`.
-   Verify API, worker, Redis, PostgreSQL, SMTP, Elasticsearch, and Bull
    Board.
-   Never reset Docker volumes or delete Redis/PostgreSQL data.
-   Do not casually change queue names, schema, or env variable names.

### P1 --- complete frontend

-   Reuse the existing frontend framework, styling system, component
    library, and API conventions.
-   Implement login gate and authenticated dashboard.
-   Implement compose campaign flow, sender selection, CSV/text parsing,
    validation, schedule settings, and submission.
-   Implement scheduled/sent lists and Elasticsearch search.
-   Implement Slack settings/connect/disconnect/channel selection.
-   Add loading, error, success, validation, and empty states.
-   Use a configurable frontend API base URL; do not hardcode localhost
    into application logic.
-   Avoid unnecessary dependencies.

### P2 --- authentication and authorization

-   Implement Google sign-in using the selected Neon Auth integration
    only after inspecting installed package versions and existing
    configuration.
-   Verify session/token on the backend. Client-only auth is
    insufficient.
-   Derive user identity server-side for every protected endpoint.
-   Replace `DEV_USER_ID` across all user-scoped routes/services.
-   Enforce ownership for campaigns, senders, emails, search results,
    and Slack integrations.
-   Implement logout and display signed-in user details.
-   Do not invent SDK APIs; inspect actual installed interfaces/docs.

### P3 --- sender-specific SMTP

-   Inspect sender schema and current email service.
-   Select transport/configuration using the sender attached to each
    email.
-   Never log SMTP passwords/tokens.
-   Verify transport reuse, sender identity, and failure handling.
-   Test with two sender records if feasible.

### P4 --- Elasticsearch reliability

-   Add a durable indexing outbox event after email status is committed
    as sent, or another retry mechanism consistent with existing
    architecture.
-   Keep indexing idempotent using email UUID as document ID.
-   Add a safe, rerunnable batch backfill command for sent emails in
    PostgreSQL.
-   Keep search user-scoped and validate query/pagination.
-   Test re-indexing, temporary Elasticsearch outage, retry, and
    backfill.
-   Elasticsearch availability must not determine SMTP delivery success.

### P5 --- reliability and scale

-   Test at least 1000 recipients or a representative large batch
    without synchronous sending in the API request.
-   Test multiple workers sharing Redis limiter state.
-   Test hourly-limit overflow; jobs must be delayed and eventually
    sent, not dropped/failed.
-   Test worker/API restart with pending and delayed jobs.
-   Test idempotency key and duplicate job delivery.
-   Test SMTP failure/retry and status transitions.
-   Verify Bull Board displays live queue state and is protected.
-   Verify Slack notification deduplication and reconnect/disconnect.

### P6 --- documentation and final polish

-   Add/update README with setup, env variable names (never values),
    Compose instructions, migrations, API routes, worker/frontend start,
    and test steps.
-   Maintain `docs/decisions.md` with rationale, alternatives,
    tradeoffs, and limitations.
-   Maintain `IMPLEMENTATION_STATUS.md` mapping each requirement to
    status, files, and verification evidence.
-   Provide final acceptance checklist against original assignment.

## Development commands and environment

Inspect `package.json` before relying on script names. Commands known to
exist:

``` bash
npm run dev
npm run dev:worker
npx tsc --noEmit

curl http://localhost:9200
curl "http://localhost:9200/reachinbox-emails/_count?pretty"
curl "http://localhost:3000/api/search/emails?q=test&page=1&limit=20"

grep -R "new Queue" src
npm ls @elastic/elasticsearch
docker compose ps
```

Backend directory used: `~/reachInbox/backend`. Root `.env` is loaded
from `../.env`. Preserve or improve path handling so commands work from
both repo root and backend directory.

### Local vs Docker networking

-   Process running directly in WSL: use published `localhost` ports.
-   Process inside Compose: use service names such as `redis` and
    `elasticsearch`.
-   Never use `http://elasticsearch:9200` from local WSL process; it
    will not resolve.
-   Never use `localhost` inside one container to reach another
    container; it refers to the same container.

## Coding and safety rules

-   Use TypeScript types; avoid `any`.
-   Keep route handlers thin and business logic in services.
-   Validate external inputs using Zod or the existing validation layer.
-   Use DB transactions for related writes.
-   Use parameterized ORM/query APIs; never concatenate untrusted SQL.
-   Use Redis/DB for cross-worker coordination, never in-memory
    counters.
-   Preserve graceful shutdown for workers, queues, Redis, and DB pools.
-   Avoid logging email body content, credentials, OAuth tokens, or
    secrets.
-   Never commit `.env`, private keys, tokens, or credentials.
-   Do not add cron.
-   Do not silently swallow errors; log useful structured context and
    retry durable work.
-   Keep UI accessible and responsive.
-   Keep components reusable; do not over-polish at the expense of
    required workflows.
-   Do not change dependency major versions without a compatibility
    reason.
-   Do not run destructive commands (`docker compose down -v`, volume
    deletion, database reset, migration rollback, `git reset --hard`)
    without explicit user approval.
-   Never report a feature as complete without meaningful verification.

## Correctness caveats

1.  SMTP exactly-once delivery cannot generally be guaranteed. A worker
    may send successfully and crash before persisting success. Use
    provider idempotency if available; otherwise document residual
    duplicate-send risk.
2.  Elasticsearch indexing must not determine email delivery success.
    Persist sent status independently and retry indexing durably.
3.  Rate-limit reservation before SMTP may consume capacity if a worker
    crashes before sending. Reconcile stale reservations cautiously
    without allowing duplicate sends.
4.  Fixed UTC clock-hour windows can allow bursts around adjacent hour
    boundaries. Do not call this a rolling 60-minute limit unless
    implementation changes.
5.  Timestamps ending in `Z` are UTC. India Standard Time is UTC+05:30.
    Display timezone clearly. Future campaign start times correctly
    produce delayed jobs.
6.  Ethereal messages are previewable, not delivered to real inboxes.
7.  BullMQ delayed jobs may be waiting for campaign start, minimum
    delay, or rate-limit retry. Inspect job timestamps and data before
    changing queue logic.
8.  "Outbox processed N events" means events were handled/published; it
    does not prove SMTP sends or Elasticsearch indexing succeeded.

## Autonomous execution protocol

-   Make progress in coherent batches. Do not ask for approval for every
    small implementation decision.
-   Inspect first, implement, run type checks/tests, and report actual
    results.
-   Fix root causes rather than making speculative broad changes.
-   Prefer minimal diffs and preserve working code.
-   For ambiguity, choose the simplest interpretation consistent with
    original requirements and record the assumption.
-   If credentials or external dashboard actions are needed, implement
    code paths and tell the user exactly what local setup is required.
    Never fabricate credentials or claim unverified integrations work.
-   Never ask the user to paste secrets; request only redacted errors.
-   Keep `IMPLEMENTATION_STATUS.md` current with requirement, status
    (`done`, `partial`, `not started`), files, verification, and
    limitations.
-   Keep `docs/decisions.md` current with rationale, alternatives,
    tradeoffs, and known limitations.
-   Run relevant type checks, tests, and builds before handoff.
-   Do not stop after proposing a plan. Continue implementing until
    blocked by missing credentials, unavailable services, or necessary
    user input.

## Final handoff format

At each milestone report: 1. What was implemented. 2. Files changed. 3.
Commands/tests run and actual results. 4. Remaining work. 5. Manual
setup required.

At completion provide a requirement-by-requirement acceptance checklist,
known limitations, local run instructions, and architecture decision
summary.

**Start now:** inspect the repository and original assignment file,
verify current implementation, update the status checklist, then
implement the highest-priority incomplete requirement.
