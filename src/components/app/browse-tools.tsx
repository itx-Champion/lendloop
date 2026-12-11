"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { PageHeader } from "./page-header";
import { RequestDialog } from "./request-dialog";
import { CategoryIcon } from "@/components/ui/category-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { CardGridSkeleton } from "@/components/ui/skeleton";
import { formatDay, formatRange, todayIso } from "@/lib/format";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  TOOL_CATEGORIES,
  type ToolCategory,
} from "@/lib/labels";

export type BrowseTool = FunctionReturnType<typeof api.tools.browse>[number];

function parseCategory(value: string | null): ToolCategory | undefined {
  return TOOL_CATEGORIES.includes(value as ToolCategory) ? (value as ToolCategory) : undefined;
}

export function BrowseTools() {
  const router = useRouter();
  const params = useSearchParams();
  const category = parseCategory(params.get("category"));
  const [availableOnly, setAvailableOnly] = useState(false);
  const [requesting, setRequesting] = useState<BrowseTool | null>(null);
  const tools = useQuery(api.tools.browse, { category });

  const setCategory = (c?: ToolCategory) => {
    router.replace(c ? `/app?category=${c}` : "/app", { scroll: false });
  };

  const visible = tools?.filter((t) => !availableOnly || t.availability.state === "available");
  const availableCount = tools?.filter((t) => t.availability.state === "available").length ?? 0;

  return (
    <>
      <PageHeader
        title="Browse tools"
        description="Everything your neighbours are happy to lend. Request a tool for the days you need it."
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <FilterChip active={!category} onClick={() => setCategory()}>
          All
        </FilterChip>
        {TOOL_CATEGORIES.map((c) => (
          <FilterChip key={c} active={category === c} onClick={() => setCategory(c)}>
            {CATEGORY_LABELS[c]}
          </FilterChip>
        ))}
        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => setAvailableOnly(e.target.checked)}
            className="size-4 rounded accent-brand-600"
          />
          Available now
        </label>
      </div>

      {tools !== undefined && tools.length > 0 && (
        <p className="mb-4 text-sm text-ink-muted" aria-live="polite">
          <span className="font-medium text-ink">{tools.length}</span> tool{tools.length === 1 ? "" : "s"}
          {category ? ` in ${CATEGORY_LABELS[category]}` : ""} ·{" "}
          <span className="font-medium text-brand-700">{availableCount}</span> available now
        </p>
      )}

      {visible === undefined ? (
        <CardGridSkeleton />
      ) : visible.length === 0 ? (
        <EmptyState
          icon="search"
          title={availableOnly && tools && tools.length > 0 ? "Everything here is out on loan" : "No tools match"}
          body={
            availableOnly && tools && tools.length > 0
              ? "Turn off “Available now” to see booked tools and request them for later dates."
              : category
                ? `Nothing in ${CATEGORY_LABELS[category]} yet. Try another category, or list one of yours.`
                : "Nothing listed yet. Be the first to share a tool from My listings."
          }
          action={
            category || availableOnly ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setAvailableOnly(false);
                  setCategory();
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Link href="/app/listings" className="text-sm font-medium text-brand-700 hover:underline">
                List a tool →
              </Link>
            )
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((tool) => (
            <li key={tool._id}>
              <ToolCard tool={tool} onRequest={() => setRequesting(tool)} />
            </li>
          ))}
        </ul>
      )}

      <RequestDialog tool={requesting} onClose={() => setRequesting(null)} />
    </>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors",
        active
          ? "border-ink bg-ink text-white"
          : "border-line-strong bg-surface text-ink-soft hover:border-ink-muted hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function ToolCard({ tool, onRequest }: { tool: BrowseTool; onRequest: () => void }) {
  const upcoming = tool.availability.bookedRanges.filter(
    (r) => tool.availability.state === "available" || r.endDate !== tool.availability.until,
  );
  return (
    <Card className="lift group relative flex h-full flex-col p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <CategoryIcon category={tool.category} />
        {tool.availability.state === "available" ? (
          <Badge tone="brand" dot>
            Available
          </Badge>
        ) : tool.availability.until < todayIso() ? (
          <Badge tone="red" dot>
            On loan · overdue
          </Badge>
        ) : (
          <Badge tone="amber" dot>
            On loan · back {formatDay(tool.availability.until)}
          </Badge>
        )}
      </div>
      <h3 className="font-medium leading-snug text-ink">
        <Link href={`/app/tools/${tool._id}`} className="after:absolute after:inset-0 after:rounded-[var(--radius-card)] group-hover:text-brand-700">
          {tool.name}
        </Link>
      </h3>
      <p className="mt-0.5 text-xs text-ink-muted">
        {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
      </p>
      {tool.description && <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-ink-soft">{tool.description}</p>}
      {upcoming.length > 0 && (
        <p className="mt-3 text-xs text-ink-muted">
          Booked: {upcoming.slice(0, 2).map((r) => formatRange(r.startDate, r.endDate)).join(", ")}
          {upcoming.length > 2 && ` +${upcoming.length - 2}`}
        </p>
      )}
      <div className="min-h-5 flex-1" />
      <div className="relative z-10 flex items-center justify-between gap-3 border-t border-line pt-4">
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-ink-soft">
          <span className="truncate">{tool.isMine ? "Your listing" : `Lent by ${tool.owner.firstName}`}</span>
          {tool.owner.trustedLender && !tool.isMine && (
            <span title="Trusted Lender" className="text-brand-600">
              ★<span className="sr-only">Trusted Lender</span>
            </span>
          )}
        </span>
        {tool.isMine ? null : tool.hasOpenRequest ? (
          <Badge tone="amber">Requested</Badge>
        ) : (
          <Button size="sm" onClick={onRequest}>
            Request
          </Button>
        )}
      </div>
    </Card>
  );
}
