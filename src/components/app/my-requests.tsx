"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "../../../convex/_generated/api";
import { LoanRow, LoanSection } from "./loan-row";
import { PageHeader } from "./page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { todayIso } from "@/lib/format";
import { useAction } from "@/lib/use-action";

export function MyRequests() {
  const loans = useQuery(api.loans.mine);
  const cancel = useAction(useMutation(api.loans.cancel), "Request cancelled.");
  const today = todayIso();

  if (loans === undefined) return <ListSkeleton />;

  const active = loans.filter((l) => l.status === "approved");
  const pending = loans.filter((l) => l.status === "requested");
  const history = loans.filter((l) => !["approved", "requested"].includes(l.status));

  return (
    <>
      <PageHeader title="My requests" description="Tools you've asked to borrow, and loans you have out." />
      {loans.length === 0 ? (
        <EmptyState icon="calendar"
          title="No requests yet"
          body="Find something you need on the board and request it for a few days."
          action={
            <Link href="/app">
              <Button>Browse tools</Button>
            </Link>
          }
        />
      ) : (
        <>
          <LoanSection title="Borrowing" count={active.length}>
            {active.map((loan) => (
              <li key={loan._id}>
                <LoanRow
                  loan={loan}
                  counterpart={<>from {loan.lender.name}{loan.lender.trustedLender && <span className="text-brand-600"> ★</span>}</>}
                  actions={
                    loan.startDate > today ? (
                      <Button size="sm" variant="secondary" loading={cancel.pending} onClick={() => cancel.run({ loanId: loan._id })}>
                        Cancel booking
                      </Button>
                    ) : loan.overdueDays > 0 ? (
                      <span className="text-sm font-medium text-red-700">Please return it to {loan.lender.name}</span>
                    ) : null
                  }
                />
              </li>
            ))}
          </LoanSection>
          <LoanSection title="Waiting for an answer" count={pending.length}>
            {pending.map((loan) => (
              <li key={loan._id}>
                <LoanRow
                  loan={loan}
                  counterpart={<>from {loan.lender.name}</>}
                  actions={
                    <Button size="sm" variant="secondary" loading={cancel.pending} onClick={() => cancel.run({ loanId: loan._id })}>
                      Withdraw
                    </Button>
                  }
                />
              </li>
            ))}
          </LoanSection>
          <LoanSection title="History" count={history.length}>
            {history.map((loan) => (
              <li key={loan._id}>
                <LoanRow loan={loan} counterpart={<>from {loan.lender.name}</>} />
              </li>
            ))}
          </LoanSection>
        </>
      )}
    </>
  );
}

export function ListSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      <Skeleton className="mb-8 h-9 w-56" />
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-20 w-full rounded-[var(--radius-card)]" />
      ))}
    </div>
  );
}
