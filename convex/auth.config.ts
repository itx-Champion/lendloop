import type { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

/**
 * Convex validates Clerk-issued JWTs (RS256, verified against Clerk's JWKS).
 * `CLERK_JWT_ISSUER_DOMAIN` is the Clerk Frontend API URL and is set as a
 * Convex environment variable, never committed.
 */
export default {
  providers: [
    {
      domain: env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
