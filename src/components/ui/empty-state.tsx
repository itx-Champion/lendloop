import type { ReactNode } from "react";

const ICONS = {
  list: "M4 7h16M4 12h10M4 17h6",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5",
  inbox: "M3 13l3-8h12l3 8M3 13v6h18v-6M3 13h5l1 3h6l1-3h5",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  calendar: "M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
} as const;

export type EmptyIcon = keyof typeof ICONS;

export function EmptyState({
  title,
  body,
  action,
  icon = "list",
}: {
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  icon?: EmptyIcon;
}) {
  return (
    <div className="relative flex flex-col items-center overflow-hidden rounded-[var(--radius-card)] border border-dashed border-line-strong bg-surface/60 px-6 py-16 text-center">
      <div className="bg-dots pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(circle_at_center,black,transparent_65%)]" aria-hidden />
      <div className="relative mb-4 grid size-14 place-items-center rounded-2xl border border-line bg-surface text-brand-600 shadow-[var(--shadow-card)]" aria-hidden>
        <span className="absolute -inset-2 -z-10 rounded-3xl bg-brand-50" />
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d={ICONS[icon]} />
        </svg>
      </div>
      <h3 className="relative font-medium text-ink">{title}</h3>
      {body && <p className="relative mt-1 max-w-sm text-sm text-ink-soft">{body}</p>}
      {action && <div className="relative mt-5">{action}</div>}
    </div>
  );
}
