"use client";

import { usePreloadedQuery, type Preloaded } from "convex/react";
import type { api } from "../../../convex/_generated/api";
import { CategoryIcon } from "@/components/ui/category-icon";
import { EmptyState } from "@/components/ui/empty-state";
import { CATEGORY_LABELS } from "@/lib/labels";

export function PublicToolList({ preloaded }: { preloaded: Preloaded<typeof api.tools.listPublic> }) {
  const tools = usePreloadedQuery(preloaded);

  if (tools.length === 0) {
    return <EmptyState title="Nothing listed yet" body="Be the first neighbour to share a tool." />;
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {tools.map((tool, i) => (
        <li
          key={`${tool.name}-${i}`}
          className="lift flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-[var(--shadow-card)]"
        >
          <CategoryIcon category={tool.category} className="size-9" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">{tool.name}</p>
            <p className="text-xs text-ink-muted">{CATEGORY_LABELS[tool.category]}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
