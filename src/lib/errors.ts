import { ConvexError } from "convex/values";

/**
 * Server functions throw `ConvexError({ code, message })` with user-safe
 * messages. Anything else is unexpected and gets a generic message, so stack
 * traces or internals never reach the UI.
 */
export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data = error.data as { message?: unknown } | string;
    if (typeof data === "string") return data;
    if (typeof data?.message === "string") return data.message;
  }
  return "Something went wrong. Please try again.";
}
