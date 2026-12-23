import { useCallback, useEffect, useState } from "react";
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { toast } from "sonner";
import {
  Cohort, CohortFilter, DIMENSIONS, DimensionKey, DimensionResponse, MaturityResponse,
  OverviewResponse,
  PRIVACY_STATUSES, Verdict,
  captureSnapshot, countCandidates, coveragePct, describeContributors, describeDepth,
  describeVerdict, fetchCriteria, fetchDimension, fetchMaturity, fetchOverview, formatMonth,
  pct, privacyLabel, setPrivacyStatus, statusLabel, updateCriterion,
} from "@/lib/analyticsReadiness";

/**
 * Analytics Readiness, for the admin panel. ADMIN ONLY.
 *
 * <b>It never shows a score.</b> Every verdict is a tally of criteria, each with its actual value,
 * its threshold and one of met, not met or indeterminate. A weighted composite would be a number
 * nobody can explain and an argument nobody can audit.
 *
 * <b>It never shows a single contributor count.</b> A complete one does not exist and must not:
 * account erasure severs a contributor from their ratings on purpose, minting a different handle
 * per row so they cannot be relinked. Every contributor figure is a range.
 *
 * <b>It never merges sufficiency with privacy.</b> They are two independent statuses on every row.
 * Meeting a numerical threshold does not mean data is safe or appropriate to sell.
 *
 * <b>One axis, counts per month, never cumulative.</b> The same conventions as the Growth tab,
 * from the same validated palette, because they are the same kind of chart and two different
 * readings of one page is how a reader stops trusting either.
 */

/*
  THE PALETTE LIVES IN CSS, NOT IN THE COMPONENT, and it is the Growth tab's.

  The same eight-hue ramp, re-stepped for the dark surface rather than flipped or dimmed, so a
  line keeps its identity in both themes and still clears contrast against near-black. Reusing the
  variables rather than copying hex values means a correction to one chart's palette reaches both.
*/
const PALETTE = `
.wp-readiness {
  --wp-series-1: #257de0;
  --wp-series-2: #f47230;
  --wp-series-3: #00b894;
  --wp-grid:     #e5e7eb;
  --wp-axis:     #6b7280;
}
.dark .wp-readiness {
  --wp-series-1: #338ced;
  --wp-series-2: #e76624;
  --wp-series-3: #00a888;
  --wp-grid:     #2f2f2f;
  --wp-axis:     #9c9c9c;
}
`;

const seriesColor = (slot: 1 | 2 | 3) => `var(--wp-series-${slot})`;

/*
  STATUS COLOURS ARE RESERVED AND CARRY AN ICON-FREE LABEL BESIDE THEM.

  Never colour alone: the word is the information and the tint is a hint. Indeterminate is
  deliberately NOT the same tint as not-met, because they are different answers and conflating
  them would let an unanswerable criterion read as a failure somebody could fix.
*/
const STATUS_TINT: Record<string, string> = {
  met:           "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  not_met:       "bg-rose-500/10 text-rose-700 dark:text-rose-400",
  indeterminate: "bg-amber-500/10 text-amber-800 dark:text-amber-400",
};

const STATUS_WORD: Record<string, string> = {
  met: "Met",
  not_met: "Not met",
  indeterminate: "Indeterminate",
};

const PANEL_TINT: Record<Verdict["status"], string> = {
  ready:           "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  ready_with_gaps: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  developing:      "bg-amber-500/10 text-amber-800 dark:text-amber-400",
  insufficient:    "bg-muted text-muted-foreground",
};

export function AnalyticsReadiness() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [dimension, setDimension] = useState<DimensionKey>("industry");
  const [cohorts, setCohorts] = useState<DimensionResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [maturity, setMaturity] = useState<MaturityResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingCohorts, setLoadingCohorts] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [showCriteria, setShowCriteria] = useState(false);

  /*
    THE INTERSECTION FILTER. One cohort of another kind, so two dimensions read together:
    industry cohorts narrowed to Canada, or country cohorts narrowed to retail. The filter is a
    predicate on the server's own cohort query, so nothing on this page is computed a second way.

    The options come from the SAME endpoint, asked for the filter's own dimension and unnarrowed.
    That is deliberate: a separate "list the keys" endpoint would be a second query over the same
    population, and the first time the two disagreed nobody would know which to believe. Cached per
    dimension so switching back and forth does not re-ask.
  */
  const [filterDim, setFilterDim] = useState<DimensionKey | "">("");
  const [filterKey, setFilterKey] = useState("");
  const [filterOptions, setFilterOptions] =
    useState<Record<string, { key: string; label: string }[]>>({});
  const [loadingOptions, setLoadingOptions] = useState(false);

  const loadOverview = useCallback(() => {
    setLoadingOverview(true);
    fetchOverview()
      .then(setOverview)
      .catch(() => { setOverview(null); toast.error("Could not load the readiness figures"); })
      .finally(() => setLoadingOverview(false));
  }, []);

  const loadCohorts = useCallback((which: DimensionKey, narrow?: CohortFilter | null) => {
    setLoadingCohorts(true);
    setSelected(null);
    setMaturity(null);
    fetchDimension(which, 100, 0, narrow ?? null)
      .then(setCohorts)
      .catch(() => { setCohorts(null); toast.error("Could not load the cohorts"); })
      .finally(() => setLoadingCohorts(false));
  }, []);

  /* Both halves or neither. A dimension with nothing chosen yet is not a filter. */
  const narrowing: CohortFilter | null =
    filterDim && filterKey ? { dimension: filterDim, key: filterKey } : null;

  useEffect(() => { loadOverview(); }, [loadOverview]);
  useEffect(() => {
    loadCohorts(dimension, filterDim && filterKey ? { dimension: filterDim, key: filterKey } : null);
  }, [dimension, filterDim, filterKey, loadCohorts]);

  /*
    Fetch the chosen filter dimension's own cohorts to populate the value list. Unnarrowed, so the
    list offers every cohort of that kind rather than only those surviving the current filter.
  */
  useEffect(() => {
    if (!filterDim || filterOptions[filterDim]) return;
    setLoadingOptions(true);
    fetchDimension(filterDim, 500, 0)
      .then(res => setFilterOptions(prev => ({
        ...prev,
        [filterDim]: res.cohorts.map(c => ({ key: c.key, label: c.label ?? c.key })),
      })))
      .catch(() => toast.error("Could not load the values to narrow by"))
      .finally(() => setLoadingOptions(false));
  }, [filterDim, filterOptions]);

  const openCohort = (key: string) => {
    if (selected === key) { setSelected(null); setMaturity(null); return; }
    setSelected(key);
    setMaturity(null);
    fetchMaturity(dimension, key)
      .then(setMaturity)
      .catch(() => toast.error("Could not load the historical maturity"));
  };

  const capture = () => {
    setCapturing(true);
    captureSnapshot()
      .then(result => {
        toast.success(result.outcome === "skipped"
          ? `A snapshot for ${result.date} is already published`
          : `Captured ${result.rowsWritten ?? 0} row(s) for ${result.date}`);
        loadOverview();
      })
      .catch(() => toast.error("The snapshot capture failed"))
      .finally(() => setCapturing(false));
  };

  const lines = overview?.productLines.lines ?? [];
  const applicable = cohorts?.productLines ?? [];

  return (
    <div className="wp-readiness space-y-8" data-testid="analytics-readiness-panel">
      <style>{PALETTE}</style>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {/* Titled with what it shows, not with a conclusion about it. */}
          <h2 className="text-lg font-semibold text-foreground">Analytics readiness</h2>
          <p className="mt-1 max-w-3xl text-xs text-muted-foreground">
            Which cohorts hold enough genuine employee feedback to support a commercial analytics
            product, computed from the database. Platform examples, held ratings, rejected ratings
            and withdrawn ratings are excluded. Ratings are attributed to the employment they were
            about, not to the manager&rsquo;s current employer.
          </p>
        </div>
        <button
          type="button"
          onClick={capture}
          disabled={capturing}
          data-testid="readiness-capture"
          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted/60 disabled:opacity-50"
        >
          {capturing ? "Capturing…" : "Capture snapshot now"}
        </button>
      </header>

      {/*
        THE DISCLAIMERS ARE ON THE PAGE, NOT IN A DOCUMENT BESIDE IT.

        Every figure below is a screening figure. A reader who sees "Ready" without these three
        sentences has been told something this page cannot support.
      */}
      {overview && (
        <div
          className="rounded-xl border border-border bg-muted/40 p-4 text-xs text-muted-foreground"
          data-testid="readiness-disclaimer"
        >
          <p>{overview.disclaimer.thresholds}</p>
          <p className="mt-1">{overview.disclaimer.contributors}</p>
          <p className="mt-1">{overview.disclaimer.demand}</p>
        </div>
      )}

      {/* ── Overall ─────────────────────────────────────────────────────── */}
      <section data-testid="readiness-totals">
        <h3 className="text-sm font-semibold text-foreground">Overall</h3>
        {loadingOverview && <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>}
        {!loadingOverview && overview && (
          <>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              <Tile label="Eligible manager ratings" value={overview.totals.eligibleManagerRatings} />
              <Tile
                label="Contributors"
                text={describeContributors(overview.totals.contributors)}
                hint={overview.totals.contributors.note}
                testId="readiness-contributors"
              />
              <Tile label="Rated managers" value={overview.totals.ratedManagers}
                    hint={`${overview.totals.ratedContributedManagers.toLocaleString()} of them on profiles people submitted`} />
              <Tile label="Ratings in the last 90 days" value={overview.totals.recentRatings90d} />
              <Tile label="Workplace ratings" value={overview.totals.workplaceRatings} />
              <Tile label="Interview experiences" value={overview.totals.interviewRatings} />
              <Tile
                label="Unattributable ratings"
                value={overview.totals.unattributableRatings}
                hint="No employer is known, so these belong to no company figure. Counted here rather than dropped."
              />
              <Tile
                label="Imported profiles"
                value={overview.totals.importedManagers}
                hint={`${overview.totals.contributedManagers.toLocaleString()} profiles were submitted by people. An imported profile is not feedback; a real person rating one is.`}
              />
            </div>

            <div className="mt-4 rounded-xl border border-border bg-card p-4" data-testid="readiness-coverage">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Coverage
              </h4>
              <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 text-xs md:grid-cols-3">
                {[
                  ["Attributed to an employer", "attributedToEmployer"],
                  ["Industry classified",       "industry"],
                  ["Job family classified",     "roleFamily"],
                  ["Seniority classified",      "seniority"],
                  ["Country known",             "country"],
                  ["Attributed to a contributor", "attributedToContributor"],
                ].map(([label, key]) => {
                  const c = overview.coverage[key as string] as { covered: number; total: number } | undefined;
                  return (
                    <div key={key as string} className="flex items-baseline justify-between gap-2">
                      <span className="text-muted-foreground">{label}</span>
                      <span className="font-semibold tabular-nums text-foreground">
                        {pct(coveragePct(c))}{" "}
                        <span className="font-normal text-muted-foreground">
                          ({c?.covered ?? 0}/{c?.total ?? 0})
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
              {/* Numerator AND denominator, because a percentage alone cannot say which moved. */}
              <p className="mt-2 text-[11px] text-muted-foreground">
                Each figure shows its numerator and denominator, so a change can be attributed to
                one or the other moving.
              </p>
            </div>

            <p className="mt-3 text-[11px] text-muted-foreground" data-testid="readiness-freshness">
              {overview.freshness.note} Reporting timezone {overview.freshness.reportingTimezone}.{" "}
              {overview.freshness.latestSnapshotDate
                ? `Observed history runs from ${overview.freshness.earliestSnapshotDate} to ${overview.freshness.latestSnapshotDate} across ${overview.freshness.publishedSnapshotDays} published day(s).`
                : "No snapshot has been published yet, so there is no observed history. The reconstructed history below is available immediately."}
              {overview.freshness.failedRuns > 0
                ? ` ${overview.freshness.failedRuns} capture(s) have failed.`
                : ""}
            </p>
          </>
        )}
      </section>

      {/* ── Commercial opportunities ───────────────────────────────────── */}
      <section data-testid="readiness-products">
        <h3 className="text-sm font-semibold text-foreground">Commercial opportunities</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          What the data could support and who might want it. Candidate counts are for the cohort
          kind shown below; switch it to see each product&rsquo;s own cohorts.{" "}
          <span className="font-medium text-foreground">Fully met</span> is every criterion met.{" "}
          <span className="font-medium text-foreground">Unresolved</span> is no criterion failed
          but at least one that could not be evaluated, which is an open question rather than a
          weaker pass, and the two are never added together.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lines.map(line => {
            const appliesHere = line.dimensionTypes.includes(dimension);
            const candidates = appliesHere && cohorts
              ? countCandidates(cohorts.cohorts, line.key)
              : null;
            return (
              <div
                key={line.key}
                className="rounded-xl border border-border bg-card p-4"
                data-testid={`readiness-product-${line.key}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-sm font-semibold text-foreground">{line.label}</h4>
                  {/*
                    TWO BADGES, NEVER ONE SUM.

                    This showed "12 candidates", which was every criterion met and every criterion
                    unresolved added together. Those are not degrees of the same thing: the first
                    is a cohort that has been measured and passed, the second is a cohort nobody
                    has established anything about, usually because too little of it carries an
                    identifiable contributor for concentration to mean anything. Summing them tells
                    a reader there are twelve prospects when some number of the twelve are open
                    questions, and that is the figure somebody would take into a commercial
                    conversation.

                    Differentiated by WORD as well as by tint, so the distinction survives a
                    colourblind reader, a print-out and a screenshot.
                  */}
                  {candidates === null ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                      {line.dimensionTypes.join(", ")}
                    </span>
                  ) : candidates.total === 0 ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${PANEL_TINT.insufficient}`}
                      data-testid={`readiness-candidates-${line.key}`}
                    >
                      no candidates
                    </span>
                  ) : (
                    <span
                      className="flex flex-wrap items-center justify-end gap-1"
                      data-testid={`readiness-candidates-${line.key}`}
                    >
                      {candidates.met > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${PANEL_TINT.ready}`}
                          data-testid={`readiness-candidates-met-${line.key}`}
                          title="Every criterion met."
                        >
                          {candidates.met} fully met
                        </span>
                      )}
                      {candidates.withGaps > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${PANEL_TINT.ready_with_gaps}`}
                          data-testid={`readiness-candidates-gaps-${line.key}`}
                          title="No criterion failed, but at least one could not be evaluated."
                        >
                          {candidates.withGaps} unresolved
                        </span>
                      )}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">Potential buyers: </span>
                  {line.buyerCategories}
                </p>
                <p className="mt-2 text-[11px] text-muted-foreground">{line.rationale}</p>
                <p className="mt-2 text-[11px] italic text-muted-foreground">{line.demandNote}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── Cohorts ────────────────────────────────────────────────────── */}
      <section data-testid="readiness-cohorts">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-foreground">Cohorts</h3>
          <div
            className="flex items-center gap-1 rounded-lg border border-border bg-card p-1"
            role="group"
            aria-label="Cohort kind"
          >
            {DIMENSIONS.map(d => (
              <button
                key={d.key}
                type="button"
                onClick={() => setDimension(d.key)}
                aria-pressed={dimension === d.key}
                data-testid={`readiness-dimension-${d.key}`}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  dimension === d.key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/*
          FILTERS IN ONE ROW ABOVE THE TABLE, which is where this dashboard's other controls are.
          Two selects rather than a free text box: a key that matches no cohort would show an empty
          table that looks exactly like a cohort with no ratings.
        */}
        <div
          className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2"
          data-testid="readiness-filter"
        >
          <span className="text-xs text-muted-foreground">Narrow to</span>
          <select
            value={filterDim}
            onChange={e => { setFilterDim(e.target.value as DimensionKey | ""); setFilterKey(""); }}
            aria-label="Narrow by cohort kind"
            data-testid="readiness-filter-dimension"
            className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
          >
            <option value="">everything</option>
            {DIMENSIONS.filter(d => d.key !== dimension).map(d => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>

          {filterDim && (
            <select
              value={filterKey}
              onChange={e => setFilterKey(e.target.value)}
              aria-label="Narrow to which one"
              data-testid="readiness-filter-key"
              disabled={loadingOptions}
              className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground disabled:opacity-50"
            >
              <option value="">{loadingOptions ? "loading…" : "choose one"}</option>
              {(filterOptions[filterDim] ?? []).map(o => (
                <option key={o.key} value={o.key}>{o.label}</option>
              ))}
            </select>
          )}

          {narrowing && (
            <button
              type="button"
              onClick={() => { setFilterDim(""); setFilterKey(""); }}
              data-testid="readiness-filter-clear"
              className="rounded-md px-2 py-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
            >
              Clear
            </button>
          )}

          {/*
            What is on screen, said in words. Every figure in the table below is now a figure about
            an intersection, and a reader arriving at a half-scrolled page has no other way to tell.
          */}
          {cohorts?.filter && (
            <span
              className="text-xs text-muted-foreground"
              data-testid="readiness-filter-active"
            >
              Showing {cohorts.label.toLowerCase()} cohorts within{" "}
              <span className="font-medium text-foreground">
                {filterOptions[cohorts.filter.dimension]
                  ?.find(o => o.key === cohorts.filter?.key)?.label ?? cohorts.filter.key}
              </span>{" "}
              only. Every count, coverage figure and verdict below is measured over that
              intersection.
            </span>
          )}
        </div>

        {loadingCohorts && <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>}
        {!loadingCohorts && cohorts && cohorts.cohorts.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {cohorts.filter
              ? "No cohort of this kind holds an eligible rating within that filter."
              : "No cohort of this kind holds an eligible rating yet."}
          </p>
        )}

        {!loadingCohorts && cohorts && cohorts.cohorts.length > 0 && (
          <div className="mt-3 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">{cohorts.label}</th>
                  <th className="px-3 py-2 text-right font-medium">Ratings</th>
                  <th className="px-3 py-2 text-right font-medium">Contributors</th>
                  <th className="px-3 py-2 text-right font-medium">Managers</th>
                  <th className="px-3 py-2 text-right font-medium">Depth</th>
                  <th className="px-3 py-2 text-left font-medium">Concentration</th>
                  <th className="px-3 py-2 text-left font-medium">Readiness</th>
                  <th className="px-3 py-2 text-left font-medium">Privacy</th>
                </tr>
              </thead>
              <tbody>
                {cohorts.cohorts.map(cohort => (
                  <CohortRow
                    key={cohort.key}
                    cohort={cohort}
                    dimension={dimension}
                    applicable={applicable}
                    expanded={selected === cohort.key}
                    maturity={selected === cohort.key ? maturity : null}
                    onToggle={() => openCohort(cohort.key)}
                    onPrivacyChanged={() => loadCohorts(dimension)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── Criteria ───────────────────────────────────────────────────── */}
      <section data-testid="readiness-criteria-section">
        <button
          type="button"
          onClick={() => setShowCriteria(v => !v)}
          data-testid="readiness-toggle-criteria"
          className="text-xs font-medium text-primary underline-offset-2 hover:underline"
        >
          {showCriteria ? "Hide the criteria" : "Show and edit the criteria"}
        </button>
        {showCriteria && <CriteriaEditor onChanged={() => loadCohorts(dimension)} />}
      </section>
    </div>
  );
}

// ── pieces ──────────────────────────────────────────────────────────────────

function Tile({ label, value, text, hint, testId }: {
  label: string; value?: number; text?: string; hint?: string; testId?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3" data-testid={testId}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
        {text ?? value?.toLocaleString() ?? "not available"}
      </p>
      {hint && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

function CohortRow({ cohort, dimension, applicable, expanded, maturity, onToggle, onPrivacyChanged }: {
  cohort: Cohort;
  dimension: DimensionKey;
  applicable: string[];
  expanded: boolean;
  maturity: MaturityResponse | null;
  onToggle: () => void;
  onPrivacyChanged: () => void;
}) {
  const primary = applicable[0];
  const verdict = primary ? cohort.verdicts?.[primary] : undefined;

  return (
    <>
      <tr
        className="cursor-pointer border-t border-border transition hover:bg-muted/40"
        onClick={onToggle}
        data-testid={`readiness-cohort-${cohort.key}`}
      >
        {/*
          THE NAME, not the key. A company cohort is keyed by its row id, because the benchmark and
          the privacy verdict are recorded against the id, and this column showed that id: a table
          of employers listed as 412, 97, 1180. The id stays reachable on hover for anybody who
          needs to match a row against the database, and nowhere else.
        */}
        <td
          className="px-3 py-2 font-medium text-foreground"
          title={cohort.label && cohort.label !== cohort.key ? `id ${cohort.key}` : undefined}
        >
          {cohort.label ?? cohort.key}
        </td>
        <td className="px-3 py-2 text-right tabular-nums">{cohort.eligibleRatings}</td>
        {/* A range, never a single number. */}
        <td className="px-3 py-2 text-right tabular-nums" data-testid={`readiness-cohort-contributors-${cohort.key}`}>
          {describeContributors(cohort.contributors)}
        </td>
        <td className="px-3 py-2 text-right tabular-nums">{cohort.ratedManagers}</td>
        <td className="px-3 py-2 text-right text-xs text-muted-foreground">
          {describeDepth(cohort.historicalDepthDays)}
        </td>
        <td className="px-3 py-2 text-xs">
          {cohort.concentration.assessable ? (
            <span className="tabular-nums text-foreground">
              {pct((cohort.concentration.largestContributorShare ?? 0) * 100, 1)} top contributor
            </span>
          ) : (
            <span
              className={`rounded-full px-2 py-0.5 ${STATUS_TINT.indeterminate}`}
              data-testid={`readiness-concentration-indeterminate-${cohort.key}`}
            >
              Indeterminate
            </span>
          )}
        </td>
        <td className="px-3 py-2 text-xs">
          {verdict ? (
            <span className={`rounded-full px-2 py-0.5 font-medium ${PANEL_TINT[verdict.status]}`}>
              {statusLabel(verdict.status)}
            </span>
          ) : (
            <span className="text-muted-foreground">no product line</span>
          )}
          <span className="ml-2 text-muted-foreground">{describeVerdict(verdict)}</span>
        </td>
        <td className="px-3 py-2 text-xs text-muted-foreground">
          {privacyLabel(cohort.privacyStatus)}
        </td>
      </tr>

      {expanded && (
        <tr className="border-t border-border bg-muted/20">
          <td colSpan={8} className="px-4 py-4">
            <CohortDetail
              cohort={cohort}
              dimension={dimension}
              applicable={applicable}
              maturity={maturity}
              onPrivacyChanged={onPrivacyChanged}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function CohortDetail({ cohort, dimension, applicable, maturity, onPrivacyChanged }: {
  cohort: Cohort;
  dimension: DimensionKey;
  applicable: string[];
  maturity: MaturityResponse | null;
  onPrivacyChanged: () => void;
}) {
  const [privacy, setPrivacy] = useState(cohort.privacyStatus);
  const [saving, setSaving] = useState(false);

  const save = (status: string) => {
    setSaving(true);
    setPrivacy(status);
    setPrivacyStatus(dimension, cohort.key, status)
      .then(() => { toast.success("Privacy status recorded"); onPrivacyChanged(); })
      .catch(() => { setPrivacy(cohort.privacyStatus); toast.error("Could not record that"); })
      .finally(() => setSaving(false));
  };

  return (
    <div className="space-y-5" data-testid={`readiness-detail-${cohort.key}`}>
      {/* ── the criteria, one line each, with the actual value beside the threshold ── */}
      {applicable.map(line => {
        const verdict = cohort.verdicts?.[line];
        if (!verdict) return null;
        return (
          <div key={line} data-testid={`readiness-verdict-${line}`}>
            <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {line.replace(/_/g, " ")} &middot; {describeVerdict(verdict)}
            </h5>
            <ul className="mt-2 space-y-1">
              {verdict.criteria.map(c => (
                <li key={c.id} className="flex flex-wrap items-baseline gap-2 text-xs">
                  <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS_TINT[c.status]}`}>
                    {STATUS_WORD[c.status]}
                  </span>
                  <span className="text-foreground">{c.label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {c.actual === null ? "not measurable" : c.actual}
                    {" vs "}
                    {c.comparison === "at_least" ? "at least " : "at most "}
                    {c.threshold}
                    {c.absoluteAllowance !== null && c.comparison === "at_most"
                      ? ` (or at most ${c.absoluteAllowance} ratings)`
                      : ""}
                  </span>
                  {c.note && (
                    <span className="w-full text-[11px] leading-snug text-muted-foreground">
                      {c.note}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      {/* ── the unattributed breakdown, which is why the contributor count is a range ── */}
      <div className="text-xs text-muted-foreground" data-testid={`readiness-breakdown-${cohort.key}`}>
        <span className="font-medium text-foreground">Unattributed ratings: </span>
        {cohort.contributors.unattributed}
        {cohort.contributors.breakdown && (
          <>
            {" "}({cohort.contributors.breakdown.anonymous} anonymous,{" "}
            {cohort.contributors.breakdown.erased} erased,{" "}
            {cohort.contributors.breakdown.unlinked} unlinked)
          </>
        )}
        . {cohort.contributors.note}
      </div>

      {/* ── averages, or the reason there are none ── */}
      <div data-testid={`readiness-averages-${cohort.key}`}>
        <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Category averages
        </h5>
        {cohort.averagesWithheld ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Withheld. {cohort.averagesWithheldReason} The counts above are still shown: a cohort
            too small to average is not too small to count.
          </p>
        ) : (
          <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-xs md:grid-cols-3">
            {Object.entries(cohort.categoryAverages ?? {}).map(([key, value]) => (
              <div key={key} className="flex items-baseline justify-between gap-2">
                <span className="text-muted-foreground">{key.replace(/_/g, " ")}</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {value === null ? "not available" : value.toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── historical maturity ── */}
      {maturity ? (
        <MaturityPanel maturity={maturity} />
      ) : (
        <p className="text-xs text-muted-foreground">Loading the historical maturity…</p>
      )}

      {/* ── privacy, which is a person's decision and never computed ── */}
      <div className="rounded-lg border border-border bg-card p-3">
        <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Privacy readiness
        </h5>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Independent of everything above. Meeting a numerical threshold does not mean data is safe
          or appropriate to sell.
        </p>
        <div className="mt-2 flex flex-wrap gap-1">
          {PRIVACY_STATUSES.map(s => (
            <button
              key={s.key}
              type="button"
              disabled={saving}
              onClick={() => save(s.key)}
              aria-pressed={privacy === s.key}
              data-testid={`readiness-privacy-${s.key}`}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition disabled:opacity-50 ${
                privacy === s.key
                  ? "bg-primary text-primary-foreground"
                  : "border border-border text-muted-foreground hover:bg-muted/60"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function MaturityPanel({ maturity }: { maturity: MaturityResponse }) {
  const rows = maturity.reconstructedHistory.map(p => ({ ...p, label: formatMonth(p.bucket) }));
  const gaps = maturity.gaps[0];

  return (
    <div className="space-y-4" data-testid="readiness-maturity">
      <div>
        <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Historical maturity
        </h5>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Current capability: <span className="font-medium text-foreground">{maturity.capability}</span>.{" "}
          Depth {describeDepth(maturity.span.historicalDepthDays)}, with contributions in{" "}
          {maturity.span.monthsWithContributions} of {maturity.span.monthsSpanned} months.
          {gaps && gaps.longestGapMonths > 0 && (
            <> Longest gap {gaps.longestGapMonths} month{gaps.longestGapMonths === 1 ? "" : "s"}.</>
          )}
        </p>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[42rem] text-xs">
          <thead className="bg-muted/50 uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-1.5 text-left font-medium">Window</th>
              <th className="px-3 py-1.5 text-left font-medium">Capability</th>
              <th className="px-3 py-1.5 text-left font-medium">Status</th>
              <th className="px-3 py-1.5 text-right font-medium">Ratings</th>
              <th className="px-3 py-1.5 text-right font-medium">Months</th>
              <th className="px-3 py-1.5 text-left font-medium">Comparison</th>
            </tr>
          </thead>
          <tbody>
            {maturity.windows.map(w => (
              <tr key={w.months} className="border-t border-border" data-testid={`readiness-window-${w.months}`}>
                <td className="px-3 py-1.5 font-medium text-foreground">{w.label}</td>
                <td className="px-3 py-1.5 text-muted-foreground">{w.capability}</td>
                <td className="px-3 py-1.5">
                  <span className={`rounded-full px-2 py-0.5 font-medium ${
                    w.available ? STATUS_TINT.met : STATUS_TINT.not_met
                  }`}>
                    {w.available ? "Available" : w.status === "developing" ? "Developing" : "Not yet available"}
                  </span>
                  {!w.available && w.unmetReasons.length > 0 && (
                    <span className="ml-2 text-muted-foreground">{w.unmetReasons.join("; ")}</span>
                  )}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">
                  {w.ratingsInWindow}/{w.minRatings}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">
                  {w.monthsWithContributions}/{w.minMonthsWithContributions}
                </td>
                {/*
                  A COMPARISON NEEDS BOTH OF ITS PERIODS. A sufficient current window against a
                  nearly empty previous one is not a comparison, so this column is its own answer
                  and never inferred from the status beside it.
                */}
                <td className="px-3 py-1.5" data-testid={`readiness-comparison-${w.months}`}>
                  {w.comparison.available ? (
                    <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS_TINT.met}`}>
                      Available
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      {w.comparison.reason ?? "Not available"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── projections, with their assumptions attached ── */}
      <div className="rounded-lg border border-border bg-card p-3 text-xs" data-testid="readiness-projection">
        {maturity.projections.available ? (
          <p className="text-foreground">
            At {maturity.projections.ratingsPerMonth} ratings a month, the{" "}
            {maturity.projections.nextWindowLabel} window is projected to open around{" "}
            <span className="font-semibold">{maturity.projections.projectedDate}</span>, limited by{" "}
            {maturity.projections.limitedBy === "elapsed_history"
              ? "elapsed history rather than volume"
              : "contribution volume"}.
          </p>
        ) : (
          <p className="text-muted-foreground">
            No reliable projection. {maturity.projections.reason}
          </p>
        )}
        <p className="mt-1 text-[11px] text-muted-foreground">{maturity.projections.assumptions}</p>
      </div>

      {/* ── reconstructed history, labelled as reconstruction ── */}
      <div className="rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Reconstructed contribution history
          </h5>
          <div className="flex flex-wrap items-center gap-3" data-testid="readiness-legend">
            {[
              { key: "ratings", label: "Eligible ratings", slot: 1 as const },
              { key: "knownContributors", label: "Known contributors", slot: 2 as const },
              { key: "ratedManagers", label: "Rated managers", slot: 3 as const },
            ].map(s => (
              <span key={s.key} className="flex items-center gap-1.5 text-[11px] text-foreground">
                <span
                  aria-hidden="true"
                  className="h-0.5 w-4 rounded-full"
                  style={{ backgroundColor: seriesColor(s.slot) }}
                />
                {s.label}
              </span>
            ))}
          </div>
        </div>

        {rows.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">Nothing to chart yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--wp-grid)" strokeDasharray="0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "var(--wp-axis)" }}
                tickLine={false}
                axisLine={{ stroke: "var(--wp-grid)" }}
                interval="preserveStartEnd"
                minTickGap={16}
              />
              {/* ONE AXIS. All three series are counts of things created in a month. */}
              <YAxis
                allowDecimals={false}
                width={36}
                tick={{ fontSize: 11, fill: "var(--wp-axis)" }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ stroke: "var(--wp-axis)", strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload as (typeof rows)[number];
                  return (
                    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md">
                      <p className="font-semibold text-foreground">{point.label}</p>
                      {point.partial && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">Still in progress</p>
                      )}
                      <p className="mt-1 text-foreground">{point.ratings} eligible rating(s)</p>
                      <p className="text-foreground">{point.knownContributors} known contributor(s)</p>
                      <p className="text-foreground">{point.ratedManagers} rated manager(s)</p>
                      {point.unattributed > 0 && (
                        <p className="text-muted-foreground">
                          {point.unattributed} unattributed
                        </p>
                      )}
                    </div>
                  );
                }}
              />
              <Line type="monotone" dataKey="ratings" name="Eligible ratings"
                    stroke={seriesColor(1)} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="knownContributors" name="Known contributors"
                    stroke={seriesColor(2)} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="ratedManagers" name="Rated managers"
                    stroke={seriesColor(3)} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        )}

        {/*
          THE CAVEAT TRAVELS WITH THE CHART, because this series is a RECONSTRUCTION and the
          snapshot series is an OBSERVATION. They answer different questions and are never drawn
          as one line: a reconstruction is revised every time it is recomputed and a snapshot is
          not.
        */}
        <p className="mt-2 text-[11px] text-muted-foreground" data-testid="readiness-reconstruction-caveat">
          Reconstructed from the contribution timestamps of ratings that are eligible today. It
          cannot see ratings since deleted, past eligibility states or past classifications, so it
          understates past volume and applies today&rsquo;s classifications to earlier months.
          Observed snapshot history is kept separately and is never joined to this line.
        </p>
      </div>
    </div>
  );
}

function CriteriaEditor({ onChanged }: { onChanged: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchCriteria>> | null>(null);
  const [saving, setSaving] = useState<number | null>(null);

  const load = useCallback(() => {
    fetchCriteria().then(setData).catch(() => toast.error("Could not load the criteria"));
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = (id: number, threshold: number) => {
    setSaving(id);
    updateCriterion(id, { threshold })
      .then(() => { toast.success("Threshold updated"); load(); onChanged(); })
      .catch(() => toast.error("Could not update that threshold"))
      .finally(() => setSaving(null));
  };

  if (!data) return <p className="mt-3 text-xs text-muted-foreground">Loading the criteria…</p>;

  return (
    <div className="mt-3 space-y-4" data-testid="readiness-criteria-editor">
      <p className="text-xs text-muted-foreground">{data.note}</p>
      {data.productLines.map(line => (
        <div key={line.key} className="rounded-xl border border-border bg-card p-3">
          <h5 className="text-xs font-semibold text-foreground">{line.label}</h5>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{line.buyerCategories}</p>
          <table className="mt-2 w-full text-xs">
            <tbody>
              {data.criteria.filter(c => c.productLine === line.key).map(c => (
                <tr key={c.id} className="border-t border-border" data-testid={`readiness-criterion-${c.id}`}>
                  <td className="py-1.5 pr-3 text-foreground">{c.label}</td>
                  <td className="py-1.5 pr-3 text-muted-foreground">
                    {c.comparison === "at_least" ? "at least" : "at most"}
                  </td>
                  <td className="py-1.5 pr-3">
                    <input
                      type="number"
                      step="any"
                      defaultValue={c.threshold ?? 0}
                      disabled={saving === c.id}
                      aria-label={`${line.label}: ${c.label} threshold`}
                      data-testid={`readiness-threshold-${c.id}`}
                      onBlur={e => {
                        const next = Number(e.target.value);
                        if (!Number.isNaN(next) && next !== c.threshold) save(c.id, next);
                      }}
                      className="w-24 rounded-md border border-border bg-background px-2 py-1 text-right tabular-nums"
                    />
                  </td>
                  <td className="py-1.5 text-[11px] leading-snug text-muted-foreground">
                    {c.rationale}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
