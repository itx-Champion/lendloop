import { v, type Infer } from "convex/values";

/**
 * Single source of truth for domain enums. Imported by the schema, the
 * Convex functions and (type-only) by the UI, so a new category is a one-line
 * change.
 */
export const TOOL_CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "ladders",
  "other",
] as const;

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  ladders: "Ladders",
  other: "Other",
};

export const TOOL_CONDITIONS = ["like_new", "good", "fair", "worn"] as const;

export const CONDITION_LABELS: Record<ToolCondition, string> = {
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  worn: "Well used",
};

export const toolCategory = v.union(
  ...TOOL_CATEGORIES.map((c) => v.literal(c)),
);
export const toolCondition = v.union(
  ...TOOL_CONDITIONS.map((c) => v.literal(c)),
);
export type ToolCategory = (typeof TOOL_CATEGORIES)[number];
export type ToolCondition = (typeof TOOL_CONDITIONS)[number];

export const role = v.union(v.literal("admin"), v.literal("user"));
export type Role = Infer<typeof role>;

/**
 * Loan lifecycle:
 *
 *   requested ──approve──▶ approved ──markReturned──▶ returned
 *       │                     │
 *       ├──decline──▶ declined │
 *       └──cancel───▶ cancelled◀┘ (borrower, before the start date)
 */
export const loanStatus = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);
export type LoanStatus = Infer<typeof loanStatus>;

export const loanEventType = v.union(
  v.literal("loan.requested"),
  v.literal("loan.approved"),
  v.literal("loan.declined"),
  v.literal("loan.cancelled"),
  v.literal("loan.returned"),
);
export type LoanEventType = Infer<typeof loanEventType>;

export const outboxStatus = v.union(
  v.literal("pending"),
  v.literal("delivered"),
  v.literal("retrying"),
  v.literal("dead"),
  v.literal("skipped"),
);

export const automationKind = v.union(
  v.literal("request_notification"),
  v.literal("overdue_reminder"),
  v.literal("workflow_error"),
);
export const automationOutcome = v.union(
  v.literal("sent"),
  v.literal("failed"),
);
export type AutomationKind = Infer<typeof automationKind>;

/** Limits enforced server-side (the UI mirrors them for nicer errors). */
export const LIMITS = {
  toolName: { min: 2, max: 60 },
  description: { max: 280 },
  message: { max: 280 },
  maxLoanDays: 30,
  maxAdvanceDays: 90,
  maxOpenRequestsPerUser: 20,
} as const;
