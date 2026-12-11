import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { audit } from "./lib/audit";
import { publicName, requireAdmin, requireAdminForQuery } from "./lib/auth";
import { addDays, daysBetween, todayUtc } from "./lib/dates";
import { automationOutcome } from "./lib/domain";
import { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "./lib/hmac";
import { MAX_ATTEMPTS, retryDelayMs } from "./lib/outbox";

/* -------------------------------------------------------------------------- */
/* Outbound: Convex → n8n "loan event" webhook                                 */
/* -------------------------------------------------------------------------- */

const DELIVERY_TIMEOUT_MS = 10_000;

/**
 * Builds the webhook payload at delivery time from current data. It contains
 * only what a notification needs: the recipient's first name and email, the
 * counterpart's first name, the tool name and the dates. No ids of other users,
 * no descriptions, no free-text messages.
 */
export const buildLoanEvent = internalQuery({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.db.get(outboxId);
    if (!row || row.status === "delivered" || row.status === "skipped" || row.status === "dead") {
      return null;
    }
    const loan = await ctx.db.get(row.loanId);
    const recipient = await ctx.db.get(row.recipientId);
    if (!loan || !recipient) return null;
    const tool = await ctx.db.get(loan.toolId);
    const counterpartId = recipient._id === loan.ownerId ? loan.borrowerId : loan.ownerId;
    const counterpart = await ctx.db.get(counterpartId);
    const recipientIsLender = recipient._id === loan.ownerId;
    const appUrl = env.APP_URL ?? "http://localhost:3000";

    return {
      id: row._id,
      type: row.eventType,
      occurredAt: new Date(row._creationTime).toISOString(),
      attempt: row.attempts + 1,
      recipient: {
        firstName: publicName(recipient),
        email: recipient.email ?? null,
        role: recipientIsLender ? "lender" : "borrower",
      },
      loan: {
        id: loan._id,
        status: loan.status,
        startDate: loan.startDate,
        endDate: loan.endDate,
        toolName: tool?.name ?? "a tool",
        counterpartFirstName: counterpart ? publicName(counterpart) : "A neighbor",
      },
      link: `${appUrl}/app/${recipientIsLender ? "incoming" : "requests"}`,
    };
  },
});

export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const url = env.N8N_LOAN_EVENTS_WEBHOOK_URL;
    const secret = env.CONVEX_TO_N8N_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.automation.markOutbox, {
        outboxId,
        result: { kind: "skipped", reason: "n8n webhook not configured" },
      });
      return;
    }

    const payload = await ctx.runQuery(internal.automation.buildLoanEvent, { outboxId });
    if (!payload) return; // already handled, or the loan/user was deleted

    const body = JSON.stringify(payload);
    const { timestamp, signature } = await sign(secret, body);
    let error: string | null = null;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-lendloop-event-id": payload.id,
          [TIMESTAMP_HEADER]: timestamp,
          [SIGNATURE_HEADER]: signature,
        },
        body,
        signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
      });
      if (!res.ok) error = `HTTP ${res.status}`;
    } catch (e) {
      error = e instanceof Error ? `${e.name}: ${e.message}` : "network error";
    }

    await ctx.runMutation(internal.automation.markOutbox, {
      outboxId,
      result: error ? { kind: "failed", error } : { kind: "delivered" },
    });
  },
});

export const markOutbox = internalMutation({
  args: {
    outboxId: v.id("outbox"),
    result: v.union(
      v.object({ kind: v.literal("delivered") }),
      v.object({ kind: v.literal("skipped"), reason: v.string() }),
      v.object({ kind: v.literal("failed"), error: v.string() }),
    ),
  },
  handler: async (ctx, { outboxId, result }) => {
    const row = await ctx.db.get(outboxId);
    if (!row || row.status === "delivered") return;
    const attempts = row.attempts + 1;
    const now = Date.now();

    if (result.kind === "delivered") {
      await ctx.db.patch(outboxId, {
        status: "delivered",
        attempts,
        deliveredAt: now,
        lastError: undefined,
        nextAttemptAt: undefined,
      });
      return;
    }
    if (result.kind === "skipped") {
      await ctx.db.patch(outboxId, {
        status: "skipped",
        attempts,
        lastError: result.reason,
        nextAttemptAt: undefined,
      });
      return;
    }

    if (attempts >= MAX_ATTEMPTS) {
      // Dead-lettered: surfaced on the admin automation panel, never silent.
      await ctx.db.patch(outboxId, {
        status: "dead",
        attempts,
        lastError: result.error,
        nextAttemptAt: undefined,
      });
      console.error(`[outbox] ${outboxId} dead after ${attempts} attempts: ${result.error}`);
      return;
    }
    const delay = retryDelayMs(attempts);
    await ctx.db.patch(outboxId, {
      status: "retrying",
      attempts,
      lastError: result.error,
      nextAttemptAt: now + delay,
    });
    await ctx.scheduler.runAfter(delay, internal.automation.deliver, { outboxId });
    console.warn(`[outbox] ${outboxId} attempt ${attempts} failed (${result.error}); retry in ${delay}ms`);
  },
});

/**
 * Safety net (cron): re-schedules deliveries that are overdue by more than
 * 5 minutes, e.g. if a scheduled action was lost during a deploy.
 */
export const sweepStuckOutbox = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - 5 * 60_000;
    let rescheduled = 0;
    for (const status of ["pending", "retrying"] as const) {
      const rows = await ctx.db
        .query("outbox")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(200);
      for (const row of rows) {
        if ((row.nextAttemptAt ?? 0) < cutoff) {
          await ctx.db.patch(row._id, { nextAttemptAt: Date.now() });
          await ctx.scheduler.runAfter(0, internal.automation.deliver, { outboxId: row._id });
          rescheduled++;
        }
      }
    }
    if (rescheduled > 0) console.warn(`[outbox] rescheduled ${rescheduled} stuck deliveries`);
  },
});

/** Data minimisation (cron): drop delivered/skipped outbox rows after 30 days. */
export const pruneOutbox = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - 30 * 86_400_000;
    for (const status of ["delivered", "skipped"] as const) {
      const rows = await ctx.db
        .query("outbox")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(500);
      for (const row of rows) {
        if (row._creationTime < cutoff) await ctx.db.delete(row._id);
      }
    }
  },
});

/* -------------------------------------------------------------------------- */
/* Inbound: n8n → Convex (called from http.ts after signature verification)    */
/* -------------------------------------------------------------------------- */

/** Overdue loans for the daily reminder workflow, minus ones already reminded today. */
export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUtc();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", today))
      .take(500);

    const result = [];
    for (const loan of loans) {
      const reminderKey = `overdue:${loan._id}:${today}`;
      const already = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", reminderKey))
        .unique();
      if (already?.outcome === "sent") continue;

      const [borrower, tool] = await Promise.all([
        ctx.db.get(loan.borrowerId),
        ctx.db.get(loan.toolId),
      ]);
      if (!borrower) continue;
      result.push({
        loanId: loan._id,
        reminderKey,
        borrower: { firstName: publicName(borrower), email: borrower.email ?? null },
        toolName: tool?.name ?? "a tool",
        endDate: loan.endDate,
        daysOverdue: daysBetween(loan.endDate, today),
      });
    }
    return { asOf: today, loans: result };
  },
});

/**
 * Idempotent upsert keyed by `idempotencyKey`. Convex mutations are
 * serializable transactions, so the read-then-write cannot race: n8n retries
 * of the same write-back update one row instead of creating duplicates.
 * A "sent" outcome is never downgraded to "failed" by a late retry.
 */
async function upsertAutomationEvent(
  ctx: MutationCtx,
  args: {
    idempotencyKey: string;
    kind: Doc<"automationEvents">["kind"];
    outcome: Doc<"automationEvents">["outcome"];
    loanId?: Id<"loans">;
    detail?: string;
  },
): Promise<{ created: boolean }> {
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
    .unique();
  const detail = args.detail?.slice(0, 500);
  if (existing) {
    await ctx.db.patch(existing._id, {
      deliveries: existing.deliveries + 1,
      ...(existing.outcome === "failed" && args.outcome === "sent"
        ? { outcome: "sent" as const, occurredAt: Date.now(), detail }
        : {}),
    });
    return { created: false };
  }
  await ctx.db.insert("automationEvents", {
    ...args,
    detail,
    deliveries: 1,
    occurredAt: Date.now(),
  });
  return { created: true };
}

export const recordReminder = internalMutation({
  args: {
    loanId: v.string(),
    reminderKey: v.string(),
    outcome: automationOutcome,
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    if (!loanId || !(await ctx.db.get(loanId))) return { status: "not_found" as const };
    // The key must belong to this loan: n8n can't write reminders onto other loans.
    if (!/^overdue:[^:]+:\d{4}-\d{2}-\d{2}$/.test(args.reminderKey) ||
        !args.reminderKey.startsWith(`overdue:${loanId}:`)) {
      return { status: "invalid_key" as const };
    }
    const { created } = await upsertAutomationEvent(ctx, {
      idempotencyKey: args.reminderKey,
      kind: "overdue_reminder",
      outcome: args.outcome,
      loanId,
      detail: args.detail,
    });
    return { status: created ? ("created" as const) : ("duplicate" as const) };
  },
});

export const recordNotification = internalMutation({
  args: {
    eventId: v.string(),
    outcome: automationOutcome,
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const outboxId = ctx.db.normalizeId("outbox", args.eventId);
    const row = outboxId ? await ctx.db.get(outboxId) : null;
    if (!row) return { status: "not_found" as const };
    const { created } = await upsertAutomationEvent(ctx, {
      idempotencyKey: `notify:${row._id}`,
      kind: "request_notification",
      outcome: args.outcome,
      loanId: row.loanId,
      detail: args.detail ?? row.eventType,
    });
    return { status: created ? ("created" as const) : ("duplicate" as const) };
  },
});

export const recordWorkflowError = internalMutation({
  args: {
    executionId: v.string(),
    workflow: v.string(),
    node: v.optional(v.string()),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const { created } = await upsertAutomationEvent(ctx, {
      idempotencyKey: `error:${args.executionId}`,
      kind: "workflow_error",
      outcome: "failed",
      detail: `${args.workflow}${args.node ? ` › ${args.node}` : ""}: ${args.message}`,
    });
    console.error(`[n8n] workflow failed: ${args.workflow} (${args.executionId}) ${args.message}`);
    return { status: created ? ("created" as const) : ("duplicate" as const) };
  },
});

/* -------------------------------------------------------------------------- */
/* Admin: automation health                                                   */
/* -------------------------------------------------------------------------- */

export const health = query({
  args: {},
  handler: async (ctx) => {
    await requireAdminForQuery(ctx);
    const count = async (status: Doc<"outbox">["status"]) =>
      (await ctx.db.query("outbox").withIndex("by_status", (q) => q.eq("status", status)).collect())
        .length;
    const [pending, retrying, delivered, dead, skipped] = await Promise.all([
      count("pending"),
      count("retrying"),
      count("delivered"),
      count("dead"),
      count("skipped"),
    ]);
    const problems = await ctx.db
      .query("outbox")
      .withIndex("by_status", (q) => q.eq("status", "dead"))
      .order("desc")
      .take(20);
    const retryingRows = await ctx.db
      .query("outbox")
      .withIndex("by_status", (q) => q.eq("status", "retrying"))
      .order("desc")
      .take(20);
    const recent = await ctx.db.query("automationEvents").order("desc").take(30);
    return {
      outbox: { pending, retrying, delivered, dead, skipped },
      failingDeliveries: [...problems, ...retryingRows].map((r) => ({
        _id: r._id,
        eventType: r.eventType,
        status: r.status,
        attempts: r.attempts,
        lastError: r.lastError ?? null,
        nextAttemptAt: r.nextAttemptAt ?? null,
      })),
      recentEvents: recent.map((e) => ({
        _id: e._id,
        kind: e.kind,
        outcome: e.outcome,
        detail: e.detail ?? null,
        deliveries: e.deliveries,
        occurredAt: e.occurredAt,
      })),
    };
  },
});

/**
 * Admin chart: automation outcomes per UTC day for the last `days` days
 * (oldest first, zero-filled). Scans by creation time and buckets by
 * `occurredAt`, which moves forward when a failed write-back later succeeds.
 */
export const dailyStats = query({
  args: {},
  handler: async (ctx) => {
    await requireAdminForQuery(ctx);
    const DAYS = 7;
    const today = todayUtc();
    const days = Array.from({ length: DAYS }, (_, i) => addDays(today, i - (DAYS - 1)));
    const since = Date.parse(`${days[0]}T00:00:00Z`) - 86_400_000;
    const rows = await ctx.db
      .query("automationEvents")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", since))
      .take(5000);
    const buckets = new Map(days.map((d) => [d, { date: d, sent: 0, failed: 0 }]));
    for (const row of rows) {
      const bucket = buckets.get(todayUtc(row.occurredAt));
      if (bucket) bucket[row.outcome] += 1;
    }
    return [...buckets.values()];
  },
});

/** Admin: re-queue a dead-lettered delivery after fixing the root cause. */
export const retryDead = mutation({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const admin = await requireAdmin(ctx);
    const row = await ctx.db.get(outboxId);
    if (!row || row.status !== "dead") return;
    await audit(ctx, {
      actorId: admin._id,
      action: "outbox.retry",
      targetTable: "outbox",
      targetId: outboxId,
    });
    await ctx.db.patch(outboxId, { status: "pending", attempts: 0, nextAttemptAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.automation.deliver, { outboxId });
  },
});

