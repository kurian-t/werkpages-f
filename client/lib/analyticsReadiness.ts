import axios from "axios";
import API_BASE from "@/lib/api";

/**
 * The admin Analytics Readiness figures: whether the platform holds enough genuine employee
 * feedback to support a commercial analytics product.
 *
 * ADMIN ONLY. Every function here talks to /api/admin/analytics-readiness, which resolves the
 * caller to an admin before it reads a row. Nothing in this module is, or may become, a public
 * surface: how saleable the corpus is, and which cohorts carry how much, is a business figure and
 * would be a disclosure surface besides.
 *
 * The maths lives here rather than in the component so it can be tested without a browser. The
 * server owns every count and every verdict; what these functions do is read them - turn a
 * numerator and a denominator into a percentage, a contributor range into a sentence, a tally into
 * a label.
 *
 * <b>Nothing here invents a figure.</b> If a value is absent the helpers say so rather than
 * substituting a zero, because an absent contributor count means "withheld by policy" and a zero
 * would be a false fact about the cohort.
 */

// ── the shapes the server sends ──────────────────────────────────────────────

/** The cohort kinds. The server validates against the same closed list. */
export const DIMENSIONS = [
  { key: "industry",    label: "Industries" },
  { key: "company",     label: "Companies" },
  { key: "country",     label: "Countries" },
  { key: "role_family", label: "Job families" },
  { key: "seniority",   label: "Seniority" },
] as const;

export type DimensionKey = (typeof DIMENSIONS)[number]["key"];

/** A numerator with the denominator it rests on. Never a bare percentage. */
export interface Coverage {
  covered: number;
  total: number;
}

/**
 * A contributor figure, always a range.
 *
 * The true number is at least `known` and at most `atMost`. Nothing narrows it further without
 * reconstructing who wrote the unattributed ratings, which account erasure exists to prevent.
 */
export interface ContributorRange {
  known: number;
  atMost: number;
  unattributed: number;
  breakdown?: { anonymous: number; erased: number; unlinked: number };
  note?: string;
}

export interface CriterionResult {
  id: number;
  metric: string;
  label: string;
  comparison: "at_least" | "at_most";
  threshold: number | null;
  absoluteAllowance: number | null;
  actual: number | null;
  actualCount: number | null;
  status: "met" | "not_met" | "indeterminate";
  note: string | null;
  rationale: string;
}

export interface Verdict {
  productLine: string;
  met: number;
  notMet: number;
  indeterminate: number;
  total: number;
  status: "ready" | "ready_with_gaps" | "developing" | "insufficient";
  criteria: CriterionResult[];
}

export interface Cohort {
  /** The stable identifier. For a company cohort this is the row id, not a name. */
  key: string;
  /**
   * The name to SHOW.
   *
   * For every dimension but company it equals the key. A company cohort has to be keyed by its row
   * id, because the benchmark and the privacy verdict are recorded against the id, so the server
   * sends the employer's name separately rather than making the dashboard a column of numbers.
   * Optional so an older response still renders: fall back to the key, never to blank.
   */
  label?: string;
  eligibleRatings: number;
  contributors: ContributorRange;
  ratedManagers: number;
  distinctCompanies: number;
  unattributableRatings: number;
  recentRatings90d: number;
  monthsWithContributions: number;
  monthsWithContributions12m: number;
  earliestRatingAt: string | null;
  latestRatingAt: string | null;
  historicalDepthDays: number | null;
  belowMinimumCohort: boolean;
  averagesWithheld: boolean;
  averagesWithheldReason?: string;
  categoryAverages: Record<string, number | null> | null;
  concentration: {
    assessable: boolean;
    attributionCoverage: number;
    attributionCoverageFloor: number;
    attributedRatings: number;
    eligibleRatings: number;
    largestContributorRatings: number | null;
    largestContributorShare: number | null;
    largestCompanyRatings: number | null;
    largestCompanyShare: number | null;
    reason: string | null;
  };
  coverage: Record<string, Coverage>;
  scoreDistribution: Record<string, number>;
  privacyStatus: string;
  verdicts: Record<string, Verdict>;
}

/** A narrowing of every cohort to one cohort of another kind. */
export interface CohortFilter {
  dimension: DimensionKey;
  key: string;
}

export interface DimensionResponse {
  dimension: DimensionKey;
  label: string;
  total: number;
  limit: number;
  offset: number;
  productLines: string[];
  /** Echoed by the server, so the table states what it is showing rather than assuming. */
  filter?: (CohortFilter & { label: string }) | null;
  cohorts: Cohort[];
}

export interface ProductLine {
  key: string;
  label: string;
  dimensionTypes: string[];
  buyerCategories: string;
  rationale: string;
  enabled: boolean;
  criteriaCount: number;
  demandNote: string;
}

export interface OverviewResponse {
  totals: {
    eligibleManagerRatings: number;
    contributors: ContributorRange;
    ratedManagers: number;
    ratedContributedManagers: number;
    liveManagers: number;
    contributedManagers: number;
    importedManagers: number;
    workplaceRatings: number;
    workplaceContributors: { known: number; unattributed: number };
    interviewRatings: number;
    interviewContributors: { known: number; unattributed: number };
    recentRatings90d: number;
    unattributableRatings: number;
  };
  coverage: Record<string, Coverage | number>;
  freshness: {
    latestSnapshotDate: string | null;
    earliestSnapshotDate: string | null;
    publishedSnapshotDays: number;
    lastRunOutcome: string | null;
    lastRunFinishedAt: string | null;
    failedRuns: number;
    companyStatsUpdatedAt: string | null;
    lastMaintenanceFinishedAt: string | null;
    lastMaintenanceOutcome: string | null;
    reportingTimezone: string;
    currentFiguresAreLive: boolean;
    note: string;
  };
  settings: {
    minCohortRatings: number;
    minCohortContributors: number;
    attributionCoverageFloor: number;
    reportingTimezone: string;
    note: string;
  };
  productLines: { lines: ProductLine[]; note: string };
  disclaimer: { thresholds: string; contributors: string; demand: string };
}

export interface MaturityWindow {
  months: number;
  label: string;
  capability: string;
  available: boolean;
  status: "available" | "developing" | "not_yet_available";
  ratingsInWindow: number;
  minRatings: number;
  monthsWithContributions: number;
  minMonthsWithContributions: number;
  contributorsInWindow: { known: number; unattributed: number };
  ratedManagersInWindow: number;
  unmetReasons: string[];
  comparison: {
    available: boolean;
    previousPeriodRatings: number;
    previousPeriodMonths: number;
    previousPeriodSufficient: boolean;
    reason: string | null;
  };
}

export interface MaturityResponse {
  dimension: string;
  key: string;
  capability: string;
  span: {
    earliestRatingAt: string | null;
    latestRatingAt: string | null;
    historicalDepthDays: number | null;
    eligibleRatings: number;
    monthsWithContributions: number;
    monthsSpanned: number;
  };
  windows: MaturityWindow[];
  gaps: Array<{ longestGapMonths: number; ranges: Array<{ from: string; to: string; months: number }> }>;
  projections: {
    assumptions: string;
    available: boolean;
    reason?: string;
    nextWindowMonths?: number;
    nextWindowLabel?: string;
    ratingsPerMonth?: number;
    ratingsShortfall?: number;
    monthsToVolume?: number;
    monthsToElapsedHistory?: number;
    projectedDate?: string;
    limitedBy?: "elapsed_history" | "contribution_volume";
  };
  reconstructedHistory: ReconstructedPoint[];
}

export interface ReconstructedPoint {
  bucket: string;
  partial: boolean;
  ratings: number;
  knownContributors: number;
  unattributed: number;
  ratedManagers: number;
}

export interface BenchmarkResponse {
  companyId: number;
  available: boolean;
  reason?: string;
  industry?: string;
  benchmarkExcludesSubject?: boolean;
  additive?: {
    eligibleRatings: number;
    categoryAverages: Record<string, number | null> | null;
    averagesWithheld: boolean;
    method: string;
    methodNote: string;
  };
  nonAdditive?: {
    knownContributors: number;
    unattributedRatings: number;
    ratedManagers: number;
    distinctCompanies: number;
    largestContributorRatings: number | null;
    largestCompanyRatings: number | null;
    method: string;
    methodNote: string;
  };
}

export interface CriteriaResponse {
  criteria: Array<{
    id: number;
    productLine: string;
    metric: string;
    label: string;
    comparison: "at_least" | "at_most";
    threshold: number | null;
    absoluteAllowance: number | null;
    rationale: string;
    enabled: boolean;
    updatedAt: string | null;
  }>;
  productLines: Array<{
    key: string;
    label: string;
    dimensionTypes: string[];
    buyerCategories: string;
    rationale: string;
    enabled: boolean;
  }>;
  maturityWindows: Array<{
    months: number;
    label: string;
    capability: string;
    minRatings: number;
    minMonthsWithContributions: number;
  }>;
  settings: OverviewResponse["settings"];
  note: string;
}

// ── requests ────────────────────────────────────────────────────────────────

export async function fetchOverview(): Promise<OverviewResponse> {
  const res = await axios.get(`${API_BASE}/api/admin/analytics-readiness`);
  return res.data as OverviewResponse;
}

/**
 * One row per cohort, optionally narrowed to one cohort of another kind.
 *
 * The narrowing is what reads two dimensions together: industry cohorts narrowed to Canada answer
 * "how many genuine retail ratings are there in Canada". It is a predicate on the server's own
 * cohort query, so every figure comes back out of the same expressions as the unnarrowed view and
 * there is no second calculation that could disagree with the first.
 */
export async function fetchDimension(
  type: DimensionKey, limit = 50, offset = 0, filter?: CohortFilter | null,
): Promise<DimensionResponse> {
  const res = await axios.get(`${API_BASE}/api/admin/analytics-readiness/dimension`, {
    params: {
      type, limit, offset,
      // Both halves or neither: the server refuses one without the other rather than quietly
      // answering with the unnarrowed figures.
      ...(filter ? { filterType: filter.dimension, filterKey: filter.key } : {}),
    },
  });
  return res.data as DimensionResponse;
}

export async function fetchMaturity(type: string, key: string): Promise<MaturityResponse> {
  const res = await axios.get(`${API_BASE}/api/admin/analytics-readiness/maturity`, {
    params: { type, key },
  });
  return res.data as MaturityResponse;
}

export async function fetchBenchmark(companyId: string | number): Promise<BenchmarkResponse> {
  const res = await axios.get(`${API_BASE}/api/admin/analytics-readiness/benchmark`, {
    params: { companyId },
  });
  return res.data as BenchmarkResponse;
}

export async function fetchCriteria(): Promise<CriteriaResponse> {
  const res = await axios.get(`${API_BASE}/api/admin/analytics-readiness/criteria`);
  return res.data as CriteriaResponse;
}

export async function updateCriterion(
  id: number, changes: { threshold?: number; absoluteAllowance?: number; enabled?: boolean },
): Promise<unknown> {
  const res = await axios.put(`${API_BASE}/api/admin/analytics-readiness/criteria`, { id, ...changes });
  return res.data;
}

export async function setPrivacyStatus(
  dimension: string, key: string, status: string, note?: string,
): Promise<unknown> {
  const res = await axios.put(`${API_BASE}/api/admin/analytics-readiness/privacy`, {
    dimension, key, status, note,
  });
  return res.data;
}

export async function captureSnapshot(): Promise<{ date: string; outcome: string; rowsWritten?: number }> {
  const res = await axios.post(`${API_BASE}/api/admin/analytics-readiness/snapshot`, {});
  return res.data;
}

// ── reading the figures ─────────────────────────────────────────────────────

/**
 * A coverage pair as a percentage, or null when there is nothing to divide by.
 *
 * Null rather than zero: no ratings at all is "nothing to say", and rendering 0% would assert
 * that the classification is missing when in fact there is nothing to classify.
 */
export function coveragePct(c: Coverage | undefined | null): number | null {
  if (!c || !c.total) return null;
  return (c.covered / c.total) * 100;
}

/** A percentage to one decimal, or an em-free dash when there is nothing to show. */
export function pct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "not available";
  return `${value.toFixed(digits)}%`;
}

/**
 * A contributor range in words.
 *
 * Never a single number. "41" would be a claim this platform cannot make, because erasure removes
 * the link between a person and their ratings on purpose and the unattributed ratings could have
 * come from one person or from forty.
 */
export function describeContributors(range: ContributorRange | undefined | null): string {
  if (!range) return "not available";
  if (range.known === range.atMost) return `${range.known}`;
  return `${range.known} known, up to ${range.atMost}`;
}

/** The label a product panel shows for a tally. Derived from the tally, never from a weighting. */
export function statusLabel(status: Verdict["status"]): string {
  switch (status) {
    case "ready":           return "Ready";
    case "ready_with_gaps": return "Ready, with gaps";
    case "developing":      return "Developing";
    default:                return "Insufficient";
  }
}

/** "four of six met, one indeterminate" rather than a score nobody can explain. */
export function describeVerdict(v: Verdict | undefined | null): string {
  if (!v || !v.total) return "no criteria configured";
  const parts = [`${v.met} of ${v.total} met`];
  if (v.indeterminate > 0) parts.push(`${v.indeterminate} indeterminate`);
  return parts.join(", ");
}

/**
 * How many cohorts of a dimension reach a usable state for one product line.
 *
 * The best status any cohort reaches, not an average over them. One strong industry is a
 * commercial opportunity even where the mean is weak, and averaging hides exactly the thing this
 * page exists to find.
 */
/**
 * How many cohorts could carry a product line, split by whether anything is unresolved.
 *
 * <b>Never one number.</b> This returned the two added together, so a cohort meeting every
 * criterion counted exactly the same as one whose concentration could not be measured at all. The
 * second is not a weaker version of the first: it is a cohort nobody has established anything
 * about, and a figure that merges them tells a reader there are twelve prospects when some of the
 * twelve are unanswered questions.
 *
 * `met` is every criterion met. `withGaps` is no criterion failed and at least one indeterminate.
 */
export function countCandidates(
  cohorts: Cohort[], productLine: string,
): { met: number; withGaps: number; total: number } {
  let met = 0;
  let withGaps = 0;
  for (const c of cohorts) {
    const v = c.verdicts?.[productLine];
    if (!v) continue;
    if (v.status === "ready") met++;
    else if (v.status === "ready_with_gaps") withGaps++;
  }
  return { met, withGaps, total: met + withGaps };
}

/** Days to a human span, for a depth figure that can be years. */
export function describeDepth(days: number | null | undefined): string {
  if (days === null || days === undefined) return "no eligible ratings";
  if (days < 60) return `${days} days`;
  const months = Math.floor(days / 30);
  if (months < 24) return `${months} months`;
  return `${(months / 12).toFixed(1)} years`;
}

/** A month bucket as a short label, in the reporting timezone the server names. */
export function formatMonth(bucket: string): string {
  const d = new Date(`${bucket}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return bucket;
  return d.toLocaleDateString(undefined, { month: "short", year: "2-digit", timeZone: "UTC" });
}

/** The privacy vocabulary, which is a person's decision and never computed. */
export const PRIVACY_STATUSES = [
  { key: "not_assessed", label: "Not assessed" },
  { key: "under_review", label: "Under review" },
  { key: "cleared",      label: "Cleared" },
  { key: "blocked",      label: "Blocked" },
] as const;

export function privacyLabel(status: string | undefined): string {
  return PRIVACY_STATUSES.find(s => s.key === status)?.label ?? "Not assessed";
}
