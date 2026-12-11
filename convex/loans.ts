import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getViewer, publicName, requireAdminForQuery, requireViewer } from "./lib/auth";
import { openApprovedLoans } from "./lib/availability";
import { addDays, daysBetween, isIsoDate, rangesOverlap, todayUtc } from "./lib/dates";
import { LIMITS, type LoanEventType, type LoanStatus } from "./lib/domain";
import { appError } from "./lib/errors";
import { enqueueLoanEvent } from "./lib/outbox";

/* -------------------------------------------------------------------------- */
/* State machine                                                              */
/* -------------------------------------------------------------------------- */

const TRANSITIONS: Record<LoanStatus, readonly LoanStatus[]> = {
  requested: ["approved", "declined", "cancelled"],
  approved: ["returned", "cancelled"],
  declined: [],
  cancelled: [],
  returned: [],
};

export function canTransition(from: LoanStatus, to: LoanStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/**
 * Apply a status change and enqueue the matching notification in the same
 * transaction. All status writes go through here.
 */
async function transition(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  to: Exclude<LoanStatus, "requested">,
): Promise<void> {
  if (!canTransition(loan.status, to)) {
    throw appError("CONFLICT", `This request is already ${loan.status}.`);
  }
  const now = Date.now();
  await ctx.db.patch(loan._id, {
    status: to,
    updatedAt: now,
    ...(to === "approved" || to === "declined" ? { decidedAt: now } : {}),
    ...(to === "returned" ? { returnedAt: now } : {}),
  });

  // Notify the other party: lender actions → borrower; borrower actions → lender.
  const recipientId: Id<"users"> = to === "cancelled" ? loan.ownerId : loan.borrowerId;
  await enqueueLoanEvent(ctx, {
    eventType: `loan.${to}` as LoanEventType,
    loanId: loan._id,
    recipientId,
  });
}

async function loadLoan(ctx: MutationCtx, loanId: Id<"loans">) {
  const loan = await ctx.db.get(loanId);
  if (!loan) throw appError("NOT_FOUND", "That request no longer exists.");
  return loan;
}

/* -------------------------------------------------------------------------- */
/* Mutations                                                                  */
/* -------------------------------------------------------------------------- */

export const request = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const viewer = await requireViewer(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.status !== "active") {
      throw appError("NOT_FOUND", "That listing no longer exists.");
    }
    if (tool.ownerId === viewer._id) {
      throw appError("INVALID_INPUT", "You can't borrow your own tool.");
    }

    const today = todayUtc();
    const { startDate, endDate } = args;
    if (!isIsoDate(startDate) || !isIsoDate(endDate)) {
      throw appError("INVALID_INPUT", "Please pick valid dates.");
    }
    if (startDate < today) {
      throw appError("INVALID_INPUT", "The start date can't be in the past.");
    }
    if (endDate < startDate) {
      throw appError("INVALID_INPUT", "The return date must be after the start date.");
    }
    if (daysBetween(startDate, endDate) + 1 > LIMITS.maxLoanDays) {
      throw appError("INVALID_INPUT", `Loans can be at most ${LIMITS.maxLoanDays} days.`);
    }
    if (startDate > addDays(today, LIMITS.maxAdvanceDays)) {
      throw appError(
        "INVALID_INPUT",
        `You can book up to ${LIMITS.maxAdvanceDays} days ahead.`,
      );
    }
    const message = args.message?.trim() || undefined;
    if (message && message.length > LIMITS.message.max) {
      throw appError("INVALID_INPUT", `Message must be at most ${LIMITS.message.max} characters.`);
    }

    const mine = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", viewer._id))
      .filter((q) => q.eq(q.field("status"), "requested"))
      .collect();
    if (mine.some((l) => l.toolId === tool._id)) {
      throw appError("CONFLICT", "You already have an open request for this tool.");
    }
    if (mine.length >= LIMITS.maxOpenRequestsPerUser) {
      throw appError("CONFLICT", "You have too many open requests. Cancel some first.");
    }

    const booked = await openApprovedLoans(ctx, tool._id);
    if (booked.some((l) => rangesOverlap(startDate, endDate, l.startDate, l.endDate))) {
      throw appError("CONFLICT", "The tool is already booked for some of those dates.");
    }

    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      ownerId: tool.ownerId,
      borrowerId: viewer._id,
      startDate,
      endDate,
      message,
      status: "requested",
      updatedAt: now,
    });
    await enqueueLoanEvent(ctx, {
      eventType: "loan.requested",
      loanId,
      recipientId: tool.ownerId,
    });
    return loanId;
  },
});

/** Lender approves. Overlapping pending requests are declined automatically. */
export const approve = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const viewer = await requireViewer(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (loan.ownerId !== viewer._id) {
      throw appError("FORBIDDEN", "Only the lender can approve this request.");
    }
    const tool = await ctx.db.get(loan.toolId);
    if (!tool || tool.status !== "active") {
      throw appError("CONFLICT", "This listing has been removed.");
    }
    if (loan.endDate < todayUtc()) {
      throw appError("CONFLICT", "The requested dates have already passed.");
    }
    const booked = await openApprovedLoans(ctx, loan.toolId);
    if (booked.some((l) => rangesOverlap(loan.startDate, loan.endDate, l.startDate, l.endDate))) {
      throw appError("CONFLICT", "You already approved another loan for those dates.");
    }

    await transition(ctx, loan, "approved");

    const competing = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", loan.toolId).eq("status", "requested"),
      )
      .collect();
    for (const other of competing) {
      if (rangesOverlap(loan.startDate, loan.endDate, other.startDate, other.endDate)) {
        await transition(ctx, other, "declined");
      }
    }
    return null;
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const viewer = await requireViewer(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (loan.ownerId !== viewer._id) {
      throw appError("FORBIDDEN", "Only the lender can decline this request.");
    }
    await transition(ctx, loan, "declined");
    return null;
  },
});

/** Borrower withdraws a request, or cancels an approved loan before it starts. */
export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const viewer = await requireViewer(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (loan.borrowerId !== viewer._id) {
      throw appError("FORBIDDEN", "Only the borrower can cancel this request.");
    }
    if (loan.status === "approved" && loan.startDate <= todayUtc()) {
      throw appError("CONFLICT", "This loan has started. Return the tool to the lender instead.");
    }
    await transition(ctx, loan, "cancelled");
    return null;
  },
});

/** The lender confirms the tool is back. */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const viewer = await requireViewer(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (loan.ownerId !== viewer._id) {
      throw appError("FORBIDDEN", "Only the lender can mark this loan as returned.");
    }
    if (loan.status === "approved" && loan.startDate > todayUtc()) {
      throw appError("CONFLICT", "This loan hasn't started yet. Cancel it instead.");
    }
    await transition(ctx, loan, "returned");
    return null;
  },
});

/* -------------------------------------------------------------------------- */
/* Queries                                                                    */
/* -------------------------------------------------------------------------- */

type Perspective = "borrower" | "lender" | "admin";

async function toLoanView(ctx: QueryCtx, loan: Doc<"loans">, perspective: Perspective) {
  const today = todayUtc();
  const [tool, owner, borrower, events] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(loan.ownerId),
    ctx.db.get(loan.borrowerId),
    ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .order("desc")
      .take(5),
  ]);
  const overdueDays =
    loan.status === "approved" && loan.endDate < today ? daysBetween(loan.endDate, today) : 0;

  return {
    _id: loan._id,
    status: loan.status,
    startDate: loan.startDate,
    endDate: loan.endDate,
    message: loan.message ?? null,
    createdAt: loan._creationTime,
    updatedAt: loan.updatedAt,
    overdueDays,
    tool: {
      name: tool?.name ?? "Removed tool",
      category: tool?.category ?? "other",
      removed: tool?.status !== "active",
    },
    // Counterparts see first names only; admins see full names.
    lender: {
      name: owner ? (perspective === "admin" ? owner.name : publicName(owner)) : "Unknown",
      trustedLender: owner?.trustedLender ?? false,
    },
    borrower: {
      name: borrower ? (perspective === "admin" ? borrower.name : publicName(borrower)) : "Unknown",
    },
    activity: events.map((e) => ({
      kind: e.kind,
      outcome: e.outcome,
      occurredAt: e.occurredAt,
    })),
  };
}

export type LoanView = Awaited<ReturnType<typeof toLoanView>>;

const STATUS_ORDER: Record<LoanStatus, number> = {
  requested: 0,
  approved: 1,
  returned: 2,
  declined: 3,
  cancelled: 4,
};

function sortLoans<T extends { status: LoanStatus; updatedAt: number }>(rows: T[]): T[] {
  return rows.sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.updatedAt - a.updatedAt,
  );
}

/** "My requests": loans where I am the borrower. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return [];
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", viewer._id))
      .order("desc")
      .take(100);
    return sortLoans(await Promise.all(loans.map((l) => toLoanView(ctx, l, "borrower"))));
  },
});

/** "Incoming requests": loans on tools I own. */
export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return [];
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", viewer._id))
      .order("desc")
      .take(100);
    return sortLoans(await Promise.all(loans.map((l) => toLoanView(ctx, l, "lender"))));
  },
});

/** Admin: every loan in the system. */
export const adminAll = query({
  args: {},
  handler: async (ctx) => {
    await requireAdminForQuery(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(300);
    return await Promise.all(loans.map((l) => toLoanView(ctx, l, "admin")));
  },
});

export type TimelineEntry = {
  at: number;
  kind: "lifecycle" | "webhook" | "automation";
  title: string;
  tone: "neutral" | "good" | "warning" | "critical";
  detail: string | null;
};

const EVENT_TITLE: Record<LoanEventType, string> = {
  "loan.requested": "Request notification",
  "loan.approved": "Approval notification",
  "loan.declined": "Decline notification",
  "loan.cancelled": "Cancellation notification",
  "loan.returned": "Return confirmation",
};

/**
 * Per-loan activity: lifecycle changes, the Convex → n8n webhook deliveries
 * (outbox) and the n8n → Convex write-backs (automationEvents), merged in
 * time order. Visible to the borrower, the lender and admins only; anyone
 * else gets `null` so the loan's existence is not revealed. Error details are
 * admin-only.
 */
export const timeline = query({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return null;
    const loan = await ctx.db.get(loanId);
    if (!loan) return null;
    const isAdmin = viewer.role === "admin";
    const isParty = loan.borrowerId === viewer._id || loan.ownerId === viewer._id;
    if (!isParty && !isAdmin) return null;

    const [deliveries, automation] = await Promise.all([
      ctx.db.query("outbox").withIndex("by_loan", (q) => q.eq("loanId", loanId)).take(50),
      ctx.db.query("automationEvents").withIndex("by_loan", (q) => q.eq("loanId", loanId)).take(50),
    ]);

    const entries: TimelineEntry[] = [
      { at: loan._creationTime, kind: "lifecycle", title: "Request sent", tone: "neutral", detail: `${loan.startDate} → ${loan.endDate}` },
    ];
    // decidedAt is set by approve and decline only. A cancelled loan with a
    // decision was approved first (requested → cancelled sets no decidedAt).
    if (loan.decidedAt !== undefined) {
      const declined = loan.status === "declined";
      entries.push({ at: loan.decidedAt, kind: "lifecycle", title: declined ? "Declined by lender" : "Approved by lender", tone: declined ? "neutral" : "good", detail: null });
    }
    if (loan.status === "cancelled") {
      entries.push({ at: loan.updatedAt, kind: "lifecycle", title: "Cancelled", tone: "neutral", detail: null });
    }
    if (loan.returnedAt !== undefined) {
      entries.push({ at: loan.returnedAt, kind: "lifecycle", title: "Marked returned", tone: "good", detail: null });
    }

    for (const row of deliveries) {
      const ok = row.status === "delivered";
      const failed = row.status === "dead";
      entries.push({
        at: row.deliveredAt ?? row._creationTime,
        kind: "webhook",
        title: `${EVENT_TITLE[row.eventType]} → n8n`,
        tone: ok ? "good" : failed ? "critical" : row.status === "skipped" ? "neutral" : "warning",
        detail:
          `${row.status}${row.attempts > 1 ? ` after ${row.attempts} attempts` : ""}` +
          (isAdmin && row.lastError ? ` · ${row.lastError}` : ""),
      });
    }
    for (const e of automation) {
      const label =
        e.kind === "overdue_reminder" ? "Overdue reminder" : e.kind === "request_notification" ? "Notification" : "Workflow error";
      entries.push({
        at: e.occurredAt,
        kind: "automation",
        title: `${label} ${e.outcome === "sent" ? "sent by n8n" : "failed in n8n"}`,
        tone: e.outcome === "sent" ? "good" : "critical",
        detail:
          (e.deliveries > 1 ? `write-back received ${e.deliveries}× (deduplicated)` : null) ??
          (isAdmin ? (e.detail ?? null) : null),
      });
    }

    entries.sort((a, b) => a.at - b.at);
    const today = todayUtc();
    return {
      loanId,
      toolName: (await ctx.db.get(loan.toolId))?.name ?? "Removed tool",
      status: loan.status,
      overdueDays: loan.status === "approved" && loan.endDate < today ? daysBetween(loan.endDate, today) : 0,
      entries,
    };
  },
});

/** Badge counts for the navigation. */
export const counts = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return { incomingPending: 0, overdueToReturn: 0 };
    const today = todayUtc();
    const incomingPending = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", viewer._id))
      .filter((q) => q.eq(q.field("status"), "requested"))
      .collect();
    const myOverdue = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", viewer._id))
      .filter((q) =>
        q.and(q.eq(q.field("status"), "approved"), q.lt(q.field("endDate"), today)),
      )
      .collect();
    return { incomingPending: incomingPending.length, overdueToReturn: myOverdue.length };
  },
});
