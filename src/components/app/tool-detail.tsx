"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { LoanTimelineDialog } from "./loan-timeline";
import { RequestDialog } from "./request-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CategoryIcon } from "@/components/ui/category-icon";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDay, formatRange, timeAgo, todayIso } from "@/lib/format";
import { CATEGORY_LABELS, CONDITION_LABELS, LOAN_STATUS } from "@/lib/labels";

export function ToolDetail({ toolId }: { toolId: string }) {
  const tool = useQuery(api.tools.get, { toolId });
  const [requesting, setRequesting] = useState(false);
  const [openLoan, setOpenLoan] = useState<Id<"loans"> | null>(null);

  if (tool === undefined) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (tool === null) {
    return (
      <EmptyState
        icon="search"
        title="This listing isn't available"
        body="It may have been removed by its owner or a moderator."
        action={
          <Link href="/app">
            <Button variant="secondary">Back to all tools</Button>
          </Link>
        }
      />
    );
  }

  const a = tool.availability;
  const overdue = a.state === "on_loan" && a.until < todayIso();

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-ink-muted">
        <Link href="/app" className="hover:text-ink">
          Browse
        </Link>
        <span className="mx-2" aria-hidden>
          /
        </span>
        <Link href={`/app?category=${tool.category}`} className="hover:text-ink">
          {CATEGORY_LABELS[tool.category]}
        </Link>
        <span className="mx-2" aria-hidden>
          /
        </span>
        <span className="text-ink">{tool.name}</span>
      </nav>

      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="overflow-hidden">
          <div className="relative flex h-40 items-end bg-gradient-to-br from-brand-50 via-surface to-amber-50 p-6">
            <div className="bg-dots pointer-events-none absolute inset-0 opacity-70" aria-hidden />
            <CategoryIcon category={tool.category} className="relative size-16 rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] [&_svg]:size-8" />
          </div>
          <div className="p-6">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">{tool.name}</h1>
              {a.state === "available" ? (
                <Badge tone="brand" dot>
                  Available now
                </Badge>
              ) : overdue ? (
                <Badge tone="red" dot>
                  On loan · overdue
                </Badge>
              ) : (
                <Badge tone="amber" dot>
                  On loan · back {formatDay(a.until)}
                </Badge>
              )}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-4 border-y border-line py-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-ink-muted">Category</dt>
                <dd className="mt-0.5 font-medium text-ink">{CATEGORY_LABELS[tool.category]}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Condition</dt>
                <dd className="mt-0.5 font-medium text-ink">{CONDITION_LABELS[tool.condition]}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Listed</dt>
                <dd className="mt-0.5 font-medium text-ink">{timeAgo(tool.listedAt)}</dd>
              </div>
            </dl>
            <p className="mt-4 whitespace-pre-line leading-relaxed text-ink-soft">
              {tool.description || "The owner didn't add a description."}
            </p>
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-full bg-amber-100 font-semibold text-amber-800" aria-hidden>
                {tool.owner.firstName.charAt(0).toUpperCase()}
              </span>
              <div>
                <p className="text-xs text-ink-muted">{tool.isMine ? "Your listing" : "Lent by"}</p>
                <p className="font-medium text-ink">{tool.isMine ? "You" : tool.owner.firstName}</p>
              </div>
              {tool.owner.trustedLender && <Badge tone="brand" className="ml-auto">★ Trusted Lender</Badge>}
            </div>
            <div className="mt-5">
              {tool.isMine ? (
                <Link href="/app/listings">
                  <Button variant="secondary" className="w-full">
                    Manage in My listings
                  </Button>
                </Link>
              ) : tool.hasOpenRequest ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-center text-sm font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                  Request sent. Waiting for {tool.owner.firstName}.
                </p>
              ) : (
                <Button className="w-full" onClick={() => setRequesting(true)}>
                  Request to borrow
                </Button>
              )}
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Booked dates</h2>
            {a.bookedRanges.length === 0 ? (
              <p className="mt-2 text-sm text-ink-soft">No bookings. Any dates are free.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {a.bookedRanges.map((r) => (
                  <li key={`${r.startDate}-${r.endDate}`} className="flex items-center gap-2 text-sm text-ink">
                    <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
                    {formatRange(r.startDate, r.endDate)}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {tool.history && (
        <section className="mt-10">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Loan history <span className="text-ink-muted/70">({tool.history.length})</span>
          </h2>
          {tool.history.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-soft">No one has borrowed this yet.</p>
          ) : (
            <Card className="divide-y divide-line">
              {tool.history.map((h) => (
                <div key={h._id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <Badge tone={LOAN_STATUS[h.status].tone}>{LOAN_STATUS[h.status].label}</Badge>
                  <span className="font-medium text-ink">{h.borrowerFirstName}</span>
                  <span className="text-ink-soft">{formatRange(h.startDate, h.endDate)}</span>
                  <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setOpenLoan(h._id)}>
                    Timeline
                  </Button>
                </div>
              ))}
            </Card>
          )}
        </section>
      )}

      <RequestDialog tool={requesting ? tool : null} onClose={() => setRequesting(false)} />
      <LoanTimelineDialog loanId={openLoan} onClose={() => setOpenLoan(null)} />
    </>
  );
}
