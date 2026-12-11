import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { LoanEventType } from "./domain";

/**
 * Transactional outbox. Called inside the same mutation that changes the loan,
 * so the state change and the intent to notify commit (or roll back)
 * together. Delivery runs after commit via the scheduler, with retries.
 */
export async function enqueueLoanEvent(
  ctx: MutationCtx,
  event: {
    eventType: LoanEventType;
    loanId: Id<"loans">;
    recipientId: Id<"users">;
  },
): Promise<Id<"outbox">> {
  const outboxId = await ctx.db.insert("outbox", {
    ...event,
    status: "pending",
    attempts: 0,
    nextAttemptAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.automation.deliver, { outboxId });
  return outboxId;
}

/** Retry schedule for webhook delivery: 10s, 30s, 2m, 10m, 30m (+ jitter). */
export const RETRY_DELAYS_MS = [10_000, 30_000, 120_000, 600_000, 1_800_000];
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
  const base = RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)];
  return Math.round(base * (0.8 + random() * 0.4));
}
