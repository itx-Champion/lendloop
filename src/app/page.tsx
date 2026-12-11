import { Show, SignInButton } from "@clerk/nextjs";
import { preloadQuery } from "convex/nextjs";
import Link from "next/link";
import { api } from "../../convex/_generated/api";
import { PublicToolList } from "@/components/landing/public-tool-list";
import { Logo } from "@/components/logo";

// Server-rendered for a fast first paint, then live-updating via Convex.
export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const preloaded = await preloadQuery(api.tools.listPublic, {});

  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <Show when="signed-out">
          <SignInButton mode="modal" forceRedirectUrl="/app">
            <button className="rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:bg-subtle hover:text-ink">
              Sign in
            </button>
          </SignInButton>
        </Show>
        <Show when="signed-in">
          <Link href="/app" className="rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:bg-subtle hover:text-ink">
            Open app →
          </Link>
        </Show>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid max-w-6xl gap-12 px-6 pb-16 pt-10 md:grid-cols-[1.25fr_1fr] md:pt-20">
          <div>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-soft">
              <span className="size-1.5 rounded-full bg-brand-500" aria-hidden /> Your neighbourhood tool shed
            </p>
            <h1 className="font-display text-5xl font-semibold leading-[1.04] tracking-tight text-ink md:text-6xl">
              Borrow what you need.
              <br />
              <span className="text-brand-600">Lend what you don&apos;t.</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink-soft">
              That drill you use twice a year could help the family down the street. List your tools, request what you
              need for a few days, and we&apos;ll handle the reminders.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Show when="signed-out">
                <SignInButton mode="modal" forceRedirectUrl="/app">
                  <button className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand-600 px-5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700">
                    Sign in to lend or borrow
                    <span aria-hidden>→</span>
                  </button>
                </SignInButton>
              </Show>
              <Show when="signed-in">
                <Link
                  href="/app"
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand-600 px-5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700"
                >
                  Go to your board <span aria-hidden>→</span>
                </Link>
              </Show>
              <a href="#available" className="h-11 px-3 text-sm font-medium leading-[2.75rem] text-ink-soft hover:text-ink">
                See what&apos;s available
              </a>
            </div>
          </div>

          <ol className="space-y-3 self-end">
            {[
              ["List a tool", "Name, category, condition and a short note. Takes a minute."],
              ["Request dates", "Neighbours ask to borrow for a date range. You approve or decline."],
              ["Automatic reminders", "Requests and overdue returns trigger notifications, so nobody has to chase."],
            ].map(([title, body], i) => (
              <li key={title} className="flex gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 font-display text-sm font-semibold text-brand-700">
                  {i + 1}
                </span>
                <div>
                  <h2 className="font-medium text-ink">{title}</h2>
                  <p className="mt-0.5 text-sm text-ink-soft">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="available" className="border-t border-line bg-surface/50">
          <div className="mx-auto max-w-6xl px-6 py-14">
            <div className="mb-6 flex items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight">Available in the loop</h2>
                <p className="mt-1 text-sm text-ink-soft">Sign in to see details and request a tool.</p>
              </div>
            </div>
            <PublicToolList preloaded={preloaded} />
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-6 text-xs text-ink-muted">
          <span>© LendLoop, a fictional neighbourhood lending board.</span>
          <span>Built with Next.js, Clerk, Convex and n8n.</span>
        </div>
      </footer>
    </div>
  );
}
