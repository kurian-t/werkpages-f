import { useCallback, useEffect, useState } from "react";
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { toast } from "sonner";
import {
  GROWTH_RANGES, GROWTH_SERIES, GROWTH_WINDOWS, GrowthRangeKey, GrowthResponse,
  describeTrend, fetchGrowth, formatBucket, formatBucketLong, perDay, trend,
} from "@/lib/growth";

/**
 * Contributions over time, for the admin panel. ADMIN ONLY.
 *
 * <b>One axis, three lines, same unit.</b> Managers added, manager ratings and company reviews are
 * all "things people created in this period", so they share a scale and are directly comparable. A
 * second y-axis would let any two of them be drawn as crossing or diverging purely by choosing the
 * scales, which is the most reliable way to make a chart lie.
 *
 * <b>Counts per bucket, never a running total.</b> A cumulative line only ever rises, so it cannot
 * show a slowdown - and a slowdown is the entire question this panel is here to answer.
 *
 * <b>Colour is the identity of a line and nothing else.</b> The three hues are categorical slots
 * 1 to 3, validated for colour-blind separation against both the light and the dark surface. Two
 * of the light-mode hues sit under 3:1 contrast on white, so the table view below the chart is not
 * a nicety: it is how every value stays readable without relying on the colour at all.
 */

/*
  THE PALETTE LIVES IN CSS, NOT IN THE COMPONENT.

  Dark mode is a SELECTED set of steps for the dark surface, not the light hues flipped or dimmed:
  the same eight-hue ramp re-stepped so the lines keep their identity and still clear contrast
  against near-black. Tailwind here is darkMode: "class", so the .dark ancestor is what swaps them,
  and recharts reads the variables straight off the SVG.
*/
const PALETTE = `
.wp-growth {
  --wp-series-1: #257de0;
  --wp-series-2: #f47230;
  --wp-series-3: #00b894;
  --wp-grid:     #e5e7eb;
  --wp-axis:     #6b7280;
}
.dark .wp-growth {
  --wp-series-1: #338ced;
  --wp-series-2: #e76624;
  --wp-series-3: #00a888;
  --wp-grid:     #2f2f2f;
  --wp-axis:     #9c9c9c;
}
`;

const seriesColor = (slot: 1 | 2 | 3) => `var(--wp-series-${slot})`;

/** One decimal, because a per-day rate at these volumes is usually under ten. */
const rate = (value: number) => value.toFixed(1);

export function GrowthChart() {
  const [range, setRange] = useState<GrowthRangeKey>("month");
  const [data, setData] = useState<GrowthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showTable, setShowTable] = useState(false);

  const load = useCallback((which: GrowthRangeKey) => {
    setLoading(true);
    fetchGrowth(which)
      .then(setData)
      .catch(() => { setData(null); toast.error("Could not load the growth figures"); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(range); }, [range, load]);

  const unit = data?.bucket ?? "day";
  const rows = (data?.points ?? []).map(point => ({ ...point, label: formatBucket(point.bucket, unit) }));
  /* Seven or thirteen points have room for a marker each; thirty do not, and crowd into a bead chain. */
  const markers = rows.length <= 13;

  return (
    <div className="wp-growth space-y-6" data-testid="growth-panel">
      <style>{PALETTE}</style>

      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {/* Titled with what it shows, not with a conclusion about it. */}
            <h2 className="text-lg font-semibold text-foreground">Contributions over time</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Managers people added, ratings written about them, and company reviews. Counted the
              same way the tiles at the top of this page count them, so imported profiles, platform
              examples, held ratings and withdrawn ratings are all excluded.
            </p>
          </div>

          {/* Filters in one row, above the chart. */}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1" role="group" aria-label="Time range">
            {GROWTH_RANGES.map(r => (
              <button
                key={r.key}
                type="button"
                onClick={() => setRange(r.key)}
                aria-pressed={range === r.key}
                data-testid={`growth-range-${r.key}`}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  range === r.key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/*
        THE LEGEND IS WRITTEN HERE RATHER THAN LEFT TO RECHARTS, because recharts paints its legend
        text in the series colour. Text wears text tokens; the swatch beside it carries the
        identity. Two of the three light-mode hues are under 3:1 on white, so coloured words would
        be the least readable thing on the page.
      */}
      <div className="flex flex-wrap items-center gap-4" data-testid="growth-legend">
        {GROWTH_SERIES.map(s => (
          <span key={s.key} className="flex items-center gap-2 text-xs text-foreground">
            <span
              aria-hidden="true"
              className="h-0.5 w-5 rounded-full"
              style={{ backgroundColor: seriesColor(s.slot) }}
            />
            {s.label}
          </span>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        {loading && <p className="py-16 text-center text-sm text-muted-foreground">Loading…</p>}
        {!loading && rows.length === 0 && (
          <p className="py-16 text-center text-sm text-muted-foreground">Nothing to chart yet.</p>
        )}
        {!loading && rows.length > 0 && (
          /* Height includes the x-axis band, so the labels are never cropped into a nested scroll. */
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
              {/* Solid hairlines, one shade off the surface. Dashes read as a threshold. */}
              <CartesianGrid vertical={false} stroke="var(--wp-grid)" strokeDasharray="0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "var(--wp-axis)" }}
                tickLine={false}
                axisLine={{ stroke: "var(--wp-grid)" }}
                interval="preserveStartEnd"
                minTickGap={16}
              />
              <YAxis
                allowDecimals={false}
                width={36}
                tick={{ fontSize: 11, fill: "var(--wp-axis)" }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ stroke: "var(--wp-axis)", strokeWidth: 1 }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload as (typeof rows)[number];
                  return (
                    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md">
                      <p className="font-semibold text-foreground">{formatBucketLong(point.bucket, unit)}</p>
                      {point.partial && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">Still in progress</p>
                      )}
                      <div className="mt-1.5 space-y-1">
                        {GROWTH_SERIES.map(s => (
                          <p key={s.key} className="flex items-center gap-2 text-foreground">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: seriesColor(s.slot) }}
                            />
                            <span className="text-muted-foreground">{s.label}</span>
                            <span className="ml-auto font-semibold tabular-nums">{point[s.key]}</span>
                          </p>
                        ))}
                      </div>
                      <span className="sr-only">{label}</span>
                    </div>
                  );
                }}
              />
              {GROWTH_SERIES.map(s => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={seriesColor(s.slot)}
                  strokeWidth={2}
                  dot={markers ? { r: 4, strokeWidth: 0, fill: seriesColor(s.slot) } : false}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--background)" }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}

        {/* The caveat belongs on the chart, not in a note somewhere else. */}
        {!loading && rows.length > 0 && (
          <p className="mt-3 text-[11px] text-muted-foreground">
            The final point is the period in progress and is still filling, so it is expected to sit
            below the ones before it. Buckets are {unit === "day" ? "days" : unit === "week" ? "weeks" : "calendar months"}.
          </p>
        )}
      </div>

      {/*
        AVERAGES, AND THE PERIOD BEFORE EACH ONE.

        A rate on its own does not answer "are we growing". Three per day is good or bad entirely
        according to what last month did, so every figure is shown against the equally long window
        that preceded it, and the word under it is the reading.

        These do not change when the chart's range changes: they are three fixed windows, so
        switching the chart between a week and a year must not move the numbers underneath it.
      */}
      {data && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="growth-averages">
          {GROWTH_WINDOWS.map(w => {
            const window = data.averages[w.key];
            if (!window) return null;
            return (
              <div key={w.key} className="rounded-xl border border-border bg-card p-4" data-testid={`growth-average-${w.key}`}>
                <p className="text-xs font-semibold text-foreground">{w.label}</p>
                <p className="text-[11px] text-muted-foreground">per day, against the {window.days} days before</p>
                <div className="mt-3 space-y-3">
                  {GROWTH_SERIES.map(s => {
                    const pair = window[s.key];
                    const direction = trend(pair);
                    return (
                      /*
                        TWO LINES, because one did not fit. Swatch, name, rate and comparison on a
                        single row inside a third of a card truncated "Manager ratings" to
                        "Manager..." and wrapped "none in the period before" onto two lines anyway.
                        A chart whose own key is unreadable is worse than no key.
                      */
                      <div key={s.key}>
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-0.5 w-4 shrink-0 rounded-full"
                            style={{ backgroundColor: seriesColor(s.slot) }}
                          />
                          <span className="text-xs text-muted-foreground">{s.label}</span>
                        </div>
                        <div className="mt-0.5 flex items-baseline justify-between gap-2 pl-6">
                          <span className="text-sm font-semibold tabular-nums text-foreground">
                            {rate(perDay(pair.current, window.days))}
                            <span className="ml-1 text-[11px] font-normal text-muted-foreground">/ day</span>
                          </span>
                          {/*
                            The word, not only an arrow: direction must not be carried by a glyph or
                            a colour alone. "holding" is a real answer and is said as one.
                          */}
                          <span
                            data-testid={`growth-trend-${w.key}-${s.key}`}
                            className={`text-right text-[11px] ${
                              direction === "growing" ? "text-emerald-600 dark:text-emerald-400"
                              : direction === "shrinking" ? "text-red-600 dark:text-red-400"
                              : "text-muted-foreground"
                            }`}
                          >
                            {direction === "growing" ? "▲ " : direction === "shrinking" ? "▼ " : ""}
                            {describeTrend(pair)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/*
        THE TABLE IS REQUIRED, not an extra.

        Orange and aqua both sit under 3:1 against a white surface, so on the light theme the lines
        are legible as shapes and marginal as colours. Every value therefore has to be reachable
        without reading a colour at all, and a tooltip does not count: it cannot be read by someone
        scanning, printed, or copied into anything.
      */}
      {data && rows.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowTable(v => !v)}
            data-testid="growth-table-toggle"
            className="text-xs font-medium text-primary underline-offset-2 hover:underline"
          >
            {showTable ? "Hide the numbers" : "Show the numbers"}
          </button>
          {showTable && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-sm" data-testid="growth-table">
                <caption className="sr-only">Contributions per {unit}</caption>
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th scope="col" className="px-4 py-2 font-medium">Period</th>
                    {GROWTH_SERIES.map(s => (
                      <th key={s.key} scope="col" className="px-4 py-2 text-right font-medium">{s.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(point => (
                    <tr key={point.bucket} className="border-b border-border/50 last:border-0">
                      <th scope="row" className="px-4 py-1.5 text-left font-normal text-foreground">
                        {formatBucketLong(point.bucket, unit)}
                        {point.partial && (
                          <span className="ml-2 text-[11px] text-muted-foreground">(in progress)</span>
                        )}
                      </th>
                      {GROWTH_SERIES.map(s => (
                        <td key={s.key} className="px-4 py-1.5 text-right tabular-nums text-foreground">
                          {point[s.key]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
