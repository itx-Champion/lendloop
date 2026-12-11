"use client";

import type { FunctionReturnType } from "convex/server";
import type { ReactNode } from "react";
import type { api } from "../../../convex/_generated/api";
import { CategoryIcon } from "@/components/ui/category-icon";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatRange, timeAgo } from "@/lib/format";
import { ACTIVITY_LABEL, LOAN_STATUS } from "@/lib/labels";

export type Loan = FunctionReturnType<typeof api.loans.mine>[number];

export function LoanRow({
  loan,
  counterpart,
  actions,
}: {
  loan: Loan;
  counterpart: ReactNode;
  actions?: ReactNode;
}) {
  const status = LOAN_STATUS[loan.status];
  const latest = loan.activity[0];
  return (
    <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
      <CategoryIcon category={loan.tool.category} className="size-11" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium text-ink">{loan.tool.name}</h3>
          <Badge tone={status.tone}>{status.label}</Badge>
          {loan.overdueDays > 0 && (
            <Badge tone="red" dot>
              {loan.overdueDays} day{loan.overdueDays > 1 ? "s" : ""} overdue
            </Badge>
          )}
          {loan.tool.removed && <Badge tone="muted">Listing removed</Badge>}
        </div>
        <p className="mt-1 text-sm text-ink-soft">
          {formatRange(loan.startDate, loan.endDate)} · {counterpart}
        </p>
        {loan.message && <p className="mt-2 border-l-2 border-line-strong pl-3 text-sm italic text-ink-soft">“{loan.message}”</p>}
        {latest && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted" title={loan.activity.map((a) => `${ACTIVITY_LABEL[a.kind]} · ${a.outcome} · ${new Date(a.occurredAt).toLocaleString()}`).join("\n")}>
            <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
              <path d="M8 2v2M8 12v2M2 8h2M12 8h2M4 4l1.4 1.4M10.6 10.6L12 12M4 12l1.4-1.4M10.6 5.4L12 4" strokeLinecap="round" />
            </svg>
            {latest.outcome === "failed" ? "Automation failed: " : ""}
            {ACTIVITY_LABEL[latest.kind]} {timeAgo(latest.occurredAt)}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </Card>
  );
}

export function LoanSection({ title, children, count }: { title: string; count: number; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">
        {title} <span className="text-ink-muted/70">({count})</span>
      </h2>
      <ul className="space-y-3">{children}</ul>
    </section>
  );
}
