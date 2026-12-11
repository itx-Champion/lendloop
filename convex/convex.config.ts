import { defineApp } from "convex/server";
import { v } from "convex/values";

/**
 * Typed, validated deployment configuration. Deploys fail early if a required
 * variable is missing. Secrets live only in the Convex deployment settings.
 */
const app = defineApp({
  env: {
    /** Clerk Frontend API URL, e.g. https://verb-noun-00.clerk.accounts.dev */
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    /** Public base URL of the web app, used for links in notifications. */
    APP_URL: v.optional(v.string()),
    /** n8n "loan events" webhook. Unset = notifications are recorded as skipped. */
    N8N_LOAN_EVENTS_WEBHOOK_URL: v.optional(v.string()),
    /** HMAC secret for Convex → n8n webhook signatures. */
    CONVEX_TO_N8N_SECRET: v.optional(v.string()),
    /** HMAC secret for n8n → Convex HTTP endpoint signatures. */
    N8N_TO_CONVEX_SECRET: v.optional(v.string()),
  },
});

export default app;
