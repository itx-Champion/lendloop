# Security note

This note covers how LendLoop protects data and access, what it assumes, and what it does not yet cover.

## Threat model

| Threat | Control | Where |
| --- | --- | --- |
| A user reads or changes someone else's listing or loan | Every public Convex function starts with `requireViewer` / `requireAdmin`, then checks ownership against the **stored** record. Client-supplied ids are never trusted on their own. | `convex/lib/auth.ts`, `convex/tools.ts`, `convex/loans.ts` |
| A user promotes themselves to admin | The role lives in Convex, not in client-editable Clerk metadata. It changes only through the internal `users:setRole` function, which clients cannot call. | `convex/users.ts` |
| A UI bypass, such as calling the API directly | The UI only hides controls. The server enforces every rule again. `src/proxy.ts` is an optimistic redirect, not a gate. | all Convex functions |
| Forged calls to the n8n webhook | HMAC-SHA256 over `timestamp.rawBody`, a 5-minute window, constant-time compare | `n8n/workflows/*notifications.json` (Verify signature node) |
| Forged write-backs into Convex | The same scheme with a **different** secret. Bodies are capped at 16 KB and validated with a strict zod schema. | `convex/http.ts`, `convex/lib/hmac.ts` |
| Replaying a captured request | Timestamp window, a distinct `action` literal per endpoint, idempotent write-backs | `convex/http.ts`, `convex/automation.ts` |
| Write-backs onto the wrong loan | The reminder key must match the loan id in the body. Foreign keys are rejected. | `automation.recordReminder` |
| Secrets leaking through the repo | Secrets live only in env vars (`$env.*` in n8n, typed `env` in Convex). All `.env*` files except the examples are git-ignored, and CI greps the workflow exports. | `.gitignore`, `.github/workflows/ci.yml` |
| Abuse through volume | Input limits on every field, at most 20 open requests per user, a 30-day maximum loan, a 90-day booking horizon | `convex/lib/domain.ts` (`LIMITS`) |
| Clickjacking, MIME sniffing, referrer leaks | Security headers: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; `x-powered-by` is off | `next.config.ts` |

## Data inventory and minimisation

| Data | Who can see it | Notes |
| --- | --- | --- |
| Tool name and category | Everyone, including anonymous visitors | The public query returns exactly `{ name, category }`, with no ids, owners or descriptions. A test asserts this shape. |
| Aggregate counts | Everyone | `tools.publicStats` returns numbers only. |
| Tool description, condition, availability | Signed-in users | |
| A neighbour's name | Signed-in counterparts | **First name only.** Admins see full names, because moderating needs them. |
| Email address | Admins, plus the n8n payload for the recipient only | Never shown to other users. Lowercased at rest. |
| Borrower's free-text note | The lender of that tool | Never sent to n8n. |
| Loan activity timeline | Borrower, lender, admins | Anyone else gets `null`, which doesn't reveal that the loan exists. Error details are admin-only. |

**Automation payloads.** The outbox stores **ids only**. The webhook payload is built when it is delivered, from current data, and contains only:

- the recipient's first name and email, and their role in the loan
- the counterpart's first name
- the tool name, dates and status
- a link

It never contains other users' ids or emails, listing descriptions or free-text notes. Delivered and skipped outbox rows are **pruned after 30 days**. n8n masks emails in its logs (`m***@example.com`) and prunes execution data after 14 days (`docker-compose.yml`).

## Signing scheme

```
x-lendloop-timestamp: <unix seconds>
x-lendloop-signature: v1=hex(HMAC_SHA256(secret, "<timestamp>.<raw body>"))
```

- `CONVEX_TO_N8N_SECRET` signs outbound events. `N8N_TO_CONVEX_SECRET` signs write-backs.
- The signature is computed over the **raw bytes**, before any JSON parsing.
- Rejections return `401 invalid_signature` without saying why. The reason is logged on the server.
- If a secret is not configured, the endpoint returns `503`. It does not fail open.

## Auditability

- Listings are soft-deleted (`status: "removed"`, `removedBy`, `removedAt`).
- Admin actions write to `auditLog`: removing someone else's listing, granting or revoking Trusted Lender, retrying a dead delivery.
- Every n8n outcome is visible per loan in the activity timeline and in **Admin → Automation**.

## Verified by tests

`convex/lendloop.test.ts` covers:

- the public data shape and access while signed out
- owner vs. stranger vs. admin for every mutation, and admin-only queries
- payload minimisation and a correct signature on outbound events
- rejection of unsigned, wrongly signed and stale requests, and of a valid signature replayed against another endpoint
- idempotent write-backs, foreign-key rejection, and timeline and history visibility

## Known gaps

These are deliberate scope cuts for a take-home. Each has a plan in [PRODUCTION.md](PRODUCTION.md).

- No rate limiting per IP or user beyond the open-request cap.
- No Content-Security-Policy header yet (Clerk needs a tuned policy).
- No dual-key window for rotating the HMAC secrets.
- A webhook re-delivered after a lost `202` can send a message twice. The write-back is idempotent, but the send step isn't deduplicated yet.
- No data-export or account-deletion flow.
