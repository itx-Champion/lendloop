import { ConvexError } from "convex/values";

export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "CONFLICT";

/**
 * Typed application error. `ConvexError` data is delivered to the client, so
 * messages here must be safe to show to end users (no internals, no PII of
 * other users).
 */
export function appError(code: AppErrorCode, message: string): ConvexError<{
  code: AppErrorCode;
  message: string;
}> {
  return new ConvexError({ code, message });
}
