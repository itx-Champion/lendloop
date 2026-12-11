# LendLoop

**Borrow what you need. Lend what you don't.**

A neighbourhood tool-lending board. Neighbours list tools, request them for a date range, and approve, decline and close loans. Notifications and overdue reminders run through n8n.

**Stack:** Next.js 16 (App Router) · TypeScript · Clerk · Convex · n8n · Tailwind CSS 4 · Vitest + convex-test

---

## Contents

1. [What's in the box](#whats-in-the-box)
2. [Architecture](#architecture)
3. [Local setup](#local-setup)
4. [Environment variables](#environment-variables)
5. [Roles and access control](#roles-and-access-control)
6. [n8n integration](#n8n-integration)
7. [Security and data-minimisation decisions](#security-and-data-minimisation-decisions)
8. [Testing](#testing)
9. [What I would change for production](#what-i-would-change-for-production)

---

## What's in the box

| Area | What you get |
| --- | --- |
| **Public page** (`/`) | Tagline and a live list of available tools. It shows **name and category only**: no ids, owners or descriptions leave the server for anonymous visitors. A "Sign in to lend or borrow" button opens Clerk. |
| **Browse** (`/app`) | All tools with availability ("Available", or "On loan · back Thu 18 Dec"), filterable by category and "available now". Booked date ranges are shown so borrowers can pick free dates. |
| **My listings** | Create, edit and delete your tools (name, category, condition, short description). |
| **My requests** | Your borrow requests and loans. Withdraw a request or cancel a booking before it starts. Overdue loans are highlighted. |
| **Incoming requests** | Approve or decline requests on your tools, and mark loans returned. Overlapping pending requests are auto-declined when you approve one. |
| **Admin** | Remove any listing, view all loans, toggle **Trusted Lender**, and watch automation health: outbox delivery stats, dead-lettered events with one-click retry, n8n write-backs and workflow errors. |
| **Automation activity (bonus)** | Each loan shows its latest automation event, e.g. "Overdue reminder sent 2 days ago". |

## Architecture

```
                 ┌─────────────────────────┐
  Browser ──────▶│ Next.js 16 (App Router) │  proxy.ts: optimistic redirect for /app (UX only)
  (Clerk session)└────────────┬────────────┘
                              │ Convex client (WebSocket), Clerk JWT (aud: "convex")
                              ▼
                 ┌─────────────────────────┐
                 │ Convex                  │  queries / mutations: ALL authorization lives here
                 │  users · tools · loans  │
                 │  outbox · automationEvents · auditLog
                 └──────┬───────────▲──────┘
   loan.* events        │           │  signed HTTP endpoints (/n8n/*)
   (outbox → scheduler, │           │  overdue list · reminder & notification
    HMAC-signed)        ▼           │  write-backs · workflow errors
                 ┌─────────────────────────┐
                 │ n8n                     │  1. Loan event notifications (webhook)
                 │                         │  2. Overdue reminders (daily schedule)
                 │                         │  3. Error handler (error workflow)
                 └─────────────────────────┘
```

**Code map**

```
convex/
  schema.ts            data model + indexes (design notes inline)
  lib/auth.ts          getViewer / requireViewer / requireAdmin: the single RBAC entry point
  lib/domain.ts        enums, labels, limits (shared with the UI)
  lib/hmac.ts          sign/verify (Web Crypto, constant-time compare, replay window)
  lib/outbox.ts        transactional outbox + retry schedule
  tools.ts loans.ts    product logic; loans.ts holds the loan state machine
  automation.ts        webhook delivery, idempotent write-backs, overdue query, health
  http.ts              signed n8n → Convex endpoints (zod-validated)
  crons.ts             outbox sweeper + pruning
  seed.ts              demo data
  lendloop.test.ts     RBAC, state machine, HMAC, idempotency, retry tests
src/
  proxy.ts             Clerk middleware (Next 16 "proxy")
  app/                 routes: / and /app/{,listings,requests,incoming,admin}
  components/ui/       small design system (button, badge, dialog, field, toast…)
  components/app/      feature components
n8n/workflows/         exported workflow JSON (no secrets)
docker-compose.yml     n8n (+ optional HTTPS tunnel)
```

**Loan lifecycle** (enforced server-side in `convex/loans.ts`):

```
requested ──approve──▶ approved ──markReturned──▶ returned
    │                     │
    ├──decline──▶ declined │
    └──cancel───▶ cancelled ◀┘ (borrower, only before the start date)
```

## Local setup

Prerequisites: Node 20.9+, a free [Clerk](https://clerk.com) account, a free [Convex](https://convex.dev) account, Docker (for n8n).

```bash
git clone <this repo> && cd lendloop
npm install
```

### 1. Clerk

1. Create an application in the Clerk dashboard.
2. Enable the **Convex integration**: <https://dashboard.clerk.com/apps/setup/convex>. This adds `aud: "convex"` to session tokens.
3. Copy the publishable and secret keys into `.env.local` (see `.env.example`).

### 2. Convex

```bash
npx convex dev            # creates a dev deployment, writes CONVEX_* to .env.local, keeps syncing
# in another terminal:
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
npx convex env set APP_URL http://localhost:3000
npx convex env set CONVEX_TO_N8N_SECRET $(openssl rand -hex 32)
npx convex env set N8N_TO_CONVEX_SECRET $(openssl rand -hex 32)
npm run seed              # optional: 3 demo neighbours, 12 tools, an overdue loan
```

### 3. App

```bash
npm run dev               # http://localhost:3000
```

Sign in once, then make yourself an admin. Roles can only be changed from the CLI or dashboard, never from the app:

```bash
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

### 4. n8n

```bash
cp n8n/.env.example n8n/.env     # paste the SAME two secrets + your CONVEX_SITE_URL
docker compose up -d             # http://localhost:5678, create the owner account
docker compose exec n8n n8n import:workflow --separate --input=/workflows
```

Open n8n and **activate** the three workflows. The export keeps their ids, so the error-workflow wiring survives the import.

Convex runs in the cloud, so it needs a public URL to reach the notification webhook:

```bash
docker compose --profile tunnel up -d
docker compose logs tunnel | grep trycloudflare.com   # → https://<random>.trycloudflare.com
npx convex env set N8N_LOAN_EVENTS_WEBHOOK_URL https://<random>.trycloudflare.com/webhook/lendloop-loan-events
```

If `N8N_LOAN_EVENTS_WEBHOOK_URL` is unset, events are recorded as `skipped` and the app still works.

**Without Docker:** `npx n8n` works too. Recent n8n releases need Node 24; on Node 22 use `n8n@2.22.x`. Set the same variables as `docker-compose.yml` (`NODE_FUNCTION_ALLOW_BUILTIN=crypto`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, the two secrets and `CONVEX_SITE_URL`). Then import with `n8n import:workflow --separate --input=n8n/workflows`, activate with `n8n update:workflow --id=<id> --active=true`, and run `n8n start`.

To test the n8n side alone, send a signed Convex-shaped event:

```bash
CONVEX_TO_N8N_SECRET=... npm run n8n:sign-test                    # → 202
CONVEX_TO_N8N_SECRET=... npm run n8n:sign-test -- --bad-signature # → 401
```

## Environment variables

| Where | Name | Purpose |
| --- | --- | --- |
| `.env.local` | `NEXT_PUBLIC_CONVEX_URL`, `CONVEX_DEPLOYMENT` | Written by `npx convex dev` |
| `.env.local` | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk |
| Convex env | `CLERK_JWT_ISSUER_DOMAIN` | Clerk Frontend API URL, validated in `auth.config.ts` |
| Convex env | `APP_URL` | Base URL for links in notifications |
| Convex env | `N8N_LOAN_EVENTS_WEBHOOK_URL` | n8n webhook (optional) |
| Convex env + `n8n/.env` | `CONVEX_TO_N8N_SECRET` | HMAC key, Convex → n8n |
| Convex env + `n8n/.env` | `N8N_TO_CONVEX_SECRET` | HMAC key, n8n → Convex |
| `n8n/.env` | `CONVEX_SITE_URL`, `N8N_ENCRYPTION_KEY` | Convex HTTP actions URL, n8n credential encryption |

Convex variables are declared and validated in `convex/convex.config.ts`, so a deploy fails early if a required one is missing. All `.env*` files except the examples are git-ignored.

## Roles and access control

| Capability | user | admin |
| --- | :---: | :---: |
| Browse tools, request to borrow | ✅ | ✅ |
| Create / edit / delete **own** listings | ✅ | ✅ |
| Edit **someone else's** listing | ❌ | ❌ (moderate, don't impersonate) |
| Remove **any** listing | ❌ | ✅ (audited) |
| Approve / decline / mark returned | only on own tools | only on own tools |
| Cancel / withdraw | only own requests | only own requests |
| View all loans, automation health | ❌ | ✅ |
| Grant / revoke Trusted Lender | ❌ | ✅ (audited) |
| Change roles | ❌ | ❌ (CLI / dashboard only) |

How it is enforced:

- **Every public Convex function** starts with `requireViewer` / `requireAdmin` (`convex/lib/auth.ts`), then checks **ownership against the stored record**. Ids from the client are never trusted on their own.
- The **role lives in Convex**, not in client-editable Clerk metadata. It changes only through the internal `users:setRole` function, which clients cannot call.
- The UI hides what you can't do, but that is only UX. `proxy.ts` redirects signed-out users from `/app` as an optimistic check, and the server enforces everything again.
- Errors are typed `ConvexError({ code, message })` with user-safe messages. Unknown errors show a generic message.

## n8n integration

### Workflows (`n8n/workflows/`)

| Workflow | Trigger | Steps |
| --- | --- | --- |
| **Loan event notifications** | Webhook `POST /webhook/lendloop-loan-events` | Verify HMAC on the raw body → **202** ack → compose message → send (mock: structured log) → signed, idempotent write-back to `/n8n/notifications` |
| **Overdue reminders** | Daily 09:00 UTC (+ manual) | Signed `POST /n8n/overdue-loans` → one item per loan → send reminder (per-loan failures captured, not fatal) → signed, idempotent write-back to `/n8n/reminders` |
| **Error handler** | n8n Error Trigger (set as error workflow on both) | Report execution id, workflow, node and message to `/n8n/workflow-errors` → visible in Admin → Automation |

### Reliability

- **Transactional outbox (Convex → n8n).** The loan change and the notification intent are written in the **same Convex transaction**. Delivery runs afterwards via the scheduler, so a failed webhook never rolls back a user action, and a rolled-back action never sends a notification.
- **Retries with backoff and jitter:** 10s, 30s, 2m, 10m, 30m, then **dead-letter**. Dead events show in the admin panel with a Retry button. A cron re-drives deliveries stuck for more than 5 minutes, for example after a deploy.
- **n8n side:** every HTTP node retries (4 tries, 3 s apart). The error workflow captures anything that still fails, so failures are logged in n8n *and* written to Convex. Nothing fails silently.
- **Idempotent write-backs.** `automationEvents` has a unique `idempotencyKey`:
  - `notify:<eventId>` for notifications
  - `overdue:<loanId>:<YYYY-MM-DD>` for reminders
  - `error:<executionId>` for workflow errors

  Convex mutations are serializable transactions, so the read-then-insert cannot race. A retried write-back increments `deliveries` instead of creating a duplicate, and a late `failed` never overwrites a `sent`.
- **No duplicate reminders on re-runs.** The overdue endpoint leaves out loans that already have a `sent` reminder today, so running the workflow twice sends nothing new.

### Signing (both directions)

```
x-lendloop-timestamp: <unix seconds>
x-lendloop-signature: v1=hex(HMAC_SHA256(secret, "<timestamp>.<raw body>"))
```

- **Separate secrets per direction.** A leaked n8n secret can't forge events *into* n8n, and the reverse also holds.
- **Replay protection.**
  - Signatures older or newer than **5 minutes** are rejected.
  - Each endpoint requires a distinct `action` in a strict schema, so a captured body can't be replayed against another endpoint.
  - Write-backs are idempotent.
- **Comparison.** Signatures are compared in constant time and checked over the raw bytes.
- **Endpoint limits.** Bodies are capped at 16 KB and validated with zod (`.strict()`). Callers get `401 invalid_signature` without the reason, which is logged server-side.
- **Where secrets live.** Secrets stay in env vars (`$env.*` in n8n, `env` in Convex), never in code or in the workflow JSON. CI greps the exports to keep it that way.

## Security and data-minimisation decisions

- **Least data to anonymous users:** the public query returns `{ name, category }` only.
- **First names only between neighbours.** Borrowers and lenders see each other's first name, never email addresses. Admins see full names and emails, because moderating needs them.
- **Webhook payloads carry only what the message needs:**
  - the recipient's first name and email
  - the counterpart's first name
  - the tool name, dates and status
  - a link

  They never include other users' ids or emails, listing descriptions, or the borrower's free-text note. A test asserts this.
- **No PII copied at rest for automation.** The outbox stores **ids only**. The payload is built at delivery time from current data, so an updated or deleted email is never sent from a stale copy. Delivered outbox rows are **pruned after 30 days**.
- **Masked logs.** n8n logs mask email addresses (`m***@example.com`), and n8n execution data is pruned after 14 days in `docker-compose.yml`.
- **Server-side validation of everything.** Lengths, enums, ISO dates with real calendar checks, no past or over-long loans, booking horizon, no self-borrowing, no double booking, and a cap on open requests per user to limit abuse.
- **Soft deletes plus an audit log** for listings and admin actions, so history stays explainable.
- **HTTP hardening.** Security headers are set in `next.config.ts` (nosniff, frame-deny, referrer policy, permissions policy). The `x-powered-by` header is disabled.
- **Healthcare translation.** The same patterns apply to clinical data, where they matter more:
  - server-enforced RBAC
  - minimal payloads to integrations
  - ids-only queues
  - signed, idempotent integrations
  - retention limits
  - an audit trail

## Testing

```bash
npm test          # 19 tests: Vitest + convex-test, runs against an in-memory Convex
npm run lint
npm run typecheck
```

The tests cover:

- **Public data shape:** the public query exposes only what it should.
- **RBAC:** owner vs. stranger vs. admin, and admin-only functions.
- **Loan state machine:** invalid transitions, double booking, auto-decline of overlaps, and date validation.
- **Outbox:** payload minimisation, signature correctness, and retry → dead-letter.
- **HMAC endpoints:** unsigned, wrong-secret, stale and cross-endpoint replay are rejected.
- **Write-backs:** idempotent reminder write-backs, and no re-sending on the same day.

CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and the secret scan on every push.

## What I would change for production

- **Deployment:**
  - Vercel and a Convex **production** deployment, with a Clerk production instance on our own domain.
  - n8n on a managed host or a hardened container behind TLS, with queue mode and Postgres instead of SQLite.
- **Real channels:** replace the mock node with email (Postmark/SES) or Slack through **n8n credentials**. Add per-user notification preferences and unsubscribe links.
- **Secrets:**
  - Rotate the HMAC secrets with a dual-key window: accept `v1` signatures from the current *and* previous key.
  - Move them to a secrets manager (AWS Secrets Manager or SSM).
- **Deduplication inside n8n:** today a webhook re-delivered after a lost 202 can send the message twice; the write-back is already idempotent. In production, check `notify:<eventId>` before sending, or use a provider idempotency key.
- **Scale:**
  - Paginate the browse and admin lists (`.paginate()`).
  - Replace `.collect()` counts with `@convex-dev/aggregate`.
  - Add a search index on tool names.
  - Batch overdue reminders when there are many loans.
- **Observability:**
  - Sentry for the web app.
  - Convex log streams to Datadog.
  - Alerts on dead-lettered outbox rows and on n8n error-workflow runs.
  - An uptime check on `/health`.
- **Abuse and safety:** rate limiting (`@convex-dev/rate-limiter`), CAPTCHA on sign-up, reporting a listing, user blocking, and a CSP header.
- **Privacy and compliance:**
  - Data-export and deletion flows: delete the Clerk user, then anonymise their Convex rows.
  - A documented retention policy and a DPA with every processor.
  - In a healthcare context, a BAA and encrypted audit logs (CloudTrail-style).
- **Time zones:** dates are UTC calendar days. Store a neighbourhood time zone so "overdue" flips at local midnight.
