# ReachInbox

ReachInbox is an AI-powered email outreach platform designed to automate lead engagement and email workflows.

## Project Structure

```text
reachInbox/
├── frontend/       # Next.js frontend
├── backend/        # Node.js backend
├── README.md
└── .gitignore
```

## Tech Stack

- **Frontend:** Next.js, React, Tailwind CSS
- **Backend:** Node.js, Express.js, TypeScript
- **Database:** PostgreSQL (Neon), Drizzle ORM

- **Queue:** Redis, BullMQ

## Getting Started

Clone the repository:


```bash
git clone <repository-url>
cd reachInbox
```

### Backend


```bash
cd backend
npm install

npm run dev
```

### Frontend

Open another terminal:


```bash
cd frontend
npm install
npm run dev
```


Frontend: http://localhost:3000

## Environment Variables

Configure the required `.env` files separately inside the frontend and backend directories.

Refer to their respective `.env.example` files.

## Development

Frontend and backend can be developed and deployed independently.

