import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

/**
 * Housekeeping only. The overdue-reminder schedule lives in n8n (per the
 * brief); these jobs keep the outbox healthy and small.
 */
const crons = cronJobs();

crons.interval("re-drive stuck webhook deliveries", { minutes: 10 }, internal.automation.sweepStuckOutbox, {});
crons.daily("prune delivered outbox rows", { hourUTC: 3, minuteUTC: 15 }, internal.automation.pruneOutbox, {});

export default crons;
