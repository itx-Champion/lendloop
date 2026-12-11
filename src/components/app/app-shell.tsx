"use client";

import { UserButton } from "@clerk/nextjs";
import { AuthLoading, Authenticated, useConvexAuth, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { api } from "../../../convex/_generated/api";
import { Logo } from "@/components/logo";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/components/ui/cn";
import { Spinner } from "@/components/ui/spinner";

/** Creates/refreshes the Convex profile row once Convex has validated the token. */
function useProfileSync() {
  const { isAuthenticated } = useConvexAuth();
  const sync = useMutation(api.users.syncProfile);
  useEffect(() => {
    if (isAuthenticated) void sync();
  }, [isAuthenticated, sync]);
}

export function AppShell({ children }: { children: ReactNode }) {
  useProfileSync();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Logo href="/app" />
          <Authenticated>
            <div className="hidden md:block">
              <Nav />
            </div>
          </Authenticated>
          <div className="ml-auto flex items-center gap-3">
            <Authenticated>
              <RoleBadge />
            </Authenticated>
            <UserButton />
          </div>
        </div>
        <Authenticated>
          <div className="border-t border-line md:hidden">
            <div className="mx-auto max-w-6xl px-3">
              <Nav compact />
            </div>
          </div>
        </Authenticated>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <AuthLoading>
          <div className="grid place-items-center py-24 text-ink-muted">
            <Spinner className="size-6" />
          </div>
        </AuthLoading>
        <Authenticated>{children}</Authenticated>
      </main>
    </div>
  );
}

function RoleBadge() {
  const me = useQuery(api.users.me);
  if (!me) return null;
  return (
    <div className="hidden items-center gap-2 sm:flex">
      {me.trustedLender && <Badge tone="brand">★ Trusted Lender</Badge>}
      {me.role === "admin" && <Badge tone="blue">Admin</Badge>}
    </div>
  );
}

function Nav({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();
  const me = useQuery(api.users.me);
  const counts = useQuery(api.loans.counts);

  const items: Array<{ href: string; label: string; count?: number; alert?: boolean }> = [
    { href: "/app", label: "Browse" },
    { href: "/app/listings", label: "My listings" },
    { href: "/app/requests", label: "My requests", count: counts?.overdueToReturn, alert: true },
    { href: "/app/incoming", label: "Incoming", count: counts?.incomingPending },
  ];
  if (me?.role === "admin") items.push({ href: "/app/admin", label: "Admin" });

  return (
    <nav aria-label={compact ? "Main (mobile)" : "Main"} className={cn("-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]", compact ? "h-12" : "h-16")}>
      {items.map((item) => {
        const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors",
              active ? "border-brand-600 text-ink" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {item.label}
            {!!item.count && (
              <span
                className={cn(
                  "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-semibold",
                  item.alert ? "bg-red-600 text-white" : "bg-accent text-ink",
                )}
              >
                {item.count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
