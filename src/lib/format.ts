import { format, formatDistanceToNowStrict, parseISO } from "date-fns";

export function formatDay(iso: string): string {
  return format(parseISO(iso), "EEE d MMM");
}

export function formatRange(start: string, end: string): string {
  if (start === end) return formatDay(start);
  const s = parseISO(start);
  const e = parseISO(end);
  return s.getMonth() === e.getMonth()
    ? `${format(s, "d")}–${format(e, "d MMM")}`
    : `${format(s, "d MMM")} – ${format(e, "d MMM")}`;
}

export function timeAgo(ms: number): string {
  return `${formatDistanceToNowStrict(ms)} ago`;
}

/** Today's date in UTC as YYYY-MM-DD (matches the server's day boundary). */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
