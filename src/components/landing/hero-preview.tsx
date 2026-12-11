import { CategoryIcon } from "@/components/ui/category-icon";

/**
 * Decorative product preview for the hero. Static markup that mirrors the real
 * app (a listing, an incoming request and its automation timeline); hidden
 * from assistive tech because it carries no information of its own.
 */
export function HeroPreview() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-md select-none md:mx-0">
      <div className="absolute -inset-6 -z-10 rounded-[32px] bg-gradient-to-br from-brand-100/70 via-transparent to-amber-100/60 blur-2xl" />

      {/* Listing card */}
      <div className="animate-fade-up rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-float)] [animation-delay:150ms]">
        <div className="flex items-start gap-3">
          <CategoryIcon category="power_tools" className="size-11" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-medium text-ink">Makita cordless jigsaw</p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 ring-1 ring-inset ring-brand-100">
                <span className="size-1.5 animate-pulse-ring rounded-full bg-brand-500" />
                Available
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">Power tools · Like new</p>
            <div className="mt-3 flex items-center gap-2">
              <span className="grid size-6 place-items-center rounded-full bg-amber-100 text-[11px] font-semibold text-amber-800">M</span>
              <span className="text-xs text-ink-soft">Maya</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                ★ Trusted lender
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Request card */}
      <div className="relative z-10 -mt-3 ml-8 animate-fade-up rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-float)] [animation-delay:350ms] md:-mr-6">
        <div className="animate-float">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">Incoming request</p>
          <p className="mt-1 text-sm text-ink">
            <span className="font-semibold">Tom</span> wants to borrow it <span className="text-ink-soft">· Dec 12 – Dec 14</span>
          </p>
          <p className="mt-2 border-l-2 border-line-strong pl-2 text-xs italic text-ink-soft">“Building shelves this weekend!”</p>
          <div className="mt-3 flex gap-2">
            <span className="inline-flex h-8 items-center rounded-lg bg-brand-600 px-3 text-xs font-medium text-white shadow-sm">Approve</span>
            <span className="inline-flex h-8 items-center rounded-lg border border-line px-3 text-xs font-medium text-ink-soft">Decline</span>
          </div>
        </div>
      </div>

      {/* Automation timeline */}
      <div className="-mt-2 mr-10 animate-fade-up rounded-2xl border border-line bg-surface/95 p-4 shadow-[var(--shadow-float)] backdrop-blur [animation-delay:550ms]">
        <p className="mb-3 text-xs font-medium uppercase tracking-wider text-ink-muted">Loan activity</p>
        <ol className="relative space-y-3 border-l border-line pl-4">
          {[
            ["Request sent", "2 min ago", "bg-ink-muted"],
            ["Approved by Maya", "just now", "bg-brand-500"],
            ["Notification sent by n8n", "just now", "bg-brand-500"],
          ].map(([label, when, dot]) => (
            <li key={label} className="relative text-xs">
              <span className={`absolute -left-[21px] top-1 size-2.5 rounded-full ring-2 ring-surface ${dot}`} />
              <span className="font-medium text-ink">{label}</span>
              <span className="ml-1.5 text-ink-muted">{when}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
