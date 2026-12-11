import { Show, SignInButton } from "@clerk/nextjs";
import { preloadQuery } from "convex/nextjs";
import Link from "next/link";
import type { ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import { HeroPreview } from "@/components/landing/hero-preview";
import { LiveStats } from "@/components/landing/live-stats";
import { PublicToolList } from "@/components/landing/public-tool-list";
import { Logo } from "@/components/logo";

// Server-rendered for a fast first paint, then live-updating via Convex.
export const dynamic = "force-dynamic";

const primaryCta =
  "inline-flex h-11 items-center gap-2 rounded-lg bg-brand-600 px-5 text-sm font-medium text-white shadow-sm transition-all hover:-translate-y-px hover:bg-brand-700 hover:shadow-md";

function PrimaryCta({ signedOut, signedIn }: { signedOut: string; signedIn: string }) {
  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="modal" forceRedirectUrl="/app">
          <button className={primaryCta}>
            {signedOut} <span aria-hidden>→</span>
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Link href="/app" className={primaryCta}>
          {signedIn} <span aria-hidden>→</span>
        </Link>
      </Show>
    </>
  );
}

const STEPS = [
  {
    title: "List a tool",
    body: "Name, category, condition and a short note. It takes about a minute.",
    icon: "M12 5v14M5 12h14",
  },
  {
    title: "Request dates",
    body: "Neighbours ask to borrow for a date range. Double bookings are blocked, and you approve or decline.",
    icon: "M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  },
  {
    title: "Automatic reminders",
    body: "Requests and overdue returns trigger notifications through n8n, so nobody has to chase.",
    icon: "M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0",
  },
];

const TRUST = [
  {
    title: "Permissions enforced on the server",
    body: "Every read and write checks the signed-in user and their role in Convex. The UI is never the only gate.",
    icon: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4",
  },
  {
    title: "Signed automation",
    body: "Traffic between Convex and n8n is signed with HMAC-SHA256 both ways, with a replay window and separate secrets.",
    icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2",
  },
  {
    title: "Private by default",
    body: "Visitors see tool names only. Neighbours see each other's first names. Notifications carry the minimum needed.",
    icon: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  },
  {
    title: "Reminders that never double-send",
    body: "Write-backs are idempotent, failed deliveries retry with backoff, and every loan keeps a visible activity trail.",
    icon: "M4 4v6h6M20 20v-6h-6M5.5 15a7 7 0 0 0 12.4 2M18.5 9A7 7 0 0 0 6.1 7",
  },
];

function Icon({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function SectionHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-10 max-w-2xl">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">{eyebrow}</p>
      <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink md:text-4xl">{title}</h2>
      {children && <p className="mt-3 text-ink-soft">{children}</p>}
    </div>
  );
}

export default async function LandingPage() {
  const [tools, stats] = await Promise.all([
    preloadQuery(api.tools.listPublic, {}),
    preloadQuery(api.tools.publicStats, {}),
  ]);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-transparent bg-canvas/80 backdrop-blur-md supports-[backdrop-filter]:bg-canvas/70">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Logo />
          <nav aria-label="Sections" className="hidden items-center gap-1 text-sm text-ink-soft md:flex">
            {[
              ["How it works", "#how"],
              ["Trust & safety", "#trust"],
              ["Available tools", "#available"],
            ].map(([label, href]) => (
              <a key={href} href={href} className="rounded-lg px-3 py-2 hover:bg-subtle hover:text-ink">
                {label}
              </a>
            ))}
          </nav>
          <div>
            <Show when="signed-out">
              <SignInButton mode="modal" forceRedirectUrl="/app">
                <button className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink shadow-sm hover:border-line-strong">
                  Sign in
                </button>
              </SignInButton>
            </Show>
            <Show when="signed-in">
              <Link href="/app" className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink shadow-sm hover:border-line-strong">
                Open app →
              </Link>
            </Show>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="bg-dots pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" aria-hidden />
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pb-16 pt-12 md:grid-cols-[1.1fr_1fr] md:pb-24 md:pt-20">
            <div>
              <p className="mb-5 inline-flex animate-fade-up items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-soft shadow-sm">
                <span className="size-1.5 animate-pulse-ring rounded-full bg-brand-500" aria-hidden /> Your neighbourhood tool shed
              </p>
              <h1 className="animate-fade-up font-display text-5xl font-semibold leading-[1.03] tracking-tight text-ink [animation-delay:80ms] md:text-[3.4rem] lg:text-[3.75rem]">
                Borrow what you need.
                <br />
                <span className="bg-gradient-to-r from-brand-600 to-brand-500 bg-clip-text text-transparent">Lend what you don&apos;t.</span>
              </h1>
              <p className="mt-6 max-w-lg animate-fade-up text-lg leading-relaxed text-ink-soft [animation-delay:160ms]">
                That drill you use twice a year could help the family down the street. List your tools, request what you
                need for a few days, and let LendLoop handle approvals and reminders.
              </p>
              <div className="mt-8 flex animate-fade-up flex-wrap items-center gap-3 [animation-delay:240ms]">
                <PrimaryCta signedOut="Sign in to lend or borrow" signedIn="Go to your board" />
                <a href="#available" className="inline-flex h-11 items-center rounded-lg px-3 text-sm font-medium text-ink-soft hover:text-ink">
                  See what&apos;s available
                </a>
              </div>
              <ul className="mt-10 flex animate-fade-up flex-wrap gap-x-6 gap-y-2 text-xs text-ink-muted [animation-delay:320ms]">
                {["Free to use", "No double bookings", "Overdue reminders built in"].map((t) => (
                  <li key={t} className="inline-flex items-center gap-1.5">
                    <Icon d="M5 12l4 4 10-10" className="size-3.5 text-brand-500" /> {t}
                  </li>
                ))}
              </ul>
            </div>
            <HeroPreview />
          </div>
        </section>

        {/* Live stats */}
        <section aria-label="LendLoop in numbers" className="mx-auto -mt-4 max-w-6xl px-6 pb-20">
          <LiveStats preloaded={stats} />
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 border-t border-line bg-surface/60">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <SectionHeading eyebrow="How it works" title="From shed to neighbour in three steps" />
            <ol className="grid gap-5 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="lift relative rounded-2xl border border-line bg-surface p-6 shadow-[var(--shadow-card)]">
                  <span className="absolute right-5 top-4 font-display text-5xl font-semibold text-subtle" aria-hidden>
                    {i + 1}
                  </span>
                  <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-600">
                    <Icon d={step.icon} />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold text-ink">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Trust */}
        <section id="trust" className="scroll-mt-20 bg-brand-700 text-white">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <div className="mb-10 max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-100">Built for trust</p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight md:text-4xl">
                Lending to neighbours should feel safe
              </h2>
              <p className="mt-3 text-brand-100/90">
                LendLoop shares as little as possible, checks every action on the server, and keeps a clear record of
                what happened to each loan.
              </p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {TRUST.map((item) => (
                <li key={item.title} className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.06] p-5 transition-colors hover:bg-white/[0.1]">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-white">
                    <Icon d={item.icon} />
                  </span>
                  <div>
                    <h3 className="font-semibold">{item.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-brand-100/85">{item.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Public list */}
        <section id="available" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <SectionHeading eyebrow="Available in the loop" title="Tools your neighbours are sharing">
              Sign in to see details, availability and to request a tool.
            </SectionHeading>
            <PublicToolList preloaded={tools} />
          </div>
        </section>

        {/* Closing CTA */}
        <section className="px-6 pb-20">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl border border-line bg-surface px-8 py-12 text-center shadow-[var(--shadow-card)] md:py-16">
            <div className="bg-dots pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" aria-hidden />
            <div className="relative">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-ink md:text-4xl">Got a tool gathering dust?</h2>
              <p className="mx-auto mt-3 max-w-md text-ink-soft">Put it in the loop. Your neighbours will thank you, and it&apos;ll come back.</p>
              <div className="mt-7 flex justify-center">
                <PrimaryCta signedOut="Sign in to lend or borrow" signedIn="List a tool" />
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-xs text-ink-muted">
          <div className="flex items-center gap-3">
            <Logo />
            <span>A fictional neighbourhood lending board.</span>
          </div>
          <span>Built with Next.js, Clerk, Convex and n8n.</span>
        </div>
      </footer>
    </div>
  );
}
