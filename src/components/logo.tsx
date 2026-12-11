import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2" aria-label="LendLoop home">
      <span className="grid size-8 place-items-center rounded-[10px] bg-brand-600 text-white shadow-sm transition-transform group-hover:rotate-[-8deg]">
        <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <path d="M7 12a5 5 0 0 1 5-5h3m2 5a5 5 0 0 1-5 5H9" strokeLinecap="round" />
          <path d="M14 4.5L16.5 7 14 9.5M10 14.5L7.5 17l2.5 2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="font-display text-lg font-semibold tracking-tight text-ink">LendLoop</span>
    </Link>
  );
}
