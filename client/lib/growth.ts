import axios from "axios";
import API_BASE from "@/lib/api";

/**
 * The admin growth figures: how much is being contributed, over time.
 *
 * ADMIN ONLY. Every function here talks to /api/admin/growth, which resolves the caller to an
 * admin in AdminService before it reads a row. Nothing in this module is, or may become, a public
 * surface: how fast the product is being contributed to is a business figure.
 *
 * The maths lives here rather than in the component so it can be tested without a browser. What
 * the chart draws is the server's counts untouched; what these functions compute is the reading
 * of them - a per-day rate, and whether that rate is up, down or level against the window before.
 */

export type GrowthRangeKey = "week" | "month" | "quarter" | "year";
export type GrowthWindowKey = "week" | "month" | "quarter";
/** The three lines, and the three columns of the table view. */
export type GrowthSeriesKey = "managers" | "managerReviews" | "companyReviews";

export const GROWTH_RANGES: { key: GrowthRangeKey; label: string }[] = [
  { key: "week",    label: "Week" },
  { key: "month",   label: "Month" },
  { key: "quarter", label: "3 months" },
  { key: "year",    label: "Year" },
];

export const GROWTH_SERIES: { key: GrowthSeriesKey; label: string; slot: 1 | 2 | 3 }[] = [
  { key: "managers",       label: "Managers added",   slot: 1 },
  { key: "managerReviews", label: "Manager ratings",  slot: 2 },
  { key: "companyReviews", label: "Company reviews",  slot: 3 },
];

export const GROWTH_WINDOWS: { key: GrowthWindowKey; label: string }[] = [
  { key: "week",    label: "Last 7 days" },
  { key: "month",   label: "Last 30 days" },
  { key: "quarter", label: "Last 90 days" },
];

export type GrowthPoint = {
  bucket: string;
  /** True for the current bucket only: it is still filling and is not a finished period. */
  partial: boolean;
} & Record<GrowthSeriesKey, number>;

export type GrowthPair = { current: number; previous: number };

export type GrowthWindow = { days: number } & Record<GrowthSeriesKey, GrowthPair>;

export type GrowthResponse = {
  range: GrowthRangeKey;
  bucket: "day" | "week" | "month";
  points: GrowthPoint[];
  averages: Record<GrowthWindowKey, GrowthWindow>;
};

export async function fetchGrowth(range: GrowthRangeKey): Promise<GrowthResponse> {
  const res = await axios.get(`${API_BASE}/api/admin/growth`, { params: { range } });
  return res.data as GrowthResponse;
}

/** Contributions per day across a window. Rate, not total, so windows of different length compare. */
export function perDay(total: number, days: number): number {
  if (days <= 0) return 0;
  return total / days;
}

export type Trend = "growing" | "shrinking" | "holding" | "new" | "none";

/**
 * Up, down or level against the window before this one.
 *
 * FIVE PER CENT IS THE DEAD BAND, and it is there deliberately. At these volumes a single extra
 * rating moves a weekly figure by several per cent, so a strict comparison would report "growing"
 * and "shrinking" on alternate days and mean nothing. A reading has to clear ordinary noise
 * before it is allowed to say anything.
 *
 * The two edges are named rather than folded into a percentage: from zero there is no percentage
 * to compute, and nothing on either side is not a trend.
 */
export function trend({ current, previous }: GrowthPair): Trend {
  if (current === 0 && previous === 0) return "none";
  if (previous === 0) return "new";
  const change = (current - previous) / previous;
  if (change > 0.05) return "growing";
  if (change < -0.05) return "shrinking";
  return "holding";
}

/** The change against the previous window, as a fraction. Null when there is nothing to divide by. */
export function changeFraction({ current, previous }: GrowthPair): number | null {
  if (previous === 0) return null;
  return (current - previous) / previous;
}

export function describeTrend(pair: GrowthPair): string {
  const fraction = changeFraction(pair);
  switch (trend(pair)) {
    case "none":      return "nothing in either period";
    case "new":       return "none in the period before";
    case "holding":   return "holding";
    default:          return `${fraction! > 0 ? "+" : ""}${Math.round(fraction! * 100)}%`;
  }
}

/**
 * A bucket's axis label.
 *
 * Deliberately short: the x-axis of a 30 point chart has room for a date and nothing else, and a
 * year spelled out collides with its neighbour at every width. The tooltip and the table view
 * carry the full date, so nothing is only available here.
 */
export function formatBucket(bucket: string, unit: GrowthResponse["bucket"]): string {
  const date = new Date(`${bucket}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return bucket;
  const opts: Intl.DateTimeFormatOptions =
    unit === "month" ? { month: "short", year: "2-digit", timeZone: "UTC" }
                     : { month: "short", day: "numeric", timeZone: "UTC" };
  return new Intl.DateTimeFormat("en-GB", opts).format(date);
}

/** The full date, for the tooltip and the table. */
export function formatBucketLong(bucket: string, unit: GrowthResponse["bucket"]): string {
  const date = new Date(`${bucket}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return bucket;
  const label = new Intl.DateTimeFormat("en-GB",
    unit === "month" ? { month: "long", year: "numeric", timeZone: "UTC" }
                     : { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
  return unit === "week" ? `Week of ${label}` : label;
}
