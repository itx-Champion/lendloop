# Architecture

This document explains how LendLoop is put together and why. For setup, see the [README](../README.md). For the threat model, see [SECURITY.md](SECURITY.md).

## System overview

```mermaid
flowchart LR
  B[Browser] -- Clerk session --> N[Next.js 16<br/>App Router]
  N -- "WebSocket + Clerk JWT (aud: convex)" --> C[(Convex<br/>queries · mutations · DB)]
  C -- "loan.* events<br/>outbox → scheduler<br/>HMAC signed" --> W[n8n<br/>Loan event notifications]
  S[n8n<br/>Overdue reminders<br/>daily 09:00 UTC] -- "signed POST /n8n/overdue-loans" --> C
  W -- "signed write-back<br/>/n8n/notifications" --> C
  S -- "signed write-back<br/>/n8n/reminders" --> C
  E[n8n<br/>Error handler] -- "signed /n8n/workflow-errors" --> C
```

| Layer | Responsibility | Does not do |
| --- | --- | --- |
| **Next.js** | Rendering, routing, server-side preloading of the public page, optimistic redirect for `/app` (`src/proxy.ts`) | Authorization decisions. The UI hides actions, the server enforces them. |
| **Clerk** | Identity: sign-in, sessions, JWTs with `aud: "convex"` and `name`/`email` claims | Roles. Roles live in Convex so a client can't edit them. |
| **Convex** | Data, business rules, RBAC, the loan state machine, the transactional outbox, signed HTTP endpoints, crons | Sending messages. That's n8n's job. |
| **n8n** | Composing and sending notifications, the daily overdue scan, error reporting | Holding business state. It reads from and writes back to Convex. |

## Data model

```mermaid
erDiagram
  users ||--o{ tools : owns
  users ||--o{ loans : borrows
  tools ||--o{ loans : "is lent in"
  loans ||--o{ outbox : "emits events"
  loans ||--o{ automationEvents : "has activity"
  users ||--o{ auditLog : "acts in"

  users {
    string tokenIdentifier UK "from Clerk"
    string name
    string email "lowercased"
    string role "user or admin"
    boolean trustedLender
  }
  tools {
    id ownerId FK
    string name
    string category
    string condition
    string description
    string status "active or removed"
  }
  loans {
    id toolId FK
    id ownerId FK "denormalised for one-read auth"
    id borrowerId FK
    string startDate "YYYY-MM-DD inclusive"
    string endDate
    string status
  }
  outbox {
    string eventType
    id loanId FK "ids only, no PII"
    id recipientId FK
    string status "pending retrying delivered dead skipped"
    number attempts
  }
  automationEvents {
    string idempotencyKey UK
    string kind
    string outcome "sent or failed"
    number deliveries
  }
```

Every query is backed by an index (`convex/schema.ts`). There are no table scans on user-facing paths. `ownerId` is copied onto `loans` so "incoming requests" and the ownership check are both a single indexed read.

## Loan state machine

All status writes go through one `transition()` function in `convex/loans.ts`. It checks the transition table, patches the loan, and enqueues the notification **in the same transaction**.

```mermaid
stateDiagram-v2
  [*] --> requested: borrower requests dates
  requested --> approved: lender approves (overlapping requests auto-declined)
  requested --> declined: lender declines
  requested --> cancelled: borrower withdraws
  approved --> returned: lender marks returned
  approved --> cancelled: borrower cancels before start date
  declined --> [*]
  cancelled --> [*]
  returned --> [*]
```

Server-side rules: no past or reversed dates, a 30-day maximum loan, a 90-day booking horizon, no borrowing your own tool, no overlap with an approved loan, and at most 20 open requests per user.

## Flow 1: request → notification (Convex → n8n)

```mermaid
sequenceDiagram
  participant U as Borrower
  participant C as Convex
  participant Q as Scheduler
  participant N as n8n (webhook)
  U->>C: loans.request(toolId, dates)
  activate C
  C->>C: validate + overlap check
  C->>C: insert loan + insert outbox row (same txn)
  C->>Q: runAfter(0, deliver)
  deactivate C
  Q->>C: build payload from CURRENT data (first names, tool, dates)
  C->>N: POST signed (x-lendloop-timestamp, x-lendloop-signature)
  N->>N: verify HMAC over raw body, 5-min window
  N-->>C: 202 Accepted
  C->>C: outbox → delivered
  N->>N: compose + send (mock), mask email in logs
  N->>C: signed POST /n8n/notifications {key: notify:<outboxId>}
  C->>C: upsert automationEvents (idempotent)
```

If the webhook fails, `deliver` reschedules itself at 10 s, 30 s, 2 m, 10 m and 30 m (with jitter), then marks the row `dead`. Admins see dead rows in **Admin → Automation** and can retry them. A cron re-drives rows stuck for more than 5 minutes, for example after a deploy.

## Flow 2: daily overdue reminders (n8n → Convex → n8n)

```mermaid
sequenceDiagram
  participant S as n8n schedule (09:00 UTC)
  participant C as Convex
  S->>C: signed POST /n8n/overdue-loans {action: list_overdue_loans}
  C-->>S: overdue loans not yet reminded today (minimal fields)
  loop each loan
    S->>S: send reminder (per-loan try/catch)
    S->>C: signed POST /n8n/reminders {key: overdue:<loanId>:<date>, outcome}
    C->>C: upsert; a late "failed" never overwrites "sent"
  end
```

Running the workflow twice on the same day sends nothing new, because the list endpoint excludes loans that already have a `sent` reminder for today.

## Activity timeline (bonus)

`loans.timeline` merges three sources into one time-ordered list for a loan:

1. **Lifecycle** from the loan row: request, decision, cancellation, return.
2. **Webhook deliveries** from `outbox`: the Convex → n8n handoff, including retries.
3. **Write-backs** from `automationEvents`: what n8n says it actually sent.

Only the borrower, the lender and admins can read it. Anyone else gets `null`, so they can't even tell whether the loan exists. Error details are admin-only.

## Key decisions and trade-offs

| Decision | Why | Trade-off |
| --- | --- | --- |
| **Roles in Convex, not Clerk metadata** | One source of truth next to the data it protects. Changed only through an internal function. | Role changes need the CLI or dashboard. That is deliberate. |
| **Transactional outbox** | A failed webhook never rolls back a user action, and a rolled-back action never sends a message. | Delivery is at-least-once, so n8n write-backs are idempotent. |
| **Payload built at delivery time** | The outbox stores ids only, so no PII sits in a queue, and edits or deletions are respected. | One extra read per delivery. |
| **Separate HMAC secret per direction** | A leaked secret on one side can't forge traffic into the other. | Two secrets to rotate. |
| **`action` literal in every signed body** | A captured, validly signed body can't be replayed against a different endpoint. | Slightly more verbose payloads. |
| **Soft delete + audit log** | Loan history stays consistent, and admin actions stay explainable. | Removed rows remain until a retention job runs. |
| **UTC calendar days** | Simple and deterministic, and the same on client, server and n8n. | "Overdue" flips at UTC midnight, not local midnight. See [PRODUCTION.md](PRODUCTION.md). |
| **Native `<dialog>`, small in-house UI kit** | Focus trap, Escape to close and inert background come from the platform, with no heavy dependencies. | Fewer ready-made components. |

## Frontend structure

```
src/
  proxy.ts                     Clerk middleware (Next 16 "proxy"): redirects signed-out users from /app
  app/
    page.tsx                   public landing (server-preloaded, live via Convex)
    app/                       signed-in area: browse, listings, requests, incoming, admin, tools/[toolId]
  components/
    ui/                        design system: button, badge, card, dialog, field, toast, skeleton, empty-state
    landing/                   hero preview, live stats, public tool list
    app/                       feature components (one per screen + dialogs, timeline, chart)
  lib/                         formatting, labels, error mapping, useAction (pending + toast)
```

Data fetching uses Convex reactive queries (`useQuery`), so every screen updates live when another user approves, returns or removes something. The public page is server-rendered with `preloadQuery` for a fast first paint, then stays live.
