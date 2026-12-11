"use client";

import { useQuery } from "convex/react";
import { format, parseISO } from "date-fns";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { Skeleton } from "@/components/ui/skeleton";

/*
 * Stacked columns: automation outcomes per day, last 7 days.
 * Colours come from theme tokens --color-series-sent / --color-series-failed,
 * validated as a pair for colour-vision deficiency (protan ΔE 10.5). Identity
 * is also carried by the legend, the tooltip and a table view, never colour alone.
 */
const SERIES = [
  { key: "sent", label: "Sent", color: "var(--color-series-sent)" },
  { key: "failed", label: "Failed", color: "var(--color-series-failed)" },
] as const;

const W = 640;
const H = 220;
const PAD = { top: 22, right: 8, bottom: 28, left: 32 };
const GAP = 2; // surface gap between stacked segments
const RADIUS = 4;

function niceMax(n: number): number {
  if (n <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= n) return m * step;
  return 10 * step;
}

/** Column path with only the data end (top) rounded, anchored flat on the baseline. */
function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export function AutomationChart() {
  const days = useQuery(api.automation.dailyStats);
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  if (!days) return <Skeleton className="h-[300px]" />;

  const totals = days.reduce((acc, d) => ({ sent: acc.sent + d.sent, failed: acc.failed + d.failed }), { sent: 0, failed: 0 });
  const all = totals.sent + totals.failed;
  const rate = all === 0 ? null : Math.round((totals.sent / all) * 100);
  const max = niceMax(Math.max(...days.map((d) => d.sent + d.failed), 0));
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max].filter((t) => Number.isInteger(t));

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / days.length;
  const barW = Math.min(44, slot * 0.56);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const hovered = active === null ? null : days[active];

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-medium text-ink">Automation outcomes · last 7 days</h2>
          <p className="mt-0.5 text-sm text-ink-soft">
            {all === 0 ? (
              "No n8n write-backs in this period."
            ) : (
              <>
                <span className="font-medium tabular-nums text-ink">{all}</span> write-backs ·{" "}
                <span className="font-medium tabular-nums text-ink">{rate}%</span> succeeded
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <ul className="flex items-center gap-3 text-xs text-ink-soft" aria-label="Legend">
            {SERIES.map((s) => (
              <li key={s.key} className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px]" style={{ background: s.color }} aria-hidden />
                {s.label}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setAsTable((v) => !v)}
            className="rounded-md px-2 py-1 text-xs font-medium text-ink-soft ring-1 ring-line hover:bg-subtle hover:text-ink"
            aria-pressed={asTable}
          >
            {asTable ? "Show chart" : "View as table"}
          </button>
        </div>
      </div>

      {asTable ? (
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Automation outcomes per day, last 7 days</caption>
          <thead className="border-b border-line text-xs uppercase tracking-wider text-ink-muted">
            <tr>
              <th scope="col" className="py-2 font-semibold">Day</th>
              <th scope="col" className="py-2 text-right font-semibold">Sent</th>
              <th scope="col" className="py-2 text-right font-semibold">Failed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line tabular-nums">
            {days.map((d) => (
              <tr key={d.date}>
                <th scope="row" className="py-2 font-normal text-ink-soft">{format(parseISO(d.date), "EEE d MMM")}</th>
                <td className="py-2 text-right">{d.sent}</td>
                <td className="py-2 text-right">{d.failed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-auto w-full overflow-visible"
            role="img"
            aria-label={`Stacked columns of sent and failed automations per day. ${totals.sent} sent and ${totals.failed} failed in the last 7 days.`}
            onMouseLeave={() => setActive(null)}
          >
            {/* Recessive grid + axis */}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--color-line-strong)" : "var(--color-line)"} strokeDasharray={t === 0 ? undefined : "2 4"} />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-muted text-[11px] tabular-nums">
                  {t}
                </text>
              </g>
            ))}

            {days.map((d, i) => {
              const cx = PAD.left + slot * i + slot / 2;
              const x = cx - barW / 2;
              const total = d.sent + d.failed;
              const sentH = (d.sent / max) * plotH;
              const failedH = (d.failed / max) * plotH;
              const base = PAD.top + plotH;
              const dim = active !== null && active !== i;
              return (
                <g key={d.date} className={cn("transition-opacity", dim && "opacity-40")}>
                  {d.sent > 0 && (
                    <path
                      d={d.failed > 0 ? `M${x},${base}V${base - sentH}H${x + barW}V${base}Z` : topRounded(x, base - sentH, barW, sentH, RADIUS)}
                      fill={SERIES[0].color}
                    />
                  )}
                  {d.failed > 0 && (
                    <path
                      d={topRounded(x, base - sentH - failedH, barW, Math.max(failedH - (d.sent > 0 ? GAP : 0), 1), RADIUS)}
                      fill={SERIES[1].color}
                    />
                  )}
                  {total > 0 && (
                    <text x={cx} y={y(total) - 6} textAnchor="middle" className="fill-ink-soft text-[11px] font-medium tabular-nums">
                      {total}
                    </text>
                  )}
                  <text x={cx} y={H - 8} textAnchor="middle" className={cn("text-[11px]", i === days.length - 1 ? "fill-ink font-medium" : "fill-ink-muted")}>
                    {i === days.length - 1 ? "Today" : format(parseISO(d.date), "EEE")}
                  </text>
                  {/* Hit target: the whole column slot, bigger than the mark. */}
                  <rect
                    x={PAD.left + slot * i}
                    y={PAD.top}
                    width={slot}
                    height={plotH}
                    fill="transparent"
                    tabIndex={0}
                    role="button"
                    aria-label={`${format(parseISO(d.date), "EEEE d MMMM")}: ${d.sent} sent, ${d.failed} failed`}
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    className="cursor-default outline-none"
                  />
                </g>
              );
            })}
          </svg>

          {hovered && active !== null && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 w-40 -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-[var(--shadow-pop)]"
              style={{ left: `${((PAD.left + slot * active + slot / 2) / W) * 100}%` }}
            >
              <p className="mb-1.5 font-medium text-ink">{format(parseISO(hovered.date), "EEE d MMM")}</p>
              {SERIES.map((s) => (
                <p key={s.key} className="flex items-center justify-between gap-3 text-ink-soft">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-[2px]" style={{ background: s.color }} aria-hidden />
                    {s.label}
                  </span>
                  <span className="font-medium tabular-nums text-ink">{hovered[s.key]}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
