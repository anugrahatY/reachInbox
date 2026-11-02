# ReachInbox Backend

Backend service for ReachInbox, responsible for API handling, background jobs, and email processing.

## Tech Stack
- Node.js

- Express.js

- TypeScript
- PostgreSQL (Neon)
- Drizzle ORM
- Redis
- BullMQ

## Getting Started

```bash
# Install dependencies
npm install


# Start development server
npm run dev
```

## Environment Variables


Create a `.env` file in the backend root and configure:

```env

PORT=5000
DATABASE_URL=
REDIS_URL=
```


## Project Structure

```text
backend/
├── src/
├── drizzle/

├── drizzle.config.ts

├── package.json
├── package-lock.json
└── .env.example
```

## Database Migrations

```bash
npx drizzle-kit generate
npx drizzle-kit migrate
```

## Development

```bash

npm run dev
```

