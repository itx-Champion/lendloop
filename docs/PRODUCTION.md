# Production note

LendLoop runs as a working demo on free tiers: Vercel, Convex and Clerk (development instance), with n8n self-hosted. This note covers how it is deployed today and what I would change before real users rely on it.

## Current deployment

| Piece | Where | Notes |
| --- | --- | --- |
| Web app | Vercel, auto-deployed from `main` | Env: `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` |
| Backend | Convex production deployment | Deployed with `npx convex deploy`. Env is validated by `convex/convex.config.ts`. |
| Auth | Clerk, with the Convex integration on | Session token has `name` and `email` claims |
| Automation | n8n (Docker or `npx n8n`) | Workflows imported from `n8n/workflows/`. Secrets are in n8n's environment only. |

### Deploy runbook

1. `npm run check` (lint, typecheck, tests) must pass. CI runs the same checks on every push.
2. Deploy the backend first: `npx convex deploy`. Schema and function changes are backward compatible with the previous frontend.
3. Push to `main`. Vercel builds and promotes the frontend.
4. Smoke test: run `GET <CONVEX_SITE_URL>/health`, open the landing page, sign in, browse, then open **Admin → Automation**.
5. Roll back: use Vercel "Instant Rollback" for the frontend and redeploy the previous commit with `npx convex deploy` for the backend.

## Before real users

### Reliability and automation
- Run n8n on a managed host or a hardened container behind TLS, in **queue mode with Postgres** instead of SQLite.
- Make the send step idempotent: check `notify:<eventId>` before sending, or pass a provider idempotency key, so a webhook re-delivered after a lost `202` can't send twice.
- Replace the mock send node with real channels (Postmark or SES for email, Slack) through n8n credentials. Add per-user notification preferences and unsubscribe links.
- Batch overdue reminders when there are many loans, and page through `/n8n/overdue-loans`.

### Security
- Rotate the HMAC secrets with a dual-key window, accepting signatures from the current **and** previous key. Store the secrets in a secrets manager.
- Add rate limiting (`@convex-dev/rate-limiter`) on requests and listing creation, a bot check at sign-up, and a tuned Content-Security-Policy.
- Move to a Clerk **production** instance on our own domain.

### Scale and performance
- Paginate the browse and admin lists (`.paginate()`) and add a search index on tool names.
- Replace counted scans (`publicStats`, admin health) with `@convex-dev/aggregate`.
- Precompute availability on loan transitions instead of computing it per card.

### Observability
- Sentry for the web app, and Convex log streams to Datadog or Axiom.
- Alerts on dead-lettered outbox rows, n8n error-workflow runs and a rising failure rate (the admin 7-day chart shows the same signal).
- An uptime check on `/health`.

### Privacy and compliance
- Data export and account deletion: delete the Clerk user, then anonymise their Convex rows while keeping loan history consistent.
- A documented retention policy, a DPA with every processor, and a cookie and privacy notice.
- In a healthcare setting, the same design carries over with stricter settings: server-enforced RBAC, ids-only queues, minimal payloads, signed and idempotent integrations, retention limits, and an immutable audit trail. Add a BAA, encryption-key management and access reviews.

### Product
- Store a time zone per neighbourhood, so "overdue" flips at local midnight instead of UTC midnight.
- Reports, user blocking and a dispute flow for damaged or late returns.
