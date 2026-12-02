# Kin (HiveHold)

Shared household & residential colony manager built with React 19, Vite, Tailwind CSS 4, Node.js, Express 5, and MongoDB/Mongoose.

## Key Features

- **Home ("Needs Me Today")**: Aggregated daily cockpit showing assigned tasks, personal net balance & settle-up transfers, upcoming bills (7 days), today's calendar events, active away members, pinned notices, expiring asset warranties, service reminders, and recent activity.
- **Access, Roles & Presence**: Invite links with hashed tokens, expiry, usage limits, QR code sharing, and optional approval gate; `admin`, `member`, and `guest` roles; ownership transfer & last-admin protection; Away periods that pause task/chore nudges and auto-skip rotating chores.
- **Money & Ledger**: Integer minor-unit accounting (`INR`, `USD`, `EUR`, `GBP`, `AED`, `SGD`, `CAD`, `AUD`, `JPY`, `CHF`), FX rate snapshotting with fallback cache, equal/percentage/shares/custom splits, greedy debt simplification, optional settlement confirmation, recurring bills with payer rotation, monthly category budgets (80% & 100% alerts), and CSV/PDF exports.
- **Tasks & Chores**: Multi-assignee tasks with labels, priorities, subtasks, optional photo proof, nudges (24h rate limit), fair assignment suggestions, rotating chores with away-skipping, monthly leaderboard & streaks, and overdue/due-soon reminders.
- **House Hub**: Notice board (pinning & attachments), polls (single/multi, anonymous, deadlines), shared calendar (daily/weekly/monthly recurrences + RSVP + colony overlays), threaded house chat with `@mentions` and cursor pagination, and activity feed.
- **House Management**: Private/members-only Document Vault with short-lived HMAC-signed download URLs, Maintenance logs & vendor directory + recurring service reminders, Household Assets & warranty alerts (30d/7d), and Utility Meter trackers with MoM deltas.
- **Colony & Community**: House reps & colony admins, shared colony expenses & settlements across member houses, colony board & one-vote-per-house polls, neighbor marketplace (lend/borrow/sell/free), colony events (RSVP + volunteer roster), and maintenance complaints tracker.
- **In-App Notifications**: 25 typed event triggers with deduplication, actor exclusion, and automatic away-mode filtering.

## Project Structure

- `frontend/` — React 19 + Vite + Tailwind CSS 4 + React Router 7 SPA
- `backend/` — Express 5 + Mongoose 9 + Zod + Multer + PDFKit + `node-cron` API server

## Local Setup

### 1. Prerequisites

- Node.js `>= 20`
- MongoDB (local `mongod` or MongoDB Atlas)

### 2. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env` and set `MONGO_URI`, `JWT_SECRET`, and optional flags:

- `MONGO_URI` — MongoDB connection string
- `PORT` — HTTP port (default `5000`)
- `JWT_SECRET` — Strong secret for JWT auth & signed document tokens
- `STORAGE_DRIVER` — `local` (default; future drivers: `s3`, `cloudinary`)
- `LOCAL_UPLOAD_DIR` — Optional local upload directory override (defaults to `backend/uploads`)
- `MAX_UPLOAD_MB` — Max upload size in MB (default `5`)
- `DEFAULT_CURRENCY` — Default house/user currency (default `INR`)
- `FX_API_URL` — Exchange rate API endpoint (default `https://open.er-api.com/v6/latest/USD`)
- `FX_FALLBACK_ENABLED` — `true` (default) to serve cached/fallback FX rates if live API fails
- `INVITE_DEFAULT_EXPIRY_DAYS` — Default invite link lifetime in days (default `7`)
- `CRON_ENABLED` — `true` (default) to enable scheduled FX refresh and reminders

Run database migrations in order if upgrading an existing database:

```bash
node backend/scripts/migrate-currency.js
node backend/scripts/migrate-phase1.js
node backend/scripts/migrate-phase2.js
node backend/scripts/migrate-phase3.js
```

Seed idempotent demo data (2 houses `Maple House` [INR] & `Cedar Loft` [USD], 4 users, 1 colony `Oakwood Colony`):

```bash
node backend/scripts/seed-demo.js
```

Start the API server:

```bash
npm --prefix backend start
```

### 3. Frontend Setup

```bash
cd frontend
npm install
```

Optionally create `frontend/.env` with:

```dotenv
VITE_API_URL=http://localhost:5000/api
```

Start the Vite dev server:

```bash
npm --prefix frontend run dev
```

## Verification Commands

```bash
# Backend integration & unit tests (Vitest + Supertest + MongoMemoryServer)
npm --prefix backend test

# Frontend production bundle & linter
npm --prefix frontend run build
npm --prefix frontend run lint
```

## Deployment

See [README_DEPLOYMENT.md](./README_DEPLOYMENT.md) for Render + Vercel + MongoDB Atlas deployment instructions.
