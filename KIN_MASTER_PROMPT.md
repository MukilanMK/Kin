# KIN — MASTER FEATURE BUILD PROMPT

You are a senior full-stack engineer extending an existing app called **Kin**, a shared household manager for families and flatmates. Read this entire document first. Then work through it **phase by phase**, stopping for my approval at the end of each phase.

---

## 0. Context

### Stack (existing)
- **Frontend:** React 19, Vite, Tailwind CSS 4, react-router-dom 7, axios, lucide-react (in `/frontend`)
- **Backend:** Node, Express 5, MongoDB/Mongoose, JWT auth, node-cron (in `/backend`)
- Existing concepts: Users, Houses (members, admin/creator, join requests), Tasks, Ledger/Expenses, Notes, Calendar, Chores, Bills, Colony/Community (routes in `backend/routes/community.js`), Pantry.

### Assumed prior work
The **UI redesign** is assumed done (or in progress on a separate branch). Do not redo it, and build on top of it: the "warm and friendly" design system (cream background, terracotta accent, shared primitives such as `Button`, `Input`, `Card`, `IconButton`, `FormMessage`, `PageContainer`, `SectionLabel`, `Badge`, `Avatar`, `EmptyState`, `Skeleton`, `Modal`, `Toast`). **Every new screen must use these primitives and the color/type tokens.** No raw hex colors, no hand-rolled buttons or inputs. If these primitives do not exist yet, tell me before building any UI.

### Existing backend: do not modify its security
A security fix of the **existing** backend (authorization gaps on current routes, hardcoded JWT fallback, config validation, rate limiting, and similar) is **a separate job that I will do after this one**. Therefore:
- Do **not** refactor, harden, or change the authorization of existing routes, and do not change the auth or JWT setup. Leave them exactly as they are.
- You may add small TODO comments where you notice a gap in existing code, and list those findings in your reports, but do not fix them here.
- **New routes are different:** everything you add must be written securely from the start (see Global rule 2).

### Out of scope (do NOT build)
- Anything for **Pantry or grocery lists**. Leave the existing Pantry code and page untouched: do not extend it, remove it, or add pantry notifications.
- **Platform and quality features:** PWA/offline, real-time sockets, multi-language (i18n), password reset by email, account deletion/export, audit log, onboarding walkthrough, dark-mode work.
- **ML and AI features** of any kind (no OCR, categorization models, predictions, NLP entry). "Fair assignment" below is a simple rule-based formula only.
- **Security fixes to existing code** (deferred to a separate job after this one, as described above).
- **UPI or any payment links.** Kin only records who owes whom; it never moves money.
- **Email, push, or WhatsApp notifications.** Notifications are in-app only (see Section 2).

---

## 1. Global rules (apply to every phase)

1. **Backward compatibility:** keep existing routes, response shapes, and data working. Add fields with defaults. Write a migration script (`backend/scripts/migrate-*.js`) for any schema change that affects existing documents, and make it idempotent.
2. **Authorization on every NEW route:** every new house-scoped route uses `requireHouseMember` (and `requireHouseAdmin` or a role check where specified). These small helpers are created in Phase 0 and used **only by the new code**; existing routes are not retrofitted. Sub-resources must be verified to belong to the house in the URL. New colony routes must verify the user's house belongs to the colony. Derive `userId`/`houseId` from the authenticated user and URL, never from `req.body`.
3. **Roles** (defined in Phase 1, used everywhere): `admin`, `member`, `guest`. Guests are read-only, except they can comment and react. Add a small `can(user, action)` permission helper rather than scattering role checks.
4. **Validation on new routes:** use zod (or express-validator) on all input of the new routes: types, lengths, ObjectId validity, whitelisted fields (no mass assignment).
5. **Money is stored as integer minor units** (for example paise/cents), never as floats. Use one shared `money` utility on both backend and frontend for formatting, parsing, and rounding.
6. **Pagination:** any list that can grow gets `limit` plus `cursor` (or `page`) support, with a sensible default.
7. **Notifications and activity:** each feature must emit activity-feed entries and in-app notifications through the shared services built in Phase 0. Do not write ad-hoc notification code inside feature routes.
8. **Frontend states:** every screen has loading skeletons, an empty state with friendly copy, error handling, and success toasts. Layouts must work at 360px, 768px, and 1280px.
9. **Tests:** backend tests (Jest/Vitest + supertest + mongodb-memory-server) for each feature. Every new resource needs at least one cross-house access test proving house A cannot read or modify house B's data.
10. **Style:** match the existing code style, keep components small, use consistent naming, and leave short TODO comments instead of guessing when something is ambiguous.
1
---

## 2. Two cross-cutting requirements (build in Phase 0, used by all phases)

### 2.1 In-app notifications with a notification icon

**Behavior**
- A **bell icon** sits in the app header (desktop and mobile) on every authenticated page.
- A small **unread-count badge** shows on the bell (cap the display at `9+`). No badge when the count is zero.
- Clicking the bell opens a **dropdown panel** (a bottom sheet on mobile) listing notifications, newest first, with: icon by type, title, short body, relative time ("5 min ago"), and an unread dot.
- Clicking a notification marks it read and **navigates to the relevant screen** (for example the task, expense, event, or poll).
- Panel actions: "Mark all as read" and a per-item dismiss. Include an "All / Unread" toggle and an empty state ("You're all caught up").
- The unread count refreshes by **polling** every 30 to 60 seconds and on window focus (no websockets).
- Keyboard and screen-reader accessible: the bell has an `aria-label` including the unread count, the panel is focus-trapped, and Esc closes it.

**Backend**
- `Notification` model: `userId`, `houseId` (nullable for colony or global), `type`, `title`, `body`, `link` (`{ route, entityType, entityId }`), `readAt`, `createdAt`, `dedupeKey`. Index on `(userId, readAt, createdAt)` and a **unique index on `(userId, dedupeKey)`** so reminders are never sent twice.
- A single `notificationService.notify(userIds, payload)` function that all features call. Respect **away mode** (skip task and chore reminders for members who are away) and **never notify the actor** about their own action.
- Routes (auth required, a user can only touch their own notifications):
  - `GET /api/notifications?status=all|unread&limit&cursor`
  - `GET /api/notifications/unread-count`
  - `PATCH /api/notifications/:id/read`
  - `POST /api/notifications/read-all`
  - `DELETE /api/notifications/:id`
- A `node-cron` job runner for time-based reminders (task due soon or overdue, bill due soon, calendar event starting soon, warranty or service due, recurring bill generation). Each job is **idempotent** (uses `dedupeKey`), cannot run twice in parallel, and cannot crash the process.
- Notification types to support (each feature phase triggers its own): `task_assigned`, `task_due_soon`, `task_overdue`, `task_nudge`, `task_comment`, `expense_added`, `settlement_recorded`, `bill_due_soon`, `budget_warning`, `member_joined`, `join_request`, `role_changed`, `notice_posted`, `poll_created`, `event_invite`, `event_soon`, `chat_mention`, `comment_mention`, `warranty_expiring`, `service_due`, `colony_announcement`, `colony_poll`, `colony_event`, `complaint_update`, `marketplace_request`.

### 2.2 Currency selection at login

**Behavior**
- The **login screen has a currency selector** (searchable dropdown showing code, symbol, and name). Default: the user's last saved currency, otherwise the last one used on this device, otherwise `INR`.
- The chosen currency is sent with the login request, **saved on the user profile** (`preferredCurrency`), and applied to the whole session. The user can change it later from the header or Profile (changing it later does not require logging in again).
- All money amounts across the app (ledger, bills, budgets, reports, marketplace, colony expenses) are **displayed in the user's selected currency**, formatted with `Intl.NumberFormat` for the right symbol and decimals (zero-decimal currencies such as JPY handled correctly).
- Supported list (start with): INR, USD, EUR, GBP, AED, SGD, AUD, CAD, JPY, SAR, MYR, LKR. Keep it as a config array so more can be added easily.

**Data model**
- `House.baseCurrency` (set by the admin at house creation or onboarding, defaults to INR). All balances and settle-up are **computed in the house's base currency** so every member sees consistent numbers.
- Each expense stores: `amountMinor`, `currency` (the currency it was entered in), `fxRate` (rate to the base currency at the time of entry), and `baseAmountMinor` (snapshot). Past expenses are never silently recalculated.
- An `ExchangeRate` collection (or cached document) stores `base`, `rates`, `fetchedAt`. A daily cron refreshes it from a free rates API using native `fetch`, with a **static fallback table** so the app keeps working if the API is down. Never block a request on the external API.
- Display conversion (base currency to the user's selected currency) happens on the **frontend using the rates endpoint** (`GET /api/currency/rates`), clearly labeled when converted (for example "approx.").
- When an expense is entered in a currency other than the house base currency, the form shows the converted amount live and lets the user override the rate.

**Acceptance**
- Logging in with currency X shows every amount in X. Switching currency updates every screen without a reload. Totals and settle-up stay mathematically consistent, because settlement math only ever uses base-currency integers.

---

## 3. PHASES

> Complete one phase at a time. At the end of each phase, report and wait for my approval.

---

### PHASE 0 — Foundation

Build the shared infrastructure everything else depends on.

1. Repo audit: read the whole backend and frontend, then give me a short summary (routes, models, existing features, and whether the UI redesign primitives are present). Also list the authorization gaps you notice in existing routes, **without fixing them**.
2. Create small helpers for the **new code only**: `requireHouseMember`, `requireHouseAdmin`, the `can(user, action)` permission helper, a validation helper, an async error wrapper, and a pagination helper. Reuse the existing auth middleware to identify the user (do not change it). If there is no test setup yet, add Jest or Vitest with supertest and mongodb-memory-server.
3. Money utilities (backend and frontend), the currency config, the `ExchangeRate` model plus cron plus fallback, `GET /api/currency/rates`, the login currency selector, and `User.preferredCurrency` and `House.baseCurrency` (with migration).
4. The notification system exactly as in 2.1: model, service, routes, cron runner, and the **bell icon UI** in the header.
5. `Activity` model plus `activityService.log(houseId, actorId, type, entity, summary)` for the activity feed (the feed UI is built in Phase 4).
6. A file upload service with a swappable storage driver (default: local disk in dev, Cloudinary or S3-compatible in production via env config). Validate type (images and PDF) and size (max 5 MB per file), generate safe filenames, and serve files only to authorized house members (no public guessable URLs). All attachment features reuse this.
7. A generic **comments** model and routes (`entityType`, `entityId`, `houseId`, `authorId`, `body`, `mentions`) and a generic **reactions** model, so tasks, expenses, notices, events, and documents all reuse them.
8. Tests for the above.

**Done when:** the bell shows a test notification end to end, login saves and applies currency, uploads and comments work on a sample entity, and all tests pass.

---

### PHASE 1 — Access, roles, and presence

1. **Invite links and QR codes**
   - Admin creates an invite: random unguessable token, optional expiry (default 7 days), optional max uses, can be revoked. Store only a hash of the token.
   - Public landing route `/join/:token` (works for logged-out users: log in or register, then join automatically). Show the house name and member count before joining.
   - QR code generated on the frontend (use `qrcode`) with copy-link and share buttons.
   - Joining via invite adds the user directly as `member` (a house setting lets the admin require approval, which keeps the existing join-request flow). Notify the admin with `member_joined`.
   - The old join-by-name-and-code flow keeps working.
2. **Roles and permissions**
   - Admin can change a member's role (`admin`, `member`, `guest`), remove a member, or transfer ownership. A house must always keep at least one admin. Emit `role_changed` notifications.
   - Write the permission matrix as a single documented table in the code (who can create, edit, delete, and approve each resource type) and use `can()` everywhere.
   - The members screen shows role badges and admin controls.
3. **Away mode**
   - A member sets an away period (from, to, optional note) from Profile or the Calendar. Away members: are skipped in chore rotation and task assignment suggestions, are excluded from default expense splits during that period (they can be re-added manually), show an "Away" badge, and get no task reminders.
   - The house calendar shows who is away and when.
4. Tests (permissions matrix, invite expiry and revoke and max uses, last-admin protection, away logic).

---

### PHASE 2 — Money

All amounts follow Section 2.2. Build on the existing ledger and bills.

1. **Expense splitting**
   - Split types: **equal**, **percentage** (must total 100), **custom amounts** (must total the expense), and **by shares**. Choose participants (default: all non-away members) and who paid. Support multiple payers if it is simple; otherwise a single payer.
   - Rounding: distribute leftover minor units deterministically so the shares always sum exactly to the total.
   - Edit and delete (soft delete) an expense with history; only the creator or an admin may edit. Emit activity and `expense_added` notifications to the participants.
2. **Settle-up and debt simplification**
   - "Who owes whom" view: per-member net balance, plus a **simplified list of minimum payments** (greedy net-balance algorithm; unit-test it with several scenarios, including rounding).
   - Record a **settlement** (payer, receiver, amount, date, optional note). The receiver can confirm it (optional, house setting). Keep a **settlement history**. Balances update atomically (use a transaction or an atomic update so partial writes cannot happen).
   - Notify the other party with `settlement_recorded`.
   - No payment links or integrations. Kin only records settlements.
3. **Recurring bills**
   - Bills have a name, amount (or "variable"), currency, frequency (weekly, monthly, yearly, custom interval), next due date, split rule, an optional payer rotation, and an active flag.
   - A cron job generates the upcoming instance and sends `bill_due_soon` reminders (3 days and 1 day before, via `dedupeKey`). Marking a bill instance as paid can create the matching expense automatically.
4. **Budgets**
   - Monthly budget per category (and an optional overall budget). Progress bars on the ledger. Send a `budget_warning` notification at 80% and 100% (once per month per threshold).
   - Expense **categories** are a configurable list per house with sensible defaults.
5. **Receipt attachments**
   - Attach one or more images or PDFs to an expense using the Phase 0 upload service. Preview thumbnails and a viewer.
6. **Charts and monthly reports**
   - Spending by category, spending by member, and a month-over-month trend, using a lightweight chart library (for example recharts). Month picker. A "monthly report" page with totals, top categories, who paid the most, and the settlement summary.
7. **Export**
   - Export a chosen month or date range to **CSV** and **PDF** (server-side generation, auth-checked). Exports use the house base currency and say so in the header.
8. **Multi-currency** behavior as in 2.2, including the live conversion preview in the expense form.
9. Tests: split math (all types, rounding), simplification, settlement atomicity, budget thresholds, cross-house access, currency snapshotting.

---

### PHASE 3 — Tasks and chores

1. **Subtasks, priorities, labels, due times**
   - Task fields: title, description, assignee(s), priority (low, medium, high, urgent), labels (house-level list with colors), due date and time, subtasks (checklist with progress), and status (todo, in progress, done).
   - Reminders: `task_due_soon` (a configurable lead time, default 1 day plus 1 hour) and `task_overdue` via the cron job and `dedupeKey`. Skip away members.
2. **Auto-rotating chores**
   - A chore template has: name, frequency (daily, weekly, custom days), a rotation order (a member list), and a start date. The cron job generates the next instance and assigns it to the next eligible (non-away) member in the rotation, then sends `task_assigned`.
   - If the assignee is away, the chore **skips to the next member** and records the skip. Admins can swap or reassign an instance manually.
3. **Fair assignment (rule-based, no ML)**
   - "Suggest assignee" button for new tasks, ranking non-away members by: the fewest open tasks, then the lowest completed-count in the last 30 days (weighted by priority), then the longest time since last assigned. Show the reason ("Anu has 1 open task"). The user can always override.
4. **Streaks, points, leaderboard**
   - Points per completed task (scaled by priority, bonus for on-time). The house leaderboard for the current week and month. A per-member streak for consecutive on-time completions. Keep the rules in one config file so they are easy to tweak. Keep the tone friendly, not shaming.
5. **Nudge**
   - A "Nudge" button on someone else's overdue or due-soon task, rate-limited (once per task per 24 hours per nudger). Sends `task_nudge`.
6. **Comments and photo proof**
   - Use the generic comments (with `@mentions` that notify) on tasks. Optionally require or allow a **photo proof** upload when marking a task done (a per-task toggle). Show the proof in the task detail.
7. Tests: rotation with away skipping, fair-suggestion ordering, points and streak calculation, nudge rate limit, reminder dedupe.

---

### PHASE 4 — Communication and coordination

1. **Activity feed**
   - A house feed page and a "recent activity" card on Home, showing human-readable lines ("Ravi paid the EB bill", "Anu completed Dishes"), with icons, relative time, and links to the entity. Cursor-paginated. Every feature from Phases 1 to 3 already logs to it, so add any missing hooks here.
2. **Notice board**
   - Admin and members post notices (title, body, optional attachment), admins can **pin** notices. Reactions and comments. Pinned notices show at the top of Home. Emit `notice_posted`. Sticky-note styling on the board is the one place the handmade touch is allowed.
3. **Polls and voting**
   - Create a poll: question, options (2 to 8), single or multiple choice, optional deadline, anonymous toggle. One vote per member per poll (change allowed until the deadline). Live result bars. The creator or an admin can close it. Emit `poll_created` and a reminder before the deadline.
4. **Shared calendar**
   - Month, week, and agenda views. Events: title, description, start and end (or all-day), location, an optional recurrence (daily, weekly, monthly), an invite list of members and **guests** (free-text guest names and count), and the RSVP status for each member. Show members' away periods and bill due dates as read-only overlays. Emit `event_invite` and `event_soon` reminders.
5. **House chat (simple)**
   - A single house channel with text messages, `@mentions` (emit `chat_mention`), and reply-to. No real-time sockets: poll for new messages every few seconds while the chat page is open, and back off when the tab is hidden. Messages can be deleted by the author or an admin. Cursor-paginated history.
6. **Comments and emoji reactions everywhere**
   - Add the generic comments and reactions UI (from Phase 0) to: tasks, expenses, notices, events, documents, and maintenance entries. A small reusable `CommentThread` and `ReactionBar` component.
7. Tests: poll voting rules, calendar recurrence expansion, RSVP, mention notifications, pagination, cross-house access.

---

### PHASE 5 — House management

1. **Shared document vault**
   - Upload documents (rent agreement, warranties, manuals, IDs of the house itself) with: title, category, tags, an optional expiry or renewal date, and notes. Role-based visibility: each document is visible to **all members** or **admins only**. Preview and download through authorized, expiring URLs. Use the upload service (PDF and images). Notify on upcoming expiry or renewal (`warranty_expiring`).
2. **Maintenance and repair log**
   - Entries: issue, date, status (reported, scheduled, fixed), cost (money in a currency, with an optional link to an expense), vendor, photos, and notes.
   - **Vendor contacts:** a directory (name, trade, phone, notes) with tap-to-call links.
   - **Service reminders:** recurring service items (AC servicing every 6 months, water-tank cleaning, pest control) with the next due date and a `service_due` notification via cron.
3. **Household inventory and warranty tracking**
   - Items: name, category, room, purchase date, price, serial number, photo, warranty expiry, and an attached bill or document. Filter by room and category. Warranty expiry notifications at 30 and 7 days (deduped). A "Warranty expiring soon" card on Home.
4. **Utility meter readings and bill history**
   - Meters (electricity, water, gas) with a unit and a rate (optional). Add readings with a date and an optional photo. Compute consumption between readings. Show a **history chart** and month-over-month change. An "Add as a bill or expense" shortcut that pre-fills the recurring bill or ledger entry.
5. Tests: document visibility rules, warranty and service reminders (dedupe), consumption calculation, cross-house access.

---

### PHASE 6 — Colony and community

The colony features live under `/api/community/*` (the frontend uses this prefix; `backend/routes/colony.js` is unused dead code, so do not mount it). A colony is a group of houses. Colony roles: `colony_admin` and `house_rep` (one or more members per house who may act for their house). Regular members can view and comment but not post official content unless they are a `house_rep` or `colony_admin`.

1. **Shared expenses across houses**
   - Colony-level expenses (for example the guard salary, a generator repair, festival costs) split across the member **houses** (equal, by number of residents, or custom). Each house sees what it owes, and settlement between houses reuses the Phase 2 logic at house level. Currency handling follows 2.2, with a colony base currency.
2. **Announcements and notices**
   - The colony admin posts announcements (pinned option, optional attachment). Every member of every member house gets a `colony_announcement` notification. Reactions and comments allowed.
3. **Colony polls**
   - The same poll engine as Phase 4, scoped to the colony. The voting unit is configurable: **one vote per house** (cast by a rep) or per member. Emit `colony_poll`.
4. **Marketplace and lending board**
   - Posts of type `lend`, `borrow`, `sell`, or `free`: title, description, price (optional money), photos, status (open, requested, closed), and the owning house or member. Others can send a request ("I'd like to borrow this"), which notifies the poster (`marketplace_request`). Basic search and filters. No payments handled by Kin.
5. **Event planning**
   - Colony events (festivals, meetings, cleanups) with RSVP per house, an optional volunteer sign-up list, a budget estimate (linked to a colony expense), and `colony_event` reminders. Events appear as an overlay on each house calendar.
6. **Complaints and maintenance requests**
   - A member or house submits a request (category, description, photos, location within the colony). It goes to the colony admin with a status flow (open, acknowledged, in progress, resolved) and a comment thread. The submitter gets `complaint_update` on each change. The colony admin has a triage list with filters.
7. Tests: colony membership checks on every route, the rep and admin permission rules, one-vote-per-house, colony expense splitting, request status flow, cross-colony isolation.

---

### PHASE 7 — Integration, polish, and hardening

1. **Home dashboard** pulls it all together: "needs me today" (my tasks, who I owe or am owed, bills due soon, events today), recent activity, pinned notices, warranty or service alerts, and who is away. No pantry widgets.
2. Review **every notification trigger** against the list in 2.1: confirm each fires, dedupes, respects away mode, and never notifies the actor. Add a small notification test matrix.
3. Review navigation (bottom tabs on mobile and the sidebar on desktop) so new sections fit sensibly. Suggested grouping: Home, Money (ledger, bills, budgets, reports), Tasks (tasks, chores, leaderboard), House (calendar, notices, polls, chat, documents, maintenance, inventory, meters), Colony. Profile and notifications live in the header.
4. Security pass **on the new routes only**: re-verify the authorization on every new route, produce a route-by-route table (auth requirement and the test that proves it), and check upload access rules and signed URL expiry. Also list the known gaps in the existing routes (without fixing them) so the later security job can start from that list.
5. Performance pass: indexes for every query pattern added in this document, pagination checked, and no N+1 queries on the dashboard.
6. Update `README` (project overview, features list, setup, env vars including storage and currency settings) and `README_DEPLOYMENT.md` at the repo root. Update `.env.example`.
7. Seed script with realistic demo data (two houses, several members, a colony, expenses in two currencies, tasks, bills, notices, an open poll) for demos.

---

## 4. Environment variables to add (document in `.env.example`)

- `STORAGE_DRIVER` (`local` | `cloudinary` | `s3`) and its credentials
- `MAX_UPLOAD_MB` (default 5)
- `FX_API_URL` (rates source) and `FX_FALLBACK_ENABLED`
- `DEFAULT_CURRENCY` (default `INR`)
- `INVITE_DEFAULT_EXPIRY_DAYS` (default 7)
- `CRON_ENABLED` (so crons can be disabled in tests)

---

## 5. Working method

- At the start, show me the repo summary and a **short plan for Phase 0**, then wait for my go-ahead.
- Before each later phase, list the **new models, routes (with auth rules), and screens** you plan to add, and wait for my approval.
- Make small, reviewable commits grouped by feature. Never refactor unrelated code.
- If a requirement conflicts with existing code, **keep existing behavior, add a TODO, and tell me**. Do not silently change it.
- If you discover bugs or risks outside this scope, list them separately instead of fixing large ones silently.

## 6. Final deliverable (after Phase 7)

- A feature checklist mapped to this document (done, partial, skipped, with the reason)
- A route-by-route auth table for all new routes
- A list of schema changes and migrations to run, in order
- The manual steps I must do (env vars, storage setup, cron settings)
- Known limitations and a prioritized list of what to improve next

**Begin now with the Phase 0 repo audit and plan. Do not write code until I approve it.**
