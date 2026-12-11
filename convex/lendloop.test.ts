import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { addDays, todayUtc } from "./lib/dates";
import { sign } from "./lib/hmac";
import schema from "./schema";
import { modules } from "./test.setup";

const N8N_SECRET = "test-n8n-to-convex-secret";

function setup() {
  const t = convexTest(schema, modules);
  const as = (name: string) =>
    t.withIdentity({ subject: name, name: `${name} Tester`, email: `${name}@example.com` });
  return { t, alice: as("alice"), bob: as("bob"), carol: as("carol"), admin: as("admin") };
}

async function makeAdmin(t: ReturnType<typeof convexTest>, user: { mutation: typeof t.mutation }) {
  await user.mutation(api.users.syncProfile, {});
  await t.mutation(internal.users.setRole, { email: "admin@example.com", role: "admin" });
}

async function listTool(user: { mutation: ReturnType<typeof convexTest>["mutation"] }, name = "Cordless drill") {
  return await user.mutation(api.tools.create, {
    name,
    category: "power_tools",
    condition: "good",
    description: "Two batteries",
  });
}

const today = () => todayUtc();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("N8N_TO_CONVEX_SECRET", N8N_SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("public page", () => {
  it("exposes only name and category to anonymous visitors", async () => {
    const { t, alice } = setup();
    await listTool(alice);
    const list = await t.query(api.tools.listPublic, {});
    expect(list).toEqual([{ name: "Cordless drill", category: "power_tools" }]);
  });

  it("returns nothing from authenticated queries when signed out", async () => {
    const { t } = setup();
    expect(await t.query(api.tools.browse, {})).toEqual([]);
    await expect(t.mutation(api.tools.create, { name: "Saw", category: "other", condition: "good", description: "" }))
      .rejects.toThrow(/sign in/i);
  });
});

describe("listing RBAC (enforced in Convex)", () => {
  it("lets owners edit and delete only their own listings", async () => {
    const { alice, bob } = setup();
    const toolId = await listTool(alice);
    await expect(
      bob.mutation(api.tools.update, { toolId, name: "Mine now", category: "garden", condition: "worn", description: "" }),
    ).rejects.toThrow(/only edit your own/i);
    await expect(bob.mutation(api.tools.remove, { toolId })).rejects.toThrow(/only delete your own/i);
    await alice.mutation(api.tools.update, { toolId, name: "Drill v2", category: "power_tools", condition: "good", description: "" });
    await alice.mutation(api.tools.remove, { toolId });
    expect(await alice.query(api.tools.myListings, {})).toEqual([]);
  });

  it("lets admins remove any listing (audited) but not edit it", async () => {
    const { t, alice, admin } = setup();
    const toolId = await listTool(alice);
    await makeAdmin(t, admin);
    await expect(
      admin.mutation(api.tools.update, { toolId, name: "x".repeat(5), category: "garden", condition: "worn", description: "" }),
    ).rejects.toThrow(/only edit your own/i);
    await admin.mutation(api.tools.remove, { toolId });
    const audit = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(audit).toHaveLength(1);
    expect(audit[0].action).toBe("tool.removed_by_admin");
  });

  it("restricts admin-only functions to admins", async () => {
    const { t, alice, bob, admin } = setup();
    await alice.mutation(api.users.syncProfile, {});
    await bob.mutation(api.users.syncProfile, {});
    const aliceId = (await alice.query(api.users.me, {}))!._id;
    await expect(bob.mutation(api.users.setTrustedLender, { userId: aliceId, trusted: true })).rejects.toThrow(/admins/i);
    await expect(bob.query(api.loans.adminAll, {})).rejects.toThrow(/admins/i);
    await expect(bob.query(api.automation.health, {})).rejects.toThrow(/admins/i);

    await makeAdmin(t, admin);
    await admin.mutation(api.users.setTrustedLender, { userId: aliceId, trusted: true });
    expect((await alice.query(api.users.me, {}))!.trustedLender).toBe(true);
  });

  it("validates input on the server", async () => {
    const { alice } = setup();
    await expect(
      alice.mutation(api.tools.create, { name: " ", category: "garden", condition: "good", description: "" }),
    ).rejects.toThrow(/name must be/i);
  });
});

describe("borrowing flow", () => {
  async function requested() {
    const ctx = setup();
    const toolId = await listTool(ctx.alice);
    const loanId = await ctx.bob.mutation(api.loans.request, {
      toolId,
      startDate: today(),
      endDate: addDays(today(), 2),
    });
    return { ...ctx, toolId, loanId };
  }

  it("only the lender can approve or decline; only the borrower can cancel", async () => {
    const { alice, bob, carol, loanId } = await requested();
    await expect(bob.mutation(api.loans.approve, { loanId })).rejects.toThrow(/only the lender/i);
    await expect(carol.mutation(api.loans.decline, { loanId })).rejects.toThrow(/only the lender/i);
    await expect(alice.mutation(api.loans.cancel, { loanId })).rejects.toThrow(/only the borrower/i);
    await alice.mutation(api.loans.approve, { loanId });
    await expect(carol.mutation(api.loans.markReturned, { loanId })).rejects.toThrow(/only the lender/i);
    await alice.mutation(api.loans.markReturned, { loanId });
    const [loan] = await bob.query(api.loans.mine, {});
    expect(loan.status).toBe("returned");
  });

  it("rejects invalid transitions and own-tool borrowing", async () => {
    const { alice, toolId, loanId } = await requested();
    await alice.mutation(api.loans.decline, { loanId });
    await expect(alice.mutation(api.loans.approve, { loanId })).rejects.toThrow(/already declined/i);
    await expect(
      alice.mutation(api.loans.request, { toolId, startDate: today(), endDate: today() }),
    ).rejects.toThrow(/your own tool/i);
  });

  it("prevents double booking and auto-declines overlapping requests on approval", async () => {
    const { alice, carol, toolId, loanId } = await requested();
    const carolLoan = await carol.mutation(api.loans.request, {
      toolId,
      startDate: addDays(today(), 1),
      endDate: addDays(today(), 3),
    });
    await alice.mutation(api.loans.approve, { loanId });
    const incoming = await alice.query(api.loans.incoming, {});
    expect(incoming.find((l) => l._id === carolLoan)?.status).toBe("declined");
    await expect(
      carol.mutation(api.loans.request, { toolId, startDate: today(), endDate: today() }),
    ).rejects.toThrow(/already booked/i);
  });

  it("validates dates on the server", async () => {
    const { carol, toolId } = await requested();
    await expect(
      carol.mutation(api.loans.request, { toolId, startDate: addDays(today(), -1), endDate: today() }),
    ).rejects.toThrow(/past/i);
    await expect(
      carol.mutation(api.loans.request, { toolId, startDate: today(), endDate: addDays(today(), 40) }),
    ).rejects.toThrow(/at most/i);
    await expect(
      carol.mutation(api.loans.request, { toolId, startDate: "2026-02-30", endDate: "2026-03-01" }),
    ).rejects.toThrow(/valid dates/i);
  });

  it("writes a notification intent to the outbox in the same transaction", async () => {
    const { t, loanId } = await requested();
    const outbox = await t.run((ctx) => ctx.db.query("outbox").collect());
    expect(outbox).toMatchObject([{ eventType: "loan.requested", loanId, status: "pending" }]);
  });
});

describe("outbox delivery to n8n", () => {
  it("signs the payload, minimises fields and marks it delivered", async () => {
    vi.stubEnv("N8N_LOAN_EVENTS_WEBHOOK_URL", "https://n8n.example/webhook/loan-events");
    vi.stubEnv("CONVEX_TO_N8N_SECRET", "convex-to-n8n");
    const calls: Array<{ headers: Headers; body: string }> = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      calls.push({ headers: new Headers(init.headers), body: String(init.body) });
      return new Response("ok", { status: 200 });
    });

    const { t, alice, bob } = setup();
    const toolId = await listTool(alice);
    await bob.mutation(api.loans.request, {
      toolId,
      startDate: today(),
      endDate: today(),
      message: "private note",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(calls).toHaveLength(1);
    const body = JSON.parse(calls[0].body);
    expect(body.type).toBe("loan.requested");
    expect(body.recipient).toEqual({ firstName: "alice", email: "alice@example.com", role: "lender" });
    expect(calls[0].body).not.toContain("private note");
    expect(calls[0].body).not.toContain("bob@example.com");
    const expected = await sign("convex-to-n8n", calls[0].body, Number(calls[0].headers.get("x-lendloop-timestamp")));
    expect(calls[0].headers.get("x-lendloop-signature")).toBe(expected.signature);

    const [row] = await t.run((ctx) => ctx.db.query("outbox").collect());
    expect(row.status).toBe("delivered");
    vi.unstubAllGlobals();
  });

  it("retries with backoff and dead-letters after the last attempt", async () => {
    vi.stubEnv("N8N_LOAN_EVENTS_WEBHOOK_URL", "https://n8n.example/webhook/loan-events");
    vi.stubEnv("CONVEX_TO_N8N_SECRET", "convex-to-n8n");
    let attempts = 0;
    vi.stubGlobal("fetch", async () => {
      attempts++;
      return new Response("boom", { status: 502 });
    });
    const { t, alice, bob } = setup();
    const toolId = await listTool(alice);
    await bob.mutation(api.loans.request, { toolId, startDate: today(), endDate: today() });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const [row] = await t.run((ctx) => ctx.db.query("outbox").collect());
    expect(attempts).toBe(6);
    expect(row).toMatchObject({ status: "dead", attempts: 6, lastError: "HTTP 502" });
    vi.unstubAllGlobals();
  });
});

describe("n8n → Convex HTTP endpoints", () => {
  async function post(t: ReturnType<typeof convexTest>, path: string, payload: unknown, secret = N8N_SECRET, skew = 0) {
    const body = JSON.stringify(payload);
    const { timestamp, signature } = await sign(secret, body, Math.floor(Date.now() / 1000) + skew);
    return t.fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-lendloop-timestamp": timestamp, "x-lendloop-signature": signature },
      body,
    });
  }

  async function overdueLoan() {
    const ctx = setup();
    await ctx.alice.mutation(api.users.syncProfile, {});
    await ctx.bob.mutation(api.users.syncProfile, {});
    const loanId = await ctx.t.run(async (db) => {
      const users = await db.db.query("users").collect();
      const owner = users.find((u) => u.email === "alice@example.com")!;
      const borrower = users.find((u) => u.email === "bob@example.com")!;
      const toolId = await db.db.insert("tools", {
        ownerId: owner._id, name: "Ladder", category: "ladders", condition: "good", description: "", status: "active", updatedAt: 0,
      });
      return await db.db.insert("loans", {
        toolId, ownerId: owner._id, borrowerId: borrower._id,
        startDate: addDays(todayUtc(), -5), endDate: addDays(todayUtc(), -2), status: "approved", updatedAt: 0,
      });
    });
    return { ...ctx, loanId };
  }

  it("rejects unsigned, wrongly signed and stale requests", async () => {
    const { t } = setup();
    const unsigned = await t.fetch("/n8n/overdue-loans", { method: "POST", body: "{}" });
    expect(unsigned.status).toBe(401);
    expect((await post(t, "/n8n/overdue-loans", { action: "list_overdue_loans" }, "wrong-secret")).status).toBe(401);
    expect((await post(t, "/n8n/overdue-loans", { action: "list_overdue_loans" }, N8N_SECRET, -3600)).status).toBe(401);
  });

  it("rejects a valid signature replayed against a different endpoint", async () => {
    const { t } = setup();
    const res = await post(t, "/n8n/reminders", { action: "list_overdue_loans" });
    expect(res.status).toBe(400);
  });

  it("lists overdue loans with only the fields a reminder needs", async () => {
    const { t, loanId } = await overdueLoan();
    const res = await post(t, "/n8n/overdue-loans", { action: "list_overdue_loans" });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.loans).toEqual([
      {
        loanId,
        reminderKey: `overdue:${loanId}:${todayUtc()}`,
        borrower: { firstName: "bob", email: "bob@example.com" },
        toolName: "Ladder",
        endDate: addDays(todayUtc(), -2),
        daysOverdue: 2,
      },
    ]);
  });

  it("makes reminder write-backs idempotent and stops re-sending the same day", async () => {
    const { t, loanId } = await overdueLoan();
    const reminderKey = `overdue:${loanId}:${todayUtc()}`;
    const payload = { action: "record_reminder", loanId, reminderKey, outcome: "sent" };
    const first = await (await post(t, "/n8n/reminders", payload)).json();
    const retry = await (await post(t, "/n8n/reminders", payload)).json();
    expect(first).toEqual({ ok: true, duplicate: false });
    expect(retry).toEqual({ ok: true, duplicate: true });

    const events = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ outcome: "sent", deliveries: 2 });

    const again = await (await post(t, "/n8n/overdue-loans", { action: "list_overdue_loans" })).json();
    expect(again.loans).toEqual([]);
  });

  it("refuses reminder keys that belong to another loan", async () => {
    const { t, loanId } = await overdueLoan();
    const res = await post(t, "/n8n/reminders", {
      action: "record_reminder",
      loanId,
      reminderKey: `overdue:someOtherLoan:${todayUtc()}`,
      outcome: "sent",
    });
    expect(res.status).toBe(400);
  });

  it("records n8n workflow errors once per execution", async () => {
    const { t } = setup();
    const payload = { action: "record_workflow_error", executionId: "42", workflow: "Overdue reminders", message: "SMTP timeout" };
    await post(t, "/n8n/workflow-errors", payload);
    await post(t, "/n8n/workflow-errors", payload);
    const events = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(events).toHaveLength(1);
    expect(events[0].kind).toBe("workflow_error");
  });
});

// Keep the type import used even if tests are trimmed.
export type _LoanId = Id<"loans">;

describe("detail, timeline and stats queries", () => {
  async function approvedLoan() {
    const ctx = setup();
    const toolId = await listTool(ctx.alice);
    const loanId = await ctx.bob.mutation(api.loans.request, {
      toolId,
      startDate: today(),
      endDate: addDays(today(), 2),
    });
    await ctx.alice.mutation(api.loans.approve, { loanId });
    return { ...ctx, toolId, loanId };
  }

  it("shows loan history on a tool page to its owner only", async () => {
    const { alice, bob, t, toolId } = await approvedLoan();
    const own = await alice.query(api.tools.get, { toolId });
    expect(await alice.query(api.tools.get, { toolId: "not-an-id" })).toBeNull();
    expect(own!.history).toHaveLength(1);
    expect(own!.history![0].borrowerFirstName).toBe("bob");
    const other = await bob.query(api.tools.get, { toolId });
    expect(other!.history).toBeNull();
    expect(other!.availability.state).toBe("on_loan");
    expect(await t.query(api.tools.get, { toolId })).toBeNull();
  });

  it("limits a loan timeline to its two parties and admins", async () => {
    const { t, alice, bob, carol, admin, loanId } = await approvedLoan();
    for (const party of [alice, bob]) {
      const timeline = await party.query(api.loans.timeline, { loanId });
      expect(timeline!.entries.map((e) => e.title)).toEqual(
        expect.arrayContaining(["Request sent", "Approved by lender", "Request notification → n8n"]),
      );
    }
    await carol.mutation(api.users.syncProfile, {});
    expect(await carol.query(api.loans.timeline, { loanId })).toBeNull();
    await makeAdmin(t, admin);
    expect(await admin.query(api.loans.timeline, { loanId })).not.toBeNull();
  });

  it("publishes counts only on the landing page", async () => {
    const { t } = await approvedLoan();
    const stats = await t.query(api.tools.publicStats, {});
    expect(stats).toEqual({ tools: 1, categories: 1, loansCompleted: 0, trustedLenders: 0, cap: 1000 });
  });

  it("buckets automation outcomes per day for admins only", async () => {
    const { t, bob, admin, loanId } = await approvedLoan();
    await t.mutation(internal.automation.recordReminder, {
      loanId,
      reminderKey: `overdue:${loanId}:${today()}`,
      outcome: "sent",
    });
    await expect(bob.query(api.automation.dailyStats, {})).rejects.toThrow(/admins/i);
    await makeAdmin(t, admin);
    const days = await admin.query(api.automation.dailyStats, {});
    expect(days).toHaveLength(7);
    expect(days[6]).toEqual({ date: today(), sent: 1, failed: 0 });
  });
});
