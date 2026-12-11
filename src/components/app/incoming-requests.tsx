"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { LoanRow, LoanSection } from "./loan-row";
import { ListSkeleton } from "./my-requests";
import { PageHeader } from "./page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { todayIso } from "@/lib/format";
import { useAction } from "@/lib/use-action";

export function IncomingRequests() {
  const loans = useQuery(api.loans.incoming);
  const approve = useAction(useMutation(api.loans.approve), "Approved. The borrower has been notified.");
  const decline = useAction(useMutation(api.loans.decline), "Request declined.");
  const returned = useAction(useMutation(api.loans.markReturned), "Marked as returned. Thanks for lending!");
  const today = todayIso();

  if (loans === undefined) return <ListSkeleton />;

  const pending = loans.filter((l) => l.status === "requested");
  const out = loans.filter((l) => l.status === "approved");
  const history = loans.filter((l) => !["approved", "requested"].includes(l.status));
  const busy = approve.pending || decline.pending || returned.pending;

  const decide = (loanId: Id<"loans">) => (
    <>
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => decline.run({ loanId })}>
        Decline
      </Button>
      <Button size="sm" disabled={busy} onClick={() => approve.run({ loanId })}>
        Approve
      </Button>
    </>
  );

  return (
    <>
      <PageHeader title="Incoming requests" description="Requests from neighbours for your tools, and loans you have out." />
      {loans.length === 0 ? (
        <EmptyState icon="inbox" title="No requests yet" body="When someone asks to borrow one of your tools, it shows up here." />
      ) : (
        <>
          <LoanSection title="Needs your answer" count={pending.length}>
            {pending.map((loan) => (
              <li key={loan._id}>
                <LoanRow loan={loan} counterpart={<>requested by {loan.borrower.name}</>} actions={decide(loan._id)} />
              </li>
            ))}
          </LoanSection>
          <LoanSection title="Lent out" count={out.length}>
            {out.map((loan) => (
              <li key={loan._id}>
                <LoanRow
                  loan={loan}
                  counterpart={<>with {loan.borrower.name}</>}
                  actions={
                    loan.startDate <= today ? (
                      <Button size="sm" disabled={busy} onClick={() => returned.run({ loanId: loan._id })}>
                        Mark returned
                      </Button>
                    ) : (
                      <span className="text-sm text-ink-muted">Starts soon</span>
                    )
                  }
                />
              </li>
            ))}
          </LoanSection>
          <LoanSection title="History" count={history.length}>
            {history.map((loan) => (
              <li key={loan._id}>
                <LoanRow loan={loan} counterpart={<>{loan.borrower.name}</>} />
              </li>
            ))}
          </LoanSection>
        </>
      )}
    </>
  );
}
