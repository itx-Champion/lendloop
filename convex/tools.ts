import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import {
  getViewer,
  publicName,
  requireAdminForQuery,
  requireViewer,
  requireViewerForQuery,
} from "./lib/auth";
import { availabilityOf } from "./lib/availability";
import { todayUtc } from "./lib/dates";
import { LIMITS, toolCategory, toolCondition } from "./lib/domain";
import { appError } from "./lib/errors";
import { enqueueLoanEvent } from "./lib/outbox";

/**
 * Public landing page feed. Deliberately returns ONLY name + category: no ids,
 * owners, conditions or descriptions leave the server for anonymous visitors.
 */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .order("desc")
      .take(48);
    return tools.map((t) => ({ name: t.name, category: t.category }));
  },
});

/** Signed-in catalogue with availability, filterable by category. */
export const browse = query({
  args: { category: v.optional(toolCategory) },
  handler: async (ctx, { category }) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return [];
    const tools = category
      ? await ctx.db
          .query("tools")
          .withIndex("by_status_category", (q) =>
            q.eq("status", "active").eq("category", category),
          )
          .order("desc")
          .take(200)
      : await ctx.db
          .query("tools")
          .withIndex("by_status", (q) => q.eq("status", "active"))
          .order("desc")
          .take(200);

    return await Promise.all(tools.map((tool) => toolCard(ctx, tool, viewer._id)));
  },
});

/** Shared shape for catalogue cards and the detail page (first names only). */
async function toolCard(ctx: QueryCtx, tool: Doc<"tools">, viewerId: Id<"users">) {
  const [owner, myOpenRequest, availability] = await Promise.all([
    ctx.db.get(tool.ownerId),
    ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "requested"))
      .filter((q) => q.eq(q.field("borrowerId"), viewerId))
      .first(),
    availabilityOf(ctx, tool._id),
  ]);
  return {
    _id: tool._id,
    name: tool.name,
    category: tool.category,
    condition: tool.condition,
    description: tool.description,
    listedAt: tool._creationTime,
    isMine: tool.ownerId === viewerId,
    owner: {
      firstName: owner ? publicName(owner) : "Neighbor",
      trustedLender: owner?.trustedLender ?? false,
    },
    availability,
    hasOpenRequest: myOpenRequest !== null,
  };
}

/**
 * Tool detail page. Any signed-in user sees the listing and its booked dates;
 * only the owner also gets the loan history (borrower first names only).
 */
export const get = query({
  // A plain string so a malformed id in the URL yields "not found", not an error.
  args: { toolId: v.string() },
  handler: async (ctx, args) => {
    const viewer = await getViewer(ctx);
    const toolId = ctx.db.normalizeId("tools", args.toolId);
    if (!viewer || !toolId) return null;
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.status !== "active") return null;
    const card = await toolCard(ctx, tool, viewer._id);
    if (tool.ownerId !== viewer._id) return { ...card, history: null };

    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId))
      .order("desc")
      .take(25);
    const history = await Promise.all(
      loans.map(async (loan) => {
        const borrower = await ctx.db.get(loan.borrowerId);
        return {
          _id: loan._id,
          status: loan.status,
          startDate: loan.startDate,
          endDate: loan.endDate,
          borrowerFirstName: borrower ? publicName(borrower) : "Unknown",
          createdAt: loan._creationTime,
        };
      }),
    );
    history.sort((a, b) => b.createdAt - a.createdAt);
    return { ...card, history };
  },
});

const STATS_CAP = 1000;

/**
 * Aggregate counters for the landing page. Counts only, never rows, so nothing
 * identifying leaves the server. Each scan is bounded; the UI renders `n+`
 * when a cap is hit.
 */
export const publicStats = query({
  args: {},
  handler: async (ctx) => {
    const [tools, returned, users] = await Promise.all([
      ctx.db.query("tools").withIndex("by_status", (q) => q.eq("status", "active")).take(STATS_CAP),
      ctx.db.query("loans").withIndex("by_status_end", (q) => q.eq("status", "returned")).take(STATS_CAP),
      ctx.db.query("users").take(STATS_CAP),
    ]);
    return {
      tools: tools.length,
      categories: new Set(tools.map((t) => t.category)).size,
      loansCompleted: returned.length,
      trustedLenders: users.filter((u) => u.trustedLender).length,
      cap: STATS_CAP,
    };
  },
});

export const myListings = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return [];
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner_status", (q) =>
        q.eq("ownerId", viewer._id).eq("status", "active"),
      )
      .order("desc")
      .collect();
    return await Promise.all(
      tools.map(async (tool) => {
        const pending = await ctx.db
          .query("loans")
          .withIndex("by_tool_status", (q) =>
            q.eq("toolId", tool._id).eq("status", "requested"),
          )
          .collect();
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          updatedAt: tool.updatedAt,
          pendingRequests: pending.length,
          availability: await availabilityOf(ctx, tool._id),
        };
      }),
    );
  },
});

/** Single listing for the edit form; owners only. */
export const getOwn = query({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const viewer = await requireViewerForQuery(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.status !== "active" || tool.ownerId !== viewer._id) {
      return null;
    }
    return {
      _id: tool._id,
      name: tool.name,
      category: tool.category,
      condition: tool.condition,
      description: tool.description,
    };
  },
});

const listingFields = {
  name: v.string(),
  category: toolCategory,
  condition: toolCondition,
  description: v.string(),
};

function cleanListing(input: { name: string; description: string }) {
  const name = input.name.trim().replace(/\s+/g, " ");
  const description = input.description.trim();
  if (name.length < LIMITS.toolName.min || name.length > LIMITS.toolName.max) {
    throw appError(
      "INVALID_INPUT",
      `Name must be ${LIMITS.toolName.min}–${LIMITS.toolName.max} characters.`,
    );
  }
  if (description.length > LIMITS.description.max) {
    throw appError(
      "INVALID_INPUT",
      `Description must be at most ${LIMITS.description.max} characters.`,
    );
  }
  return { name, description };
}

export const create = mutation({
  args: listingFields,
  handler: async (ctx, args) => {
    const viewer = await requireViewer(ctx);
    const { name, description } = cleanListing(args);
    return await ctx.db.insert("tools", {
      ownerId: viewer._id,
      name,
      description,
      category: args.category,
      condition: args.condition,
      status: "active",
      updatedAt: Date.now(),
    });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...listingFields },
  handler: async (ctx, { toolId, ...args }) => {
    const viewer = await requireViewer(ctx);
    const tool = await loadActiveTool(ctx, toolId);
    // Ownership, not role: admins moderate (remove) but do not edit others' listings.
    if (tool.ownerId !== viewer._id) {
      throw appError("FORBIDDEN", "You can only edit your own listings.");
    }
    const { name, description } = cleanListing(args);
    await ctx.db.patch(toolId, {
      name,
      description,
      category: args.category,
      condition: args.condition,
      updatedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Owners delete their own listings; admins can remove any listing.
 * Removal is a soft delete. Open requests are declined and future bookings
 * cancelled (borrowers are notified). A loan already in progress stays open
 * so it can still be marked returned.
 */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const viewer = await requireViewer(ctx);
    const tool = await loadActiveTool(ctx, toolId);
    const isOwner = tool.ownerId === viewer._id;
    if (!isOwner && viewer.role !== "admin") {
      throw appError("FORBIDDEN", "You can only delete your own listings.");
    }

    const now = Date.now();
    const today = todayUtc(now);
    await ctx.db.patch(toolId, {
      status: "removed",
      removedBy: viewer._id,
      removedAt: now,
      updatedAt: now,
    });

    const open = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId))
      .filter((q) =>
        q.or(
          q.eq(q.field("status"), "requested"),
          q.eq(q.field("status"), "approved"),
        ),
      )
      .collect();
    for (const loan of open) {
      if (loan.status === "requested") {
        await ctx.db.patch(loan._id, { status: "declined", decidedAt: now, updatedAt: now });
        await enqueueLoanEvent(ctx, {
          eventType: "loan.declined",
          loanId: loan._id,
          recipientId: loan.borrowerId,
        });
      } else if (loan.startDate > today) {
        await ctx.db.patch(loan._id, { status: "cancelled", updatedAt: now });
        await enqueueLoanEvent(ctx, {
          eventType: "loan.cancelled",
          loanId: loan._id,
          recipientId: loan.borrowerId,
        });
      }
    }

    if (!isOwner) {
      await audit(ctx, {
        actorId: viewer._id,
        action: "tool.removed_by_admin",
        targetTable: "tools",
        targetId: toolId,
        detail: tool.name,
      });
    }
    return null;
  },
});

/** Admin moderation view: every active listing with its owner. */
export const adminList = query({
  args: {},
  handler: async (ctx) => {
    await requireAdminForQuery(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .order("desc")
      .take(500);
    return await Promise.all(
      tools.map(async (t) => {
        const owner = await ctx.db.get(t.ownerId);
        return {
          _id: t._id,
          name: t.name,
          category: t.category,
          ownerName: owner?.name ?? "Unknown",
          ownerTrusted: owner?.trustedLender ?? false,
          createdAt: t._creationTime,
        };
      }),
    );
  },
});

async function loadActiveTool(ctx: MutationCtx, toolId: Doc<"tools">["_id"]) {
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.status !== "active") {
    throw appError("NOT_FOUND", "That listing no longer exists.");
  }
  return tool;
}
