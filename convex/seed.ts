import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { addDays, todayUtc } from "./lib/dates";
import type { ToolCategory, ToolCondition } from "./lib/domain";

/**
 * Demo data for local development and reviewers:
 *   npx convex run seed:demo
 *
 * Creates three fictional neighbours (example.com addresses), a dozen tools and
 * a few loans, including one overdue loan so the reminder workflow has work to
 * do. Safe to run twice: it does nothing if the demo users already exist.
 */
const NEIGHBOURS = [
  { key: "maya", name: "Maya Patel", trusted: true },
  { key: "tom", name: "Tom Becker", trusted: false },
  { key: "lina", name: "Lina Okafor", trusted: false },
] as const;

const TOOLS: Array<{
  owner: (typeof NEIGHBOURS)[number]["key"];
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
}> = [
  { owner: "maya", name: "Cordless drill (18V)", category: "power_tools", condition: "good", description: "Two batteries and a basic bit set. Please charge before returning." },
  { owner: "maya", name: "Circular saw", category: "power_tools", condition: "like_new", description: "7¼\" blade. Safety glasses included." },
  { owner: "maya", name: "4-person tent", category: "camping", condition: "good", description: "Easy pop-up frame, footprint included." },
  { owner: "tom", name: "Lawn mower (electric)", category: "garden", condition: "fair", description: "Works great on small lawns. Extension cable not included." },
  { owner: "tom", name: "Hedge trimmer", category: "garden", condition: "good", description: "Cordless, 50cm blade." },
  { owner: "tom", name: "Extension ladder 6m", category: "ladders", condition: "worn", description: "Sturdy but heavy: you'll need a car with roof bars." },
  { owner: "tom", name: "Socket wrench set", category: "hand_tools", condition: "good", description: "Metric and imperial, 40 pieces." },
  { owner: "lina", name: "Stand mixer", category: "kitchen", condition: "like_new", description: "With dough hook and whisk." },
  { owner: "lina", name: "Pressure washer", category: "cleaning", condition: "good", description: "Great for patios and bikes." },
  { owner: "lina", name: "Camping stove", category: "camping", condition: "fair", description: "Two burners. Gas canister not included." },
  { owner: "lina", name: "Pasta machine", category: "kitchen", condition: "good", description: "Manual crank, 3 cutters." },
  { owner: "maya", name: "Wheelbarrow", category: "garden", condition: "worn", description: "Bit rusty, tyre recently replaced." },
];

export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", "seed|maya"))
      .unique();
    if (existing) return { skipped: true };

    const ids = {} as Record<(typeof NEIGHBOURS)[number]["key"], Id<"users">>;
    for (const n of NEIGHBOURS) {
      ids[n.key] = await ctx.db.insert("users", {
        tokenIdentifier: `seed|${n.key}`,
        name: n.name,
        email: `${n.key}@example.com`,
        role: "user",
        trustedLender: n.trusted,
      });
    }

    const now = Date.now();
    const toolIds = [];
    for (const t of TOOLS) {
      toolIds.push(
        await ctx.db.insert("tools", {
          ownerId: ids[t.owner],
          name: t.name,
          category: t.category,
          condition: t.condition,
          description: t.description,
          status: "active",
          updatedAt: now,
        }),
      );
    }

    const today = todayUtc(now);
    // Overdue: Tom borrowed Maya's drill and is 3 days late.
    await ctx.db.insert("loans", {
      toolId: toolIds[0],
      ownerId: ids.maya,
      borrowerId: ids.tom,
      startDate: addDays(today, -8),
      endDate: addDays(today, -3),
      status: "approved",
      decidedAt: now,
      updatedAt: now,
    });
    // Current: Lina has Tom's hedge trimmer until next week.
    await ctx.db.insert("loans", {
      toolId: toolIds[4],
      ownerId: ids.tom,
      borrowerId: ids.lina,
      startDate: addDays(today, -1),
      endDate: addDays(today, 6),
      status: "approved",
      decidedAt: now,
      updatedAt: now,
    });
    // Completed loan for history.
    await ctx.db.insert("loans", {
      toolId: toolIds[7],
      ownerId: ids.lina,
      borrowerId: ids.maya,
      startDate: addDays(today, -20),
      endDate: addDays(today, -18),
      status: "returned",
      decidedAt: now,
      returnedAt: now,
      updatedAt: now,
    });
    return { skipped: false, users: NEIGHBOURS.length, tools: TOOLS.length };
  },
});

/**
 * Adds a few example listings owned by an existing user (dev/demo only):
 *   npx convex run seed:listingsFor '{"email":"you@example.com"}'
 */
export const listingsFor = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const owner = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email.trim().toLowerCase()))
      .first();
    if (!owner) throw new Error("No user with that email. Sign in once first.");
    const now = Date.now();
    const items: Array<{ name: string; category: ToolCategory; condition: ToolCondition; description: string }> = [
      { name: "Makita jigsaw", category: "power_tools", condition: "good", description: "Variable speed, 5 wood blades included. Return blades you break, no stress." },
      { name: "Step ladder (3 m)", category: "ladders", condition: "like_new", description: "Aluminium, folds flat. Fits in most hatchbacks." },
      { name: "Gas BBQ grill", category: "kitchen", condition: "good", description: "Two burners, cleaned after every use. Gas bottle not included." },
      { name: "Garden hose reel (30 m)", category: "garden", condition: "fair", description: "With spray gun. A small leak at the connector, wrap with tape." },
      { name: "Sleeping bags (x2)", category: "camping", condition: "good", description: "Rated to 5°C. Washed and packed in compression sacks." },
    ];
    for (const item of items) {
      await ctx.db.insert("tools", { ...item, ownerId: owner._id, status: "active", updatedAt: now });
    }
    return { added: items.length };
  },
});
