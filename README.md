# LendLoop

**Borrow what you need. Lend what you don't.**

A neighbourhood tool-lending board. Neighbours list tools, request them for a date range, approve or decline requests, and close loans. Notifications and overdue reminders run through n8n with signed, idempotent, retried integrations.

[![CI](https://github.com/itx-Champion/lendloop/actions/workflows/ci.yml/badge.svg)](https://github.com/itx-Champion/lendloop/actions/workflows/ci.yml)
&nbsp;**Live demo:** <https://lendloop-topaz.vercel.app>

**Stack:** Next.js 16 (App Router) · TypeScript (strict) · Clerk · Convex · n8n · Tailwind CSS 4 · Vitest + convex-test

| Doc | What's in it |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Diagrams, data model, the loan state machine, both automation flows, key decisions and trade-offs |
| [docs/SECURITY.md](docs/SECURITY.md) | Security note: threat model, data inventory and minimisation, signing scheme, known gaps |
| [docs/PRODUCTION.md](docs/PRODUCTION.md) | Production note: current deployment, deploy runbook, what changes before real users |

---

## Contents

1. [Review in 5 minutes](#review-in-5-minutes)
2. [Requirements → implementation](#requirements--implementation)
3. [Features](#features)
4. [Architecture at a glance](#architecture-at-a-glance)
5. [Project structure](#project-structure)
6. [Local setup](#local-setup)
7. [Environment variables](#environment-variables)
8. [Roles and access control](#roles-and-access-control)
9. [n8n integration](#n8n-integration)
10. [Security and data minimisation](#security-and-data-minimisation)
11. [Testing](#testing)
12. [Production](#production)
13. [AI assistance disclosure](#ai-assistance-disclosure)

---

## Review in 5 minutes

1. **Public page:** open the [live demo](https://lendloop-topaz.vercel.app) signed out. The list shows only tool **names and categories**, and the counters are aggregates. Nothing else leaves the server for anonymous visitors.
2. **Borrow:** sign in, then filter **Browse** by category or "Available now". Open a tool, check its booked dates, and request it for a few days.
3. **Lend:** in a second browser profile, sign in as another user. List a tool, approve the request from **Incoming**, then **Mark returned**.
4. **Activity timeline:** click **Activity** on any loan to see the lifecycle, the Convex → n8n webhook deliveries and the n8n write-backs in one ordered list.
5. **Read the code in this order:**
   - [`convex/lib/auth.ts`](convex/lib/auth.ts): the single RBAC entry point
   - [`convex/loans.ts`](convex/loans.ts): the state machine and the transactional outbox
   - [`convex/http.ts`](convex/http.ts) and [`convex/automation.ts`](convex/automation.ts): signed endpoints, idempotent write-backs, retries
   - [`n8n/workflows/`](n8n/workflows): the three workflows
   - [`convex/lendloop.test.ts`](convex/lendloop.test.ts): 23 tests

> Admin is a server-side role that the app can't grant. To try the admin console, run the app locally and use `users:setRole` (see [Local setup](#local-setup)), or ask me to promote your test account on the demo.

## Requirements → implementation

| Requirement | Implementation | Verified by |
| --- | --- | --- |
| Public tagline, read-only list (name and category only), "Sign in to lend or borrow" | `src/app/page.tsx`, `tools.listPublic` | test: *exposes only name and category* |
| List a tool (name, category, condition, description) | `tools.create` / `tools.update`, `listing-dialog.tsx` | tests: RBAC, validation |
| Request to borrow for a date range | `loans.request` (dates, overlap, limits) | tests: date validation, double booking |
| Approve or decline requests on your own tools | `loans.approve` / `loans.decline` (owner only; overlapping requests auto-declined) | tests: *only the lender can approve…* |
| Mark a loan returned | `loans.markReturned` (owner only) | state-machine tests |
| All tools with availability and a category filter | `tools.browse` + `lib/availability.ts`, `browse-tools.tsx` | |
| My listings / My requests / Incoming requests | `tools.myListings`, `loans.mine`, `loans.incoming` | |
| Admin: remove any listing, view all loans, mark Trusted Lender | `tools.remove` (audited), `loans.adminAll`, `users.setTrustedLender` (audited) | tests: *admins remove any listing*, *admin-only functions* |
| **RBAC enforced in Convex** | `requireViewer` / `requireAdmin` + ownership checks on stored records | tests: owner vs. stranger vs. admin |
| n8n: request-notification webhook from Convex | outbox → `automation.deliver` → `lendloop-loan-event-notifications.json` | test: *signs the payload, minimises fields* |
| n8n: daily overdue reminders (fetch, then write status back) | `/n8n/overdue-loans` + `/n8n/reminders`, `lendloop-overdue-reminders.json` | tests: overdue fields, idempotent reminders |
| HMAC in both directions | `lib/hmac.ts`, `http.ts`, the n8n "Verify signature" node | tests: unsigned, wrong, stale and cross-endpoint replay rejected |
| Secrets in env, not in exported JSON | `$env.*` in n8n, typed `env` in Convex | CI secret grep on `n8n/workflows` |
| Idempotent write-backs | unique `idempotencyKey` upsert in `automationEvents` | tests: idempotent reminders, workflow errors |
| Retries + error workflow | outbox backoff → dead-letter + admin retry; HTTP node retries; `lendloop-error-handler.json` | test: *retries with backoff and dead-letters* |
| **Bonus:** automation activity per loan | `loans.timeline`, Activity dialog, admin 7-day chart (`automation.dailyStats`) | tests: timeline visibility, daily buckets |

## Features

| Area | What you get |
| --- | --- |
| **Landing** (`/`) | Product-style hero, live aggregate stats, how it works, a trust section, and the public tool list. Server-preloaded, then live. Entrance animations respect `prefers-reduced-motion`. |
| **Browse** (`/app`) | All tools with availability ("Available", "On loan · back Thu 18 Dec", or "overdue"), category chips, an "Available now" toggle, and a live "N tools · M available now" count. |
| **Tool page** (`/app/tools/[id]`) | Details, the lender (with a Trusted Lender badge), booked dates and a request button. The owner also sees the loan history with per-loan timelines. |
| **My listings** | Create, edit and delete your tools, with a pending-request count for each. |
| **My requests** | Your requests and loans. Withdraw a request or cancel a booking before it starts. Overdue loans are highlighted, and the nav shows an overdue badge. |
| **Incoming** | Approve, decline and mark returned. The nav shows a pending-request badge. |
| **Activity timeline** | Each loan's lifecycle plus every webhook delivery and n8n write-back, with icon and label (never colour alone). |
| **Admin** | Outbox health, a 7-day stacked chart of sent vs. failed (with a table view), dead-letter retry, recent write-backs, all loans with timelines, listing moderation, and the Trusted Lender switch. |

The UI is built from a small in-house design system (`src/components/ui`): a native `<dialog>` with focus handling, toasts, skeletons and empty states, and it is responsive with a second nav row on mobile.

## Architecture at a glance

```mermaid
flowchart LR
  B[Browser] -- Clerk session --> N[Next.js 16]
  N -- "Convex client + Clerk JWT" --> C[(Convex<br/>all authorization)]
  C -- "outbox → signed webhook" --> W[n8n: notifications]
  S[n8n: daily reminders] -- "signed fetch" --> C
  W -- "signed write-back" --> C
  S -- "signed write-back" --> C
  E[n8n: error handler] -- "signed report" --> C
```

```
requested ──approve──▶ approved ──markReturned──▶ returned
    │                     │
    ├──decline──▶ declined │
    └──cancel───▶ cancelled ◀┘ (borrower, only before the start date)
```

Sequence diagrams, the data model and design trade-offs are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Project structure

```
convex/
  schema.ts              data model + indexes (design notes inline)
  convex.config.ts       typed, validated environment variables
  lib/
    auth.ts              getViewer / requireViewer / requireAdmin: the single RBAC entry point
    domain.ts            enums, labels, limits (shared with the UI)
    hmac.ts              sign / verify (Web Crypto, constant-time, replay window)
    outbox.ts            transactional outbox + retry schedule
    availability.ts      on-loan / booked-range computation
  tools.ts               listings: public feed, browse, detail, CRUD, moderation, public stats
  loans.ts               loan state machine, request rules, views, activity timeline
  automation.ts          webhook delivery, idempotent write-backs, overdue query, health, daily stats
  http.ts                signed n8n → Convex endpoints (zod-validated, size-capped)
  crons.ts               outbox sweeper + 30-day pruning
  seed.ts                demo data
  lendloop.test.ts       23 tests (convex-test, in-memory backend)
src/
  proxy.ts               Clerk middleware (Next 16 "proxy")
  app/                   routes: / and /app/{,listings,requests,incoming,admin,tools/[toolId]}
  components/ui/         design system
  components/landing/    hero preview, live stats, public list
  components/app/        feature screens, dialogs, timeline, automation chart
  lib/                   formatting, labels, error mapping, useAction
n8n/workflows/           exported workflow JSON (no secrets)
docs/                    architecture, security note, production note
scripts/send-test-event.mjs   signed test event for the n8n webhook
docker-compose.yml       n8n (+ optional HTTPS tunnel)
.github/workflows/ci.yml lint · typecheck · tests · secret scan
```

## Local setup

Prerequisites: Node 22 (`.nvmrc`), free [Clerk](https://clerk.com) and [Convex](https://convex.dev) accounts, and Docker for n8n (or see [Without Docker](#4-n8n)).

```bash
git clone https://github.com/itx-Champion/lendloop.git && cd lendloop
npm install
```

### 1. Clerk

1. Create an application in the Clerk dashboard.
2. Enable the **Convex integration**: <https://dashboard.clerk.com/apps/setup/convex>. This adds `aud: "convex"` to session tokens.
3. In **Sessions → Customize session token**, add `{"name": "{{user.full_name}}", "email": "{{user.primary_email_address}}"}`.
4. Copy the publishable and secret keys into `.env.local` (see `.env.example`).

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

Sign in once, then make yourself an admin. Roles can only be changed from the CLI or the dashboard, never from the app:

```bash
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
npx convex run seed:listingsFor '{"email":"you@example.com"}'   # optional: 5 listings for you
```

### 4. n8n

```bash
cp n8n/.env.example n8n/.env     # paste the SAME two secrets + your CONVEX_SITE_URL
docker compose up -d             # http://localhost:5678, create the owner account
docker compose exec n8n n8n import:workflow --separate --input=/workflows
```

Open n8n and **activate** the three workflows. The exports keep their ids, so the error-workflow wiring survives the import.

Convex runs in the cloud, so it needs a public URL to reach the notification webhook:

```bash
docker compose --profile tunnel up -d
docker compose logs tunnel | grep trycloudflare.com   # → https://<random>.trycloudflare.com
npx convex env set N8N_LOAN_EVENTS_WEBHOOK_URL https://<random>.trycloudflare.com/webhook/lendloop-loan-events
```

If `N8N_LOAN_EVENTS_WEBHOOK_URL` is unset, events are recorded as `skipped` and the app still works.

**Without Docker:** `npx n8n` works too. Recent n8n releases need Node 24; on Node 22 use `n8n@2.22.x`.

1. Set the same variables as `docker-compose.yml`: `NODE_FUNCTION_ALLOW_BUILTIN=crypto`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, the two secrets and `CONVEX_SITE_URL`.
2. Import the workflows: `n8n import:workflow --separate --input=n8n/workflows`.
3. Activate each one: `n8n update:workflow --id=<id> --active=true`.
4. Start n8n: `n8n start`.

To test the n8n side on its own, send a signed, Convex-shaped event:

```bash
CONVEX_TO_N8N_SECRET=... npm run n8n:sign-test                    # → 202
CONVEX_TO_N8N_SECRET=... npm run n8n:sign-test -- --bad-signature # → 401
```

## Environment variables

| Where | Name | Purpose |
| --- | --- | --- |
| `.env.local` / Vercel | `NEXT_PUBLIC_CONVEX_URL`, `CONVEX_DEPLOYMENT` | Written by `npx convex dev` |
| `.env.local` / Vercel | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk |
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
| See a loan's activity timeline | only as borrower or lender | ✅ (with error details) |
| View all loans, automation health and chart | ❌ | ✅ |
| Grant / revoke Trusted Lender | ❌ | ✅ (audited) |
| Change roles | ❌ | ❌ (CLI / dashboard only) |

How it is enforced:

- **Every public Convex function** starts with `requireViewer` / `requireAdmin` (`convex/lib/auth.ts`), then checks **ownership against the stored record**. Ids from the client are never trusted on their own.
- The **role lives in Convex**, not in client-editable Clerk metadata. It changes only through the internal `users:setRole` function, which clients cannot call.
- The UI hides what you can't do, but that is only UX. `proxy.ts` redirects signed-out users from `/app` as an optimistic check, and the server enforces everything again.
- Errors are typed `ConvexError({ code, message })` with user-safe messages. Unknown errors show a generic message.

## n8n integration

| Workflow | Trigger | Steps |
| --- | --- | --- |
| **Loan event notifications** | Webhook `POST /webhook/lendloop-loan-events` | Verify HMAC on the raw body → **202** ack → compose message → send (mock: structured log, masked email) → signed, idempotent write-back to `/n8n/notifications` |
| **Overdue reminders** | Daily 09:00 UTC (+ manual) | Signed `POST /n8n/overdue-loans` → one item per loan → send reminder (per-loan failures captured, not fatal) → signed, idempotent write-back to `/n8n/reminders` |
| **Error handler** | n8n Error Trigger (set as the error workflow on both) | Report execution id, workflow, node and message to `/n8n/workflow-errors` → visible in **Admin → Automation** |

**Reliability**

- **Transactional outbox:** the loan change and its notification intent commit in the **same transaction**. Delivery runs afterwards via the scheduler.
- **Retries:** 10 s, 30 s, 2 m, 10 m and 30 m with jitter, then **dead-letter**, with a Retry button in Admin. A cron re-drives stuck deliveries. On the n8n side, HTTP nodes retry 4 times, 3 s apart.
- **Idempotent write-backs:** `automationEvents.idempotencyKey` is unique. The keys are `notify:<eventId>`, `overdue:<loanId>:<YYYY-MM-DD>` and `error:<executionId>`. A retried write-back increments `deliveries`, and a late `failed` never overwrites a `sent`.
- **No duplicate reminders:** the overdue endpoint excludes loans already reminded today, so a re-run sends nothing new.

**Signing (both directions, separate secrets)**

```
x-lendloop-timestamp: <unix seconds>
x-lendloop-signature: v1=hex(HMAC_SHA256(secret, "<timestamp>.<raw body>"))
```

There is a 5-minute replay window, a constant-time compare over the raw bytes, a strict zod schema with a distinct `action` per endpoint, and a 16 KB body cap. Rejections return `401` without the reason.

## Security and data minimisation

The full note, with the threat model, data inventory and known gaps, is in [docs/SECURITY.md](docs/SECURITY.md). The short version:

- Anonymous visitors get `{ name, category }` and aggregate counts, nothing else.
- Neighbours see each other's **first names only**, never email addresses.
- The outbox stores **ids only**. Webhook payloads are built at delivery time and carry only what the message needs, never descriptions, notes or other users' ids. Delivered rows are pruned after 30 days.
- n8n logs mask emails, and execution data is pruned after 14 days.
- All input is validated on the server. Listings are soft-deleted, and admin actions are audited.
- Security headers are set in `next.config.ts`, and secrets live only in env.

## Testing

```bash
npm run check     # lint + typecheck + tests
npm test          # 23 tests: Vitest + convex-test against an in-memory Convex
```

The tests cover:

- **Public data shape** and access while signed out.
- **RBAC:** owner vs. stranger vs. admin, and admin-only functions.
- **Loan state machine:** invalid transitions, double booking, auto-decline of overlaps, and date validation.
- **Outbox:** the intent is written in the same transaction, payloads are minimised, signatures are correct, and retries end in dead-letter.
- **HMAC endpoints:** unsigned, wrong-secret, stale and cross-endpoint replay are rejected.
- **Write-backs:** idempotent reminders, foreign-key rejection, and workflow errors recorded once.
- **Detail, timeline and stats:** owner-only history, timeline limited to the two parties and admins, counts-only public stats, admin-only daily buckets.

CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and the secret scan on every push and pull request.

## Production

[docs/PRODUCTION.md](docs/PRODUCTION.md) covers the current deployment (Vercel, a Convex production deployment and Clerk), the deploy and rollback runbook, and the changes I would make before real users:

- n8n in queue mode on Postgres
- deduplicating the send step
- HMAC key rotation
- rate limiting and a CSP header
- pagination and aggregates
- observability and alerts
- data export and deletion
- per-neighbourhood time zones

## AI assistance disclosure

This project was built with substantial help from an AI coding assistant (Claude, through Claude Code), which wrote much of the code and documentation. I set the requirements and priorities, directed the work, ran the app and the n8n workflows end to end, and reviewed the result. The behaviour described here is covered by the test suite or was checked by hand in the running app.
