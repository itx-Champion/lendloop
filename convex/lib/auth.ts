import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { appError } from "./errors";

/**
 * Authorization helpers. Every public Convex function starts with one of these,
 * so access rules live on the server and the UI only mirrors them.
 *
 * Roles are stored in Convex (not in client-editable Clerk metadata) and can
 * only be changed by an internal function run from the Convex CLI/dashboard.
 */

export type Viewer = Doc<"users">;

/** Signed-in viewer for read paths, or `null` (anonymous / not yet synced). */
export async function getViewer(ctx: QueryCtx): Promise<Viewer | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) =>
      q.eq("tokenIdentifier", identity.tokenIdentifier),
    )
    .unique();
}

export async function requireViewerForQuery(ctx: QueryCtx): Promise<Viewer> {
  const viewer = await getViewer(ctx);
  if (!viewer) throw appError("UNAUTHENTICATED", "Please sign in first.");
  return viewer;
}

/**
 * Signed-in viewer for write paths. Provisions the user row on first use so a
 * race between sign-in and the first action can never lock a user out.
 */
export async function requireViewer(ctx: MutationCtx): Promise<Viewer> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw appError("UNAUTHENTICATED", "Please sign in first.");

  const existing = await ctx.db
    .query("users")
    .withIndex("by_token", (q) =>
      q.eq("tokenIdentifier", identity.tokenIdentifier),
    )
    .unique();
  if (existing) return existing;

  const id = await ctx.db.insert("users", {
    tokenIdentifier: identity.tokenIdentifier,
    name: displayNameFrom(identity),
    email: identity.email?.toLowerCase(),
    role: "user",
    trustedLender: false,
  });
  return (await ctx.db.get(id))!;
}

export async function requireAdmin(ctx: MutationCtx): Promise<Viewer> {
  const viewer = await requireViewer(ctx);
  assertAdmin(viewer);
  return viewer;
}

export async function requireAdminForQuery(ctx: QueryCtx): Promise<Viewer> {
  const viewer = await requireViewerForQuery(ctx);
  assertAdmin(viewer);
  return viewer;
}

function assertAdmin(viewer: Viewer): void {
  if (viewer.role !== "admin") {
    throw appError("FORBIDDEN", "Only admins can do that.");
  }
}

export function displayNameFrom(identity: {
  name?: string;
  givenName?: string;
  nickname?: string;
}): string {
  const raw = identity.name ?? identity.givenName ?? identity.nickname ?? "";
  const trimmed = raw.trim().slice(0, 60);
  return trimmed.length > 0 ? trimmed : "Neighbor";
}

/** First name only: what other neighbours get to see about a user. */
export function publicName(user: Pick<Viewer, "name">): string {
  return user.name.split(/\s+/)[0] ?? "Neighbor";
}
