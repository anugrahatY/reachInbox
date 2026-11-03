# ReachInbox frontend

Next.js 16 dashboard for ReachInbox. It uses Neon Auth for Google sign-in and calls the backend with verified Neon Auth JWTs.

## Setup

1. Copy `.env.template` to `.env.local`.
2. Set `NEXT_PUBLIC_API_URL` to the backend origin (local default: `http://localhost:3000`).
3. Set `NEXT_PUBLIC_NEON_AUTH_URL` to the Neon Auth base URL from the Neon Console. Enable Google sign-in and add this app origin (local default: `http://localhost:3001`) to Neon Auth trusted origins.
4. Run `npm install` and `npm run dev -- --port 3001`.

The backend requires its own Neon JWKS setting (`NEON_AUTH_JWKS_URL`) and verifies every user-scoped request. See `../backend/README.md` for database, Redis, Elasticsearch, Slack and SMTP configuration.

## Included workflows

- Google sign-in, profile display and logout.
- Dashboard with campaigns, scheduled emails and sent email history.
- Campaign composer with sender, subject/body, pasted or CSV/text recipients, validation, start time, minimum delay and hourly limit.
- Elasticsearch email search and Slack notification settings.
- Sender setup with SMTP credential submission over the configured API origin; the backend encrypts passwords before storage.

## Commands

```bash
npm run dev -- --port 3001
npx tsc --noEmit --incremental false
npm run build
```
