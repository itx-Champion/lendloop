import type { Tone } from "@/components/ui/badge";
import type { LoanStatus } from "../../convex/lib/domain";

export { CATEGORY_LABELS, CONDITION_LABELS, TOOL_CATEGORIES, TOOL_CONDITIONS } from "../../convex/lib/domain";
export type { ToolCategory, ToolCondition } from "../../convex/lib/domain";

export const LOAN_STATUS: Record<LoanStatus, { label: string; tone: Tone }> = {
  requested: { label: "Pending", tone: "amber" },
  approved: { label: "Approved", tone: "brand" },
  declined: { label: "Declined", tone: "muted" },
  cancelled: { label: "Cancelled", tone: "muted" },
  returned: { label: "Returned", tone: "neutral" },
};

export const ACTIVITY_LABEL = {
  request_notification: "Notification sent",
  overdue_reminder: "Overdue reminder sent",
  workflow_error: "Automation error",
} as const;

