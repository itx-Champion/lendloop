import type { Metadata } from "next";
import { ToolDetail } from "@/components/app/tool-detail";

export const metadata: Metadata = { title: "Tool" };

export default async function ToolPage({ params }: { params: Promise<{ toolId: string }> }) {
  const { toolId } = await params;
  return <ToolDetail toolId={toolId} />;
}
