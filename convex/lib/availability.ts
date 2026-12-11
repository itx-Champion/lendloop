import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { todayUtc } from "./dates";

export type Availability =
  | { state: "available"; bookedRanges: Array<{ startDate: string; endDate: string }> }
  | {
      state: "on_loan";
      until: string;
      bookedRanges: Array<{ startDate: string; endDate: string }>;
    };

/** Approved loans that are current, upcoming or overdue (not yet returned). */
export async function openApprovedLoans(
  ctx: QueryCtx,
  toolId: Id<"tools">,
): Promise<Doc<"loans">[]> {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "approved"),
    )
    .collect();
}

/**
 * A tool is "on loan" while an approved loan has started and has not been
 * marked returned (this includes overdue loans). Future approved loans are
 * surfaced as booked ranges so borrowers can pick free dates.
 */
export async function availabilityOf(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  now: number = Date.now(),
): Promise<Availability> {
  const today = todayUtc(now);
  const approved = await openApprovedLoans(ctx, toolId);
  const bookedRanges = approved
    .map(({ startDate, endDate }) => ({ startDate, endDate }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const current = approved.find((l) => l.startDate <= today);
  return current
    ? { state: "on_loan", until: current.endDate, bookedRanges }
    : { state: "available", bookedRanges };
}
