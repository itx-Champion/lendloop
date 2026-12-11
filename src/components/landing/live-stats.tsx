"use client";

import { usePreloadedQuery, type Preloaded } from "convex/react";
import type { api } from "../../../convex/_generated/api";

/** Live, aggregate-only counters (no rows or names reach anonymous visitors). */
export function LiveStats({ preloaded }: { preloaded: Preloaded<typeof api.tools.publicStats> }) {
  const stats = usePreloadedQuery(preloaded);
  const fmt = (n: number) => (n >= stats.cap ? `${stats.cap.toLocaleString()}+` : n.toLocaleString());
  const items = [
    { label: "Tools listed", value: fmt(stats.tools) },
    { label: "Categories covered", value: fmt(stats.categories) },
    { label: "Loans completed", value: fmt(stats.loansCompleted) },
    { label: "Trusted lenders", value: fmt(stats.trustedLenders) },
  ];
  return (
    <dl className="grid grid-cols-2 divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] md:grid-cols-4 md:divide-x">
      {items.map((item, i) => (
        <div
          key={item.label}
          className="animate-fade-up border-line px-6 py-5 max-md:odd:border-r max-md:[&:nth-child(-n+2)]:border-b"
          style={{ animationDelay: `${100 + i * 80}ms` }}
        >
          <dt className="text-xs font-medium text-ink-muted">{item.label}</dt>
          <dd className="mt-1 font-display text-3xl font-semibold tabular-nums tracking-tight text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
