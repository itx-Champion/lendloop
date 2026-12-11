import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import {
  displayNameFrom,
  getViewer,
  requireAdmin,
  requireAdminForQuery,
  requireViewer,
} from "./lib/auth";
import { role } from "./lib/domain";
import { appError } from "./lib/errors";

/** Called by the client after sign-in to create/refresh the profile row. */
export const syncProfile = mutation({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireViewer(ctx);
    const identity = (await ctx.auth.getUserIdentity())!;
    const name = displayNameFrom(identity);
    const email = identity.email?.toLowerCase();
    if (viewer.name !== name || viewer.email !== email) {
      await ctx.db.patch(viewer._id, { name, email });
    }
    return null;
  },
});

/** The signed-in user's own profile (role drives which UI is shown). */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return null;
    return {
      _id: viewer._id,
      name: viewer.name,
      role: viewer.role,
      trustedLender: viewer.trustedLender,
    };
  },
});

/** Admin: lenders and their stats, for the Trusted Lender toggle. */
export const adminList = query({
  args: {},
  handler: async (ctx) => {
    await requireAdminForQuery(ctx);
    const users = await ctx.db.query("users").order("desc").take(200);
    return await Promise.all(
      users.map(async (u) => {
        const listings = await ctx.db
          .query("tools")
          .withIndex("by_owner_status", (q) =>
            q.eq("ownerId", u._id).eq("status", "active"),
          )
          .collect();
        const lent = await ctx.db
          .query("loans")
          .withIndex("by_owner", (q) => q.eq("ownerId", u._id))
          .collect();
        return {
          _id: u._id,
          name: u.name,
          email: u.email ?? null,
          role: u.role,
          trustedLender: u.trustedLender,
          activeListings: listings.length,
          completedLoans: lent.filter((l) => l.status === "returned").length,
        };
      }),
    );
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    const admin = await requireAdmin(ctx);
    const user = await ctx.db.get(userId);
    if (!user) throw appError("NOT_FOUND", "User not found.");
    if (user.trustedLender === trusted) return null;
    await ctx.db.patch(userId, { trustedLender: trusted });
    await audit(ctx, {
      actorId: admin._id,
      action: trusted ? "user.trusted_lender.granted" : "user.trusted_lender.revoked",
      targetTable: "users",
      targetId: userId,
    });
    return null;
  },
});

/**
 * Role changes are deliberately NOT exposed to clients. Run from the CLI:
 *   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
 */
export const setRole = internalMutation({
  args: { email: v.string(), role },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email.trim().toLowerCase()))
      .first();
    if (!user) {
      throw new Error(
        `No user with email ${args.email}. Sign in to the app once first.`,
      );
    }
    await ctx.db.patch(user._id, { role: args.role });
    return { userId: user._id, role: args.role };
  },
});
