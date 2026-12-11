"use client";

import { useQuery } from "convex/react";
import { format } from "date-fns";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { TimelineEntry } from "../../../convex/loans";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/components/ui/cn";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { timeAgo } from "@/lib/format";
import { LOAN_STATUS } from "@/lib/labels";

/** Dot colour + icon per tone; status is never conveyed by colour alone. */
const TONE: Record<TimelineEntry["tone"], { dot: string; icon: string; label: string }> = {
  neutral: { dot: "bg-ink-muted", icon: "M12 8v4l2.5 2.5", label: "Info" },
  good: { dot: "bg-brand-500", icon: "M7 12.5l3 3 7-7", label: "Done" },
  warning: { dot: "bg-amber-500", icon: "M12 7v6M12 16.5v.5", label: "In progress" },
  critical: { dot: "bg-red-600", icon: "M8 8l8 8M16 8l-8 8", label: "Failed" },
};

const KIND_LABEL: Record<TimelineEntry["kind"], string> = {
  lifecycle: "Loan",
  webhook: "Convex → n8n",
  automation: "n8n → Convex",
};

export function LoanTimelineDialog({ loanId, onClose }: { loanId: Id<"loans"> | null; onClose: () => void }) {
  const data = useQuery(api.loans.timeline, loanId ? { loanId } : "skip");

  return (
    <Dialog
      open={loanId !== null}
      onClose={onClose}
      title="Loan activity"
      description={data ? data.toolName : "Everything that happened on this loan, including automations."}
    >
      {data === undefined ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : data === null ? (
        <p className="text-sm text-ink-soft">This loan isn&apos;t available to you.</p>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap gap-2">
            <Badge tone={LOAN_STATUS[data.status].tone}>{LOAN_STATUS[data.status].label}</Badge>
            {data.overdueDays > 0 && (
              <Badge tone="red" dot>
                {data.overdueDays} day{data.overdueDays > 1 ? "s" : ""} overdue
              </Badge>
            )}
          </div>
          <ol className="relative max-h-[55vh] space-y-5 overflow-y-auto pr-1">
            <span className="absolute bottom-2 left-[11px] top-2 w-px bg-line" aria-hidden />
            {data.entries.map((entry, i) => {
              const tone = TONE[entry.tone];
              return (
                <li key={`${entry.at}-${i}`} className="relative flex gap-3">
                  <span className={cn("relative z-10 mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-white ring-4 ring-surface", tone.dot)}>
                    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
                      <path d={tone.icon} />
                    </svg>
                    <span className="sr-only">{tone.label}:</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className="text-sm font-medium text-ink">{entry.title}</p>
                      <time
                        dateTime={new Date(entry.at).toISOString()}
                        title={format(entry.at, "PPpp")}
                        className="text-xs tabular-nums text-ink-muted"
                      >
                        {timeAgo(entry.at)}
                      </time>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      <span className="font-medium text-ink-soft">{KIND_LABEL[entry.kind]}</span>
                      {entry.detail && <> · {entry.detail}</>}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-6 border-t border-line pt-4 text-xs text-ink-muted">
            Webhook rows show delivery from Convex to n8n (with retries). Automation rows are signed write-backs from n8n;
            repeats are deduplicated.
          </p>
        </>
      )}
    </Dialog>
  );
}
