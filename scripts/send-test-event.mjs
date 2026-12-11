#!/usr/bin/env node
/**
 * Sends a signed, Convex-shaped loan event to the n8n webhook. Use it to test
 * the n8n side locally without exposing n8n to the internet.
 *
 *   CONVEX_TO_N8N_SECRET=... node scripts/send-test-event.mjs [webhookUrl] [--bad-signature]
 */
import { createHmac } from "node:crypto";

const url = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:5678/webhook/lendloop-loan-events";
const secret = process.env.CONVEX_TO_N8N_SECRET;
if (!secret) {
  console.error("Set CONVEX_TO_N8N_SECRET");
  process.exit(1);
}
const eventId = process.env.EVENT_ID ?? "test-event";
const body = JSON.stringify({
  id: eventId,
  type: "loan.requested",
  occurredAt: new Date().toISOString(),
  attempt: 1,
  recipient: { firstName: "Maya", email: "maya@example.com", role: "lender" },
  loan: { id: "test-loan", status: "requested", startDate: "2026-12-12", endDate: "2026-12-14", toolName: "Cordless drill (18V)", counterpartFirstName: "Tom" },
  link: "http://localhost:3000/app/incoming",
});
const timestamp = String(Math.floor(Date.now() / 1000));
let signature = "v1=" + createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
if (process.argv.includes("--bad-signature")) signature = signature.slice(0, -4) + "beef";

const res = await fetch(url, {
  method: "POST",
  headers: { "content-type": "application/json", "x-lendloop-timestamp": timestamp, "x-lendloop-signature": signature },
  body,
});
console.log(res.status, await res.text());
