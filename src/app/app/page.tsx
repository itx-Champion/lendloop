import type { Metadata } from "next";
import { Suspense } from "react";
import { BrowseTools } from "@/components/app/browse-tools";
import { CardGridSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Browse" };

export default function BrowsePage() {
  return (
    <Suspense fallback={<CardGridSkeleton />}>
      <BrowseTools />
    </Suspense>
  );
}
