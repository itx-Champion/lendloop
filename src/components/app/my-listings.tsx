"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { ConfirmDialog } from "./confirm-dialog";
import { ListingDialog, type ListingDraft } from "./listing-dialog";
import { PageHeader } from "./page-header";
import { CategoryIcon } from "@/components/ui/category-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { CardGridSkeleton } from "@/components/ui/skeleton";
import { formatDay, timeAgo } from "@/lib/format";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/labels";
import { useAction } from "@/lib/use-action";

type Listing = FunctionReturnType<typeof api.tools.myListings>[number];

export function MyListings() {
  const listings = useQuery(api.tools.myListings);
  const [editing, setEditing] = useState<ListingDraft | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState<Listing | null>(null);
  const remove = useMutation(api.tools.remove);
  const del = useAction(remove, "Listing deleted.");

  const openNew = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  return (
    <>
      <PageHeader
        title="My listings"
        description="Tools you're lending to the neighbourhood."
        actions={<Button onClick={openNew}>+ List a tool</Button>}
      />

      {listings === undefined ? (
        <CardGridSkeleton count={3} />
      ) : listings.length === 0 ? (
        <EmptyState icon="box"
          title="You haven't listed anything yet"
          body="Got a ladder, a drill or a tent you rarely use? Share it and help someone nearby."
          action={<Button onClick={openNew}>List your first tool</Button>}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((l) => (
            <li key={l._id}>
              <Card className="flex h-full flex-col p-5">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <CategoryIcon category={l.category} />
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {l.pendingRequests > 0 && (
                      <Link href="/app/incoming">
                        <Badge tone="amber">
                          {l.pendingRequests} request{l.pendingRequests > 1 ? "s" : ""}
                        </Badge>
                      </Link>
                    )}
                    {l.availability.state === "on_loan" ? (
                      <Badge tone="amber" dot>
                        Out until {formatDay(l.availability.until)}
                      </Badge>
                    ) : (
                      <Badge tone="brand" dot>
                        Available
                      </Badge>
                    )}
                  </div>
                </div>
                <h3 className="font-medium text-ink">{l.name}</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {CATEGORY_LABELS[l.category]} · {CONDITION_LABELS[l.condition]} · updated {timeAgo(l.updatedAt)}
                </p>
                {l.description && <p className="mt-3 line-clamp-3 text-sm text-ink-soft">{l.description}</p>}
                <div className="min-h-5 flex-1" />
                <div className="flex gap-2 border-t border-line pt-4">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setEditing(l);
                      setDialogOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => setDeleting(l)}>
                    Delete
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ListingDialog open={dialogOpen} initial={editing} onClose={() => setDialogOpen(false)} />
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete “${deleting?.name ?? ""}”?`}
        body={
          <>
            It disappears from the board. Pending requests are declined and future bookings cancelled, and those
            borrowers are notified. A loan that is already in progress stays open until you mark it returned.
          </>
        }
        confirmLabel="Delete listing"
        pending={del.pending}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting && (await del.run({ toolId: deleting._id }))) setDeleting(null);
        }}
      />
    </>
  );
}
