import { httpRouter } from "convex/server";
import { z } from "zod";
import { internal } from "./_generated/api";
import { env, httpAction, type ActionCtx } from "./_generated/server";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verify } from "./lib/hmac";

/**
 * Endpoints called by n8n. Every request must carry a valid HMAC signature
 * made with `N8N_TO_CONVEX_SECRET` (see lib/hmac.ts). Bodies are validated with
 * strict schemas, and each endpoint expects a distinct `action` value so a
 * signed body cannot be replayed against a different endpoint.
 */

const MAX_BODY_BYTES = 16_384;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

function signedEndpoint<S extends z.ZodType>(
  schema: S,
  handler: (ctx: ActionCtx, body: z.infer<S>) => Promise<Response>,
) {
  return httpAction(async (ctx, request) => {
    const secret = env.N8N_TO_CONVEX_SECRET;
    if (!secret) {
      console.error("[http] N8N_TO_CONVEX_SECRET is not set");
      return json(503, { error: "integration_not_configured" });
    }

    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json(413, { error: "payload_too_large" });

    const check = await verify(
      secret,
      raw,
      request.headers.get(TIMESTAMP_HEADER),
      request.headers.get(SIGNATURE_HEADER),
    );
    if (!check.ok) {
      // Log the reason for operators; return a generic error to callers.
      console.warn(`[http] rejected ${new URL(request.url).pathname}: ${check.reason}`);
      return json(401, { error: "invalid_signature" });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return json(400, { error: "invalid_json" });
    }
    const result = schema.safeParse(parsed);
    if (!result.success) {
      return json(400, { error: "invalid_body", issues: result.error.issues.map((i) => i.path.join(".")) });
    }
    return handler(ctx, result.data);
  });
}

const outcome = z.enum(["sent", "failed"]);

const http = httpRouter();

http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => json(200, { ok: true })),
});

/** Daily reminder workflow: list overdue loans (only fields a reminder needs). */
http.route({
  path: "/n8n/overdue-loans",
  method: "POST",
  handler: signedEndpoint(
    z.object({ action: z.literal("list_overdue_loans") }).strict(),
    async (ctx) => json(200, await ctx.runQuery(internal.automation.overdueLoans, {})),
  ),
});

/** Daily reminder workflow: idempotent write-back of each reminder's outcome. */
http.route({
  path: "/n8n/reminders",
  method: "POST",
  handler: signedEndpoint(
    z
      .object({
        action: z.literal("record_reminder"),
        loanId: z.string().min(1).max(64),
        reminderKey: z.string().min(1).max(128),
        outcome,
        detail: z.string().max(500).optional(),
      })
      .strict(),
    async (ctx, { loanId, reminderKey, outcome, detail }) => {
      const res = await ctx.runMutation(internal.automation.recordReminder, {
        loanId,
        reminderKey,
        outcome,
        detail,
      });
      if (res.status === "not_found") return json(404, { error: "loan_not_found" });
      if (res.status === "invalid_key") return json(400, { error: "invalid_reminder_key" });
      return json(200, { ok: true, duplicate: res.status === "duplicate" });
    },
  ),
});

/** Notification workflow: idempotent write-back of a delivered notification. */
http.route({
  path: "/n8n/notifications",
  method: "POST",
  handler: signedEndpoint(
    z
      .object({
        action: z.literal("record_notification"),
        eventId: z.string().min(1).max(64),
        outcome,
        detail: z.string().max(500).optional(),
      })
      .strict(),
    async (ctx, { eventId, outcome, detail }) => {
      const res = await ctx.runMutation(internal.automation.recordNotification, {
        eventId,
        outcome,
        detail,
      });
      if (res.status === "not_found") return json(404, { error: "event_not_found" });
      return json(200, { ok: true, duplicate: res.status === "duplicate" });
    },
  ),
});

/** Error workflow: failed n8n executions become visible in the admin panel. */
http.route({
  path: "/n8n/workflow-errors",
  method: "POST",
  handler: signedEndpoint(
    z
      .object({
        action: z.literal("record_workflow_error"),
        executionId: z.string().min(1).max(64),
        workflow: z.string().min(1).max(120),
        node: z.string().max(120).optional(),
        message: z.string().min(1).max(500),
      })
      .strict(),
    async (ctx, body) => {
      const res = await ctx.runMutation(internal.automation.recordWorkflowError, {
        executionId: body.executionId,
        workflow: body.workflow,
        node: body.node,
        message: body.message,
      });
      return json(200, { ok: true, duplicate: res.status === "duplicate" });
    },
  ),
});

export default http;
