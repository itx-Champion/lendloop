import type { Id, TableNames } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Append-only record of privileged actions (admin moderation, role changes). */
export async function audit(
  ctx: MutationCtx,
  entry: {
    actorId: Id<"users">;
    action: string;
    targetTable: TableNames;
    targetId: string;
    detail?: string;
  },
): Promise<void> {
  await ctx.db.insert("auditLog", entry);
}
