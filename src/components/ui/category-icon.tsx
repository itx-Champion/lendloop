import type { ToolCategory } from "../../../convex/lib/domain";
import { cn } from "./cn";

/** Line icons per category (24×24, stroke = currentColor). */
const PATHS: Record<ToolCategory, string> = {
  power_tools: "M4 9h9l2-2h3a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2h-3l-1 1v7H9l1-7H4a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1z",
  hand_tools: "M14.5 3.5a4 4 0 0 0-4.7 5.3L3.5 15.1a1.8 1.8 0 0 0 2.5 2.5l6.3-6.3a4 4 0 0 0 5.3-4.7l-2.4 2.4-2.1-.6-.6-2.1z",
  garden: "M12 21v-8m0 0c0-4 3-7 7-7 0 4-3 7-7 7zm0 0C12 9 9 6 5 6c0 4 3 7 7 7z",
  kitchen: "M5 11h14v2a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6zM12 4v3M8.5 5v2M15.5 5v2",
  camping: "M3 20 12 5l9 15zM12 20l-3-5h6z",
  cleaning: "M9 3h6v4H9zM8 7h8l1 4H7zM7 11h10l-1 10H8zM10 15v3M14 15v3",
  ladders: "M7 3v18M17 3v18M7 7h10M7 11h10M7 15h10M7 19h10",
  other: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
};

export function CategoryIcon({ category, className }: { category: ToolCategory; className?: string }) {
  return (
    <span
      className={cn("grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600", className)}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d={PATHS[category]} />
      </svg>
    </span>
  );
}
