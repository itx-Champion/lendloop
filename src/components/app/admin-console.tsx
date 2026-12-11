"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type ReactNode } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { AutomationChart } from "./automation-chart";
import { ConfirmDialog } from "./confirm-dialog";
import { LoanTimelineDialog } from "./loan-timeline";
import { ListSkeleton } from "./my-requests";
import { PageHeader } from "./page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { formatRange, timeAgo } from "@/lib/format";
import { ACTIVITY_LABEL, CATEGORY_LABELS, LOAN_STATUS } from "@/lib/labels";
import { useAction } from "@/lib/use-action";

const TABS = ["Automation", "Loans", "Listings", "Lenders"] as const;
type Tab = (typeof TABS)[number];

/**
 * The UI only hides this page from non-admins; every query and mutation used
 * here re-checks the admin role on the server.
 */
export function AdminConsole() {
  const me = useQuery(api.users.me);
  const [tab, setTab] = useState<Tab>("Automation");

  if (me === undefined) return <ListSkeleton />;
  if (me?.role !== "admin") {
    return <EmptyState title="Admins only" body="You don't have access to this page." />;
  }

  return (
    <>
      <PageHeader title="Admin" description="Moderate listings, review loans, recognise trusted lenders and watch the automations." />
      <div role="tablist" className="mb-6 inline-flex rounded-xl border border-line bg-surface p-1">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "rounded-lg px-4 py-1.5 text-sm font-medium transition-colors",
              tab === t ? "bg-ink text-white" : "text-ink-soft hover:text-ink",
            )}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Automation" && <AutomationPanel />}
      {tab === "Loans" && <LoansPanel />}
      {tab === "Listings" && <ListingsPanel />}
      {tab === "Lenders" && <LendersPanel />}
    </>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-subtle/60 text-xs uppercase tracking-wider text-ink-muted">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-2.5 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </Card>
  );
}

function Td({ children, className }: { children: ReactNode; className?: string }) {
  return <td className={cn("px-4 py-3 align-middle", className)}>{children}</td>;
}

/* ------------------------------- Automation ------------------------------- */

function Stat({ label, value, tone }: { label: string; value: number; tone?: "red" | "amber" }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">{label}</p>
      <p
        className={cn(
          "mt-1 font-display text-3xl font-semibold",
          tone === "red" && value > 0 && "text-red-700",
          tone === "amber" && value > 0 && "text-amber-700",
        )}
      >
        {value}
      </p>
    </Card>
  );
}

function AutomationPanel() {
  const health = useQuery(api.automation.health);
  const retry = useAction(useMutation(api.automation.retryDead), "Delivery re-queued.");
  if (!health) return <ListSkeleton />;
  const o = health.outbox;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Delivered" value={o.delivered} />
        <Stat label="Pending" value={o.pending} />
        <Stat label="Retrying" value={o.retrying} tone="amber" />
        <Stat label="Dead-lettered" value={o.dead} tone="red" />
        <Stat label="Skipped" value={o.skipped} />
      </div>

      <AutomationChart />

      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">Failing webhook deliveries</h2>
        {health.failingDeliveries.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-soft">All deliveries healthy.</p>
        ) : (
          <Table head={["Event", "Status", "Attempts", "Last error", ""]}>
            {health.failingDeliveries.map((d) => (
              <tr key={d._id}>
                <Td>
                  <code className="text-xs">{d.eventType}</code>
                </Td>
                <Td>
                  <Badge tone={d.status === "dead" ? "red" : "amber"}>{d.status}</Badge>
                </Td>
                <Td>{d.attempts}</Td>
                <Td className="max-w-xs truncate text-ink-soft">{d.lastError}</Td>
                <Td className="text-right">
                  {d.status === "dead" && (
                    <Button size="sm" variant="secondary" loading={retry.pending} onClick={() => retry.run({ outboxId: d._id })}>
                      Retry
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">Recent n8n write-backs</h2>
        {health.recentEvents.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-soft">No automation activity yet.</p>
        ) : (
          <Table head={["Event", "Outcome", "Detail", "Deliveries", "When"]}>
            {health.recentEvents.map((e) => (
              <tr key={e._id}>
                <Td>{ACTIVITY_LABEL[e.kind]}</Td>
                <Td>
                  <Badge tone={e.outcome === "sent" ? "brand" : "red"}>{e.outcome}</Badge>
                </Td>
                <Td className="max-w-sm truncate text-ink-soft">{e.detail}</Td>
                <Td>
                  {e.deliveries}
                  {e.deliveries > 1 && <span className="ml-1 text-xs text-ink-muted">(retries deduplicated)</span>}
                </Td>
                <Td className="whitespace-nowrap text-ink-muted">{timeAgo(e.occurredAt)}</Td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
}

/* ---------------------------------- Loans --------------------------------- */

function LoansPanel() {
  const loans = useQuery(api.loans.adminAll);
  const [openLoan, setOpenLoan] = useState<Id<"loans"> | null>(null);
  if (!loans) return <ListSkeleton />;
  if (loans.length === 0) return <EmptyState icon="calendar" title="No loans yet" body="Loans appear here as soon as someone requests a tool." />;
  return (
    <>
    <Table head={["Tool", "Lender", "Borrower", "Dates", "Status", "Automation", ""]}>
      {loans.map((l) => (
        <tr key={l._id}>
          <Td className="font-medium">{l.tool.name}</Td>
          <Td>{l.lender.name}</Td>
          <Td>{l.borrower.name}</Td>
          <Td className="whitespace-nowrap">{formatRange(l.startDate, l.endDate)}</Td>
          <Td>
            <div className="flex gap-1.5">
              <Badge tone={LOAN_STATUS[l.status].tone}>{LOAN_STATUS[l.status].label}</Badge>
              {l.overdueDays > 0 && <Badge tone="red">{l.overdueDays}d overdue</Badge>}
            </div>
          </Td>
          <Td className="text-xs text-ink-muted">
            {l.activity[0] ? `${ACTIVITY_LABEL[l.activity[0].kind]} ${timeAgo(l.activity[0].occurredAt)}` : "–"}
          </Td>
          <Td className="text-right">
            <Button size="sm" variant="ghost" onClick={() => setOpenLoan(l._id)}>
              Timeline
            </Button>
          </Td>
        </tr>
      ))}
    </Table>
    <LoanTimelineDialog loanId={openLoan} onClose={() => setOpenLoan(null)} />
    </>
  );
}

/* -------------------------------- Listings -------------------------------- */

type AdminTool = FunctionReturnType<typeof api.tools.adminList>[number];

function ListingsPanel() {
  const tools = useQuery(api.tools.adminList);
  const [removing, setRemoving] = useState<AdminTool | null>(null);
  const remove = useAction(useMutation(api.tools.remove), "Listing removed.");
  if (!tools) return <ListSkeleton />;
  if (tools.length === 0) return <EmptyState icon="box" title="No active listings" />;
  return (
    <>
      <Table head={["Tool", "Category", "Owner", "Listed", ""]}>
        {tools.map((t) => (
          <tr key={t._id}>
            <Td className="font-medium">{t.name}</Td>
            <Td>{CATEGORY_LABELS[t.category]}</Td>
            <Td>
              {t.ownerName}
              {t.ownerTrusted && <span className="ml-1 text-brand-600">★</span>}
            </Td>
            <Td className="whitespace-nowrap text-ink-muted">{timeAgo(t.createdAt)}</Td>
            <Td className="text-right">
              <Button size="sm" variant="danger" onClick={() => setRemoving(t)}>
                Remove
              </Button>
            </Td>
          </tr>
        ))}
      </Table>
      <ConfirmDialog
        open={removing !== null}
        title={`Remove “${removing?.name ?? ""}”?`}
        body="The listing is hidden from everyone, open requests are declined and future bookings cancelled. This action is recorded in the audit log."
        confirmLabel="Remove listing"
        pending={remove.pending}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing && (await remove.run({ toolId: removing._id }))) setRemoving(null);
        }}
      />
    </>
  );
}

/* --------------------------------- Lenders -------------------------------- */

function LendersPanel() {
  const users = useQuery(api.users.adminList);
  const setTrusted = useAction(useMutation(api.users.setTrustedLender));
  if (!users) return <ListSkeleton />;
  return (
    <Table head={["Name", "Email", "Role", "Listings", "Completed loans", "Trusted Lender"]}>
      {users.map((u) => (
        <tr key={u._id}>
          <Td className="font-medium">{u.name}</Td>
          <Td className="text-ink-soft">{u.email ?? "–"}</Td>
          <Td>{u.role === "admin" ? <Badge tone="blue">Admin</Badge> : <span className="text-ink-muted">User</span>}</Td>
          <Td>{u.activeListings}</Td>
          <Td>{u.completedLoans}</Td>
          <Td>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                role="switch"
                className="peer sr-only"
                checked={u.trustedLender}
                disabled={setTrusted.pending}
                onChange={(e) => setTrusted.run({ userId: u._id, trusted: e.target.checked })}
              />
              <span
                aria-hidden
                className="relative h-5 w-9 rounded-full bg-line-strong transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-brand-600 peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-brand-500"
              />
              <span className="text-xs text-ink-soft">{u.trustedLender ? "Trusted" : "–"}</span>
            </label>
          </Td>
        </tr>
      ))}
    </Table>
  );
}
