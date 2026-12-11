import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  automationKind,
  automationOutcome,
  loanEventType,
  loanStatus,
  outboxStatus,
  role,
  toolCategory,
  toolCondition,
} from "./lib/domain";

/**
 * Data model.
 *
 * Design notes
 * - `users` holds only what the product needs: a display name, an email for
 *   notifications, a role and the "Trusted Lender" flag. Clerk stays the source
 *   of truth for identity; we key rows by the JWT `tokenIdentifier`.
 * - Listings and loans are soft-deleted / closed rather than hard-deleted so
 *   the loan history and audit trail stay consistent.
 * - `ownerId` is denormalised onto `loans` so "incoming requests" is a single
 *   indexed read and authorization checks never need a join.
 * - `outbox` implements the transactional-outbox pattern: a loan change and
 *   its notification intent commit atomically; delivery to n8n happens after
 *   commit with retries. It stores ids only (no PII); recipient details are
 *   resolved at delivery time.
 * - `automationEvents` is the idempotent write-back target for n8n. The unique
 *   `idempotencyKey` index makes retries upserts instead of duplicates.
 */
export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.optional(v.string()),
    role,
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: toolCategory,
    condition: toolCondition,
    description: v.string(),
    status: v.union(v.literal("active"), v.literal("removed")),
    removedBy: v.optional(v.id("users")),
    removedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_status_category", ["status", "category"])
    .index("by_owner_status", ["ownerId", "status"]),

  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    /** Inclusive calendar dates, ISO `YYYY-MM-DD` (UTC). */
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatus,
    message: v.optional(v.string()),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status_end", ["status", "endDate"]),

  outbox: defineTable({
    eventType: loanEventType,
    loanId: v.id("loans"),
    recipientId: v.id("users"),
    status: outboxStatus,
    attempts: v.number(),
    nextAttemptAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    deliveredAt: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_loan", ["loanId"]),

  automationEvents: defineTable({
    idempotencyKey: v.string(),
    kind: automationKind,
    outcome: automationOutcome,
    loanId: v.optional(v.id("loans")),
    detail: v.optional(v.string()),
    /** Times n8n re-sent the same write-back (retries are counted, not duplicated). */
    deliveries: v.number(),
    occurredAt: v.number(),
  })
    .index("by_key", ["idempotencyKey"])
    .index("by_loan", ["loanId"])
    .index("by_kind_outcome", ["kind", "outcome"]),

  auditLog: defineTable({
    actorId: v.id("users"),
    action: v.string(),
    targetTable: v.string(),
    targetId: v.string(),
    detail: v.optional(v.string()),
  }),
});
