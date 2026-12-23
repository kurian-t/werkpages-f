import { test, expect } from "./base";
import { mockAdminPage } from "./fixtures";

/**
 * THE ANALYTICS READINESS PANEL: whether this data could be sold, and to whom.
 *
 * <h2>The four things these tests are really protecting</h2>
 *
 * <ol>
 *   <li><b>A contributor count is never a single number.</b> Account erasure severs a contributor
 *       from their ratings on purpose, so the true population is a range between what is known and
 *       known plus unattributed. A panel that printed "41" would be making a claim this platform
 *       cannot support, and the fix for that is not a tooltip.</li>
 *   <li><b>Indeterminate is not a pass and does not look like one.</b> Where too little of a
 *       cohort carries an identifiable contributor, concentration is understated by construction.
 *       It must render as its own answer, distinct from both met and not met.</li>
 *   <li><b>Depth is not a populated period, and a comparison needs both of its periods.</b> A
 *       window can be unavailable while the cohort is plenty old, and a comparison can be
 *       unavailable while its current period passes. Both have their own column.</li>
 *   <li><b>No score, anywhere.</b> Every verdict is a tally with the actual value beside the
 *       threshold. The moment a single number appears, the argument becomes unauditable.</li>
 * </ol>
 *
 * <h2>Why these are mocked rather than seeded</h2>
 *
 * <p>The arithmetic is asserted against a real database in
 * {@code AnalyticsReadinessIntegrationTest}, in both products. What cannot be asserted there is
 * what a person SEES, and every item above is a rendering decision: a range rendered as a number,
 * an indeterminate rendered as a failure, or a comparison rendered as available are all correct
 * arithmetic shown wrongly.
 */

const OVERVIEW = {
  totals: {
    eligibleManagerRatings: 184,
    contributors: {
      known: 41,
      atMost: 58,
      unattributed: 17,
      breakdown: { anonymous: 11, erased: 4, unlinked: 2 },
      note: "At least the known figure, at most known plus unattributed.",
    },
    ratedManagers: 96,
    ratedContributedManagers: 38,
    liveManagers: 7090,
    contributedManagers: 2390,
    importedManagers: 4700,
    workplaceRatings: 52,
    workplaceContributors: { known: 40, unattributed: 12 },
    interviewRatings: 19,
    interviewContributors: { known: 15, unattributed: 4 },
    recentRatings90d: 31,
    unattributableRatings: 22,
  },
  coverage: {
    totalEligibleRatings: 184,
    attributedToEmployer: { covered: 162, total: 184 },
    industry: { covered: 150, total: 184 },
    roleFamily: { covered: 60, total: 184 },
    seniority: { covered: 58, total: 184 },
    country: { covered: 170, total: 184 },
    attributedToContributor: { covered: 167, total: 184 },
    companiesWithIndustry: { covered: 310, total: 420 },
  },
  freshness: {
    latestSnapshotDate: null,
    earliestSnapshotDate: null,
    publishedSnapshotDays: 0,
    lastRunOutcome: null,
    lastRunFinishedAt: null,
    failedRuns: 0,
    companyStatsUpdatedAt: "2026-12-18T06:00:00Z",
    lastMaintenanceFinishedAt: "2026-12-18T06:01:00Z",
    lastMaintenanceOutcome: "ok",
    reportingTimezone: "UTC",
    currentFiguresAreLive: true,
    note: "The figures on this page are computed live from the source tables.",
  },
  settings: {
    minCohortRatings: 5,
    minCohortContributors: 3,
    attributionCoverageFloor: 0.7,
    reportingTimezone: "UTC",
    note: "The minimum cohort is an internal exploration threshold.",
  },
  productLines: {
    lines: [
      {
        key: "industry_benchmarking",
        label: "Industry benchmarking",
        dimensionTypes: ["industry"],
        buyerCategories: "HR consultancies, leadership development firms and workplace researchers",
        rationale: "Cross-company comparison within an industry.",
        enabled: true,
        criteriaCount: 8,
        demandNote: "Potential buyers, not established buyers.",
      },
      {
        key: "occupational_benchmarking",
        label: "Occupational benchmarking",
        dimensionTypes: ["role_family", "seniority"],
        buyerCategories: "Leadership training providers and professional associations",
        rationale: "Comparison by job family and seniority rather than by employer.",
        enabled: true,
        criteriaCount: 8,
        demandNote: "Potential buyers, not established buyers.",
      },
    ],
    note: "Candidate counts per product line are returned by the dimension endpoints.",
  },
  disclaimer: {
    thresholds: "Initial commercial screening thresholds. Not validated standards, not guarantees of anonymity and not a legal clearance.",
    contributors: "Contributor counts are a range. A complete count does not exist: account erasure severs a contributor from their ratings by design.",
    demand: "Data sufficiency is not demand. Willingness to pay is established through customer conversations and by nothing on this page.",
  },
};

const criterion = (over: Record<string, unknown> = {}) => ({
  id: 1,
  metric: "eligible_ratings",
  label: "Genuine eligible manager ratings",
  comparison: "at_least",
  threshold: 100,
  absoluteAllowance: null,
  actual: 140,
  actualCount: 140,
  status: "met",
  note: null,
  rationale: "Enough ratings that an industry average is not driven by a handful of opinions.",
  ...over,
});

/** Technology is attributed well enough to assess; Retail is not, so its concentration is unanswerable. */
const DIMENSION = {
  dimension: "industry",
  label: "Industry",
  total: 2,
  limit: 100,
  offset: 0,
  productLines: ["industry_benchmarking"],
  cohorts: [
    {
      key: "Technology",
      eligibleRatings: 140,
      contributors: {
        known: 80,
        atMost: 92,
        unattributed: 12,
        breakdown: { anonymous: 8, erased: 3, unlinked: 1 },
        note: "At least the known figure, at most known plus unattributed.",
      },
      ratedManagers: 61,
      distinctCompanies: 24,
      unattributableRatings: 6,
      recentRatings90d: 25,
      monthsWithContributions: 14,
      monthsWithContributions12m: 11,
      earliestRatingAt: "2025-06-01T00:00:00Z",
      latestRatingAt: "2026-12-10T00:00:00Z",
      historicalDepthDays: 565,
      belowMinimumCohort: false,
      averagesWithheld: false,
      averagesWithheldReason: undefined,
      categoryAverages: { communication_style: 3.82, feedback_style: 3.41 },
      concentration: {
        assessable: true,
        attributionCoverage: 0.91,
        attributionCoverageFloor: 0.7,
        attributedRatings: 128,
        eligibleRatings: 140,
        largestContributorRatings: 6,
        largestContributorShare: 0.0469,
        largestCompanyRatings: 22,
        largestCompanyShare: 0.157,
        reason: null,
      },
      coverage: {
        industry: { covered: 140, total: 140 },
        roleFamily: { covered: 55, total: 140 },
        seniority: { covered: 52, total: 140 },
        country: { covered: 133, total: 140 },
        attribution: { covered: 128, total: 140 },
      },
      scoreDistribution: { "1": 4, "2": 11, "3": 38, "4": 59, "5": 28 },
      privacyStatus: "not_assessed",
      verdicts: {
        industry_benchmarking: {
          productLine: "industry_benchmarking",
          met: 7,
          notMet: 1,
          indeterminate: 0,
          total: 8,
          status: "developing",
          criteria: [
            criterion(),
            criterion({
              id: 2, metric: "known_contributors", label: "Distinct known contributors",
              threshold: 75, actual: 80, actualCount: 80,
            }),
            criterion({
              id: 3, metric: "distinct_companies", label: "Distinct contributing companies",
              threshold: 20, actual: 24, actualCount: 24,
            }),
            criterion({
              id: 4, metric: "largest_contributor_share", label: "Largest contributor share",
              comparison: "at_most", threshold: 0.1, absoluteAllowance: 4,
              actual: 0.0469, actualCount: 6,
            }),
            criterion({
              id: 5, metric: "rated_managers", label: "Distinct rated managers",
              threshold: 40, actual: 61, actualCount: 61,
            }),
            criterion({
              id: 6, metric: "historical_depth_days", label: "Historical depth",
              threshold: 90, actual: 565, actualCount: 565,
            }),
            criterion({
              id: 7, metric: "recent_ratings_90d", label: "Recent eligible ratings, last 90 days",
              threshold: 20, actual: 25, actualCount: 25,
            }),
            criterion({
              id: 8, metric: "largest_company_share", label: "Largest company share",
              comparison: "at_most", threshold: 0.25, actual: 0.42, actualCount: 22,
              status: "not_met",
            }),
          ],
        },
      },
    },
    {
      key: "Retail",
      eligibleRatings: 44,
      contributors: {
        known: 9,
        atMost: 40,
        unattributed: 31,
        breakdown: { anonymous: 24, erased: 6, unlinked: 1 },
        note: "At least the known figure, at most known plus unattributed.",
      },
      ratedManagers: 20,
      distinctCompanies: 6,
      unattributableRatings: 16,
      recentRatings90d: 6,
      monthsWithContributions: 5,
      monthsWithContributions12m: 5,
      earliestRatingAt: "2026-02-01T00:00:00Z",
      latestRatingAt: "2026-12-01T00:00:00Z",
      historicalDepthDays: 320,
      belowMinimumCohort: false,
      averagesWithheld: false,
      categoryAverages: { communication_style: 3.1 },
      concentration: {
        assessable: false,
        attributionCoverage: 0.295,
        attributionCoverageFloor: 0.7,
        attributedRatings: 13,
        eligibleRatings: 44,
        largestContributorRatings: 3,
        largestContributorShare: null,
        largestCompanyRatings: 14,
        largestCompanyShare: 0.318,
        reason:
          "Too few of this cohort's ratings carry an identifiable contributor for concentration to "
          + "mean anything. Reported as indeterminate rather than as a pass, because an erased "
          + "contributor's ratings look like several different people.",
      },
      coverage: {
        industry: { covered: 44, total: 44 },
        roleFamily: { covered: 10, total: 44 },
        seniority: { covered: 10, total: 44 },
        country: { covered: 40, total: 44 },
        attribution: { covered: 13, total: 44 },
      },
      scoreDistribution: { "1": 3, "2": 8, "3": 14, "4": 13, "5": 6 },
      privacyStatus: "not_assessed",
      verdicts: {
        industry_benchmarking: {
          productLine: "industry_benchmarking",
          met: 2,
          notMet: 5,
          indeterminate: 1,
          total: 8,
          status: "insufficient",
          criteria: [
            criterion({ actual: 44, actualCount: 44, status: "not_met" }),
            criterion({
              id: 4, metric: "largest_contributor_share", label: "Largest contributor share",
              comparison: "at_most", threshold: 0.1, absoluteAllowance: 4,
              actual: null, actualCount: null, status: "indeterminate",
              note:
                "Only 30% of this cohort's ratings carry an identifiable contributor, below the "
                + "70% floor. Concentration cannot be assessed and is not assumed to pass.",
            }),
          ],
        },
      },
    },
  ],
};

/** A cohort old enough for every window and populated enough for almost none of them. */
const MATURITY = {
  dimension: "industry",
  key: "Technology",
  capability: "Initial quarterly benchmarking",
  span: {
    earliestRatingAt: "2025-06-01T00:00:00Z",
    latestRatingAt: "2026-12-10T00:00:00Z",
    historicalDepthDays: 565,
    eligibleRatings: 140,
    monthsWithContributions: 14,
    monthsSpanned: 19,
  },
  windows: [
    {
      months: 3, label: "3 months", capability: "Initial quarterly benchmarking",
      available: true, status: "available",
      ratingsInWindow: 52, minRatings: 30,
      monthsWithContributions: 3, minMonthsWithContributions: 2,
      contributorsInWindow: { known: 30, unattributed: 4 },
      ratedManagersInWindow: 22,
      unmetReasons: [],
      comparison: {
        available: false,
        previousPeriodRatings: 4,
        previousPeriodMonths: 1,
        previousPeriodSufficient: false,
        reason:
          "The current period is sufficient but the period before it holds only 4 eligible "
          + "ratings across 1 months, so there is nothing sound to compare against.",
      },
    },
    {
      months: 24, label: "24 months", capability: "Two full years of historical comparisons",
      available: false, status: "developing",
      ratingsInWindow: 140, minRatings: 240,
      monthsWithContributions: 14, minMonthsWithContributions: 18,
      contributorsInWindow: { known: 80, unattributed: 12 },
      ratedManagersInWindow: 61,
      unmetReasons: [
        "only 140 of 240 eligible ratings in the window",
        "contributions in only 14 of 18 required months",
      ],
      comparison: {
        available: false,
        previousPeriodRatings: 0,
        previousPeriodMonths: 0,
        previousPeriodSufficient: false,
        reason: "The current period is not yet sufficient.",
      },
    },
  ],
  gaps: [{ longestGapMonths: 3, ranges: [{ from: "2025-09-01", to: "2025-11-01", months: 3 }] }],
  projections: {
    assumptions:
      "A straight line through the last 6 complete months. Assumes the current contribution rate "
      + "continues. No seasonality, campaign or data cleanup is modelled.",
    available: true,
    nextWindowMonths: 24,
    nextWindowLabel: "24 months",
    ratingsPerMonth: 8.5,
    ratingsShortfall: 100,
    monthsToVolume: 12,
    monthsToElapsedHistory: 6,
    projectedDate: "2027-12-18",
    limitedBy: "contribution_volume",
  },
  reconstructedHistory: [
    { bucket: "2026-10-01", partial: false, ratings: 14, knownContributors: 11, unattributed: 3, ratedManagers: 9 },
    { bucket: "2026-11-01", partial: false, ratings: 21, knownContributors: 17, unattributed: 4, ratedManagers: 15 },
    { bucket: "2026-12-01", partial: true,  ratings: 7,  knownContributors: 6,  unattributed: 1, ratedManagers: 6 },
  ],
};

const CRITERIA = {
  criteria: [
    {
      id: 1, productLine: "industry_benchmarking", metric: "eligible_ratings",
      label: "Genuine eligible manager ratings", comparison: "at_least" as const,
      threshold: 100, absoluteAllowance: null,
      rationale: "Enough ratings that an industry average is not driven by a handful of opinions.",
      enabled: true, updatedAt: "2026-12-17T10:00:00Z",
    },
  ],
  productLines: [
    {
      key: "industry_benchmarking", label: "Industry benchmarking",
      dimensionTypes: ["industry"],
      buyerCategories: "HR consultancies, leadership development firms and workplace researchers",
      rationale: "Cross-company comparison within an industry.", enabled: true,
    },
  ],
  maturityWindows: [
    { months: 3, label: "3 months", capability: "Initial quarterly benchmarking", minRatings: 30, minMonthsWithContributions: 2 },
  ],
  settings: OVERVIEW.settings,
  note: "These are initial commercial screening thresholds.",
};

interface Recorded {
  privacy: any[];
  criterionUpdates: any[];
  snapshots: number;
}

async function openReadiness(page: any, opts: {
  overview?: any;
  dimension?: any;
  maturity?: any;
  snapshotResult?: any;
} = {}): Promise<Recorded> {
  const recorded: Recorded = { privacy: [], criterionUpdates: [], snapshots: 0 };

  /*
    AFTER mockAdminPage. It installs one catch-all for /api/admin to avoid LIFO surprises, and
    routes are last-registered-wins, so anything registered before it is never reached.
  */
  await mockAdminPage(page);

  await page.route("**/api/admin/analytics-readiness/dimension**", (r: any) =>
    r.fulfill({ json: opts.dimension ?? DIMENSION }));
  await page.route("**/api/admin/analytics-readiness/maturity**", (r: any) =>
    r.fulfill({ json: opts.maturity ?? MATURITY }));
  await page.route("**/api/admin/analytics-readiness/criteria", (r: any) => {
    if (r.request().method() === "PUT") {
      recorded.criterionUpdates.push(JSON.parse(r.request().postData() ?? "{}"));
      return r.fulfill({ json: CRITERIA.criteria[0] });
    }
    return r.fulfill({ json: CRITERIA });
  });
  await page.route("**/api/admin/analytics-readiness/privacy", (r: any) => {
    const body = JSON.parse(r.request().postData() ?? "{}");
    recorded.privacy.push(body);
    return r.fulfill({ json: { ...body, assessedAt: "2026-12-18T10:00:00Z", reminder: "Privacy readiness is independent of data sufficiency." } });
  });
  await page.route("**/api/admin/analytics-readiness/snapshot", (r: any) => {
    recorded.snapshots += 1;
    return r.fulfill({ json: opts.snapshotResult ?? { date: "2026-12-18", outcome: "ok", rowsWritten: 24 } });
  });
  // Last, and without a trailing wildcard, so the overview does not swallow its own sub-paths.
  await page.route("**/api/admin/analytics-readiness", (r: any) =>
    r.fulfill({ json: opts.overview ?? OVERVIEW }));

  await page.goto("/admin");
  await page.getByTestId("tab-analytics-readiness").click();
  await expect(page.getByTestId("analytics-readiness-panel")).toBeVisible();
  return recorded;
}

test.describe("Analytics readiness", () => {

  test("the panel opens with its disclaimers, not just its numbers", async ({ page }) => {
    await openReadiness(page);

    const disclaimer = page.getByTestId("readiness-disclaimer");
    await expect(disclaimer).toContainText("screening thresholds");
    await expect(disclaimer).toContainText("not guarantees of anonymity");
    await expect(disclaimer).toContainText("Willingness to pay");
  });

  /**
   * A CONTRIBUTOR COUNT IS A RANGE, AND THE PANEL SAYS SO IN WORDS.
   *
   * Erasure severs a contributor from their ratings and mints a different handle per row so they
   * cannot be relinked. 41 is the floor, not the figure, and printing the floor alone would be a
   * claim nothing in the database supports.
   */
  test("the contributor figure is a range, never a single number", async ({ page }) => {
    await openReadiness(page);

    const tile = page.getByTestId("readiness-contributors");
    await expect(tile).toContainText("41 known, up to 58");
    await expect(tile).not.toHaveText(/^Contributors\s*41$/);
  });

  test("both manager populations are shown, never merged into one", async ({ page }) => {
    await openReadiness(page);

    const totals = page.getByTestId("readiness-totals");
    await expect(totals).toContainText("4,700");
    await expect(totals).toContainText("2,390 profiles were submitted by people");
  });

  test("coverage carries its denominator, not just a percentage", async ({ page }) => {
    await openReadiness(page);

    const coverage = page.getByTestId("readiness-coverage");
    await expect(coverage).toContainText("(150/184)");
    await expect(coverage).toContainText("numerator and denominator");
  });

  test("with no published snapshot it says so rather than showing an empty chart", async ({ page }) => {
    await openReadiness(page);
    await expect(page.getByTestId("readiness-freshness"))
      .toContainText("No snapshot has been published yet");
  });

  test("each product line names its potential buyers and says they are only potential", async ({ page }) => {
    await openReadiness(page);

    const panel = page.getByTestId("readiness-product-industry_benchmarking");
    await expect(panel).toContainText("HR consultancies");
    await expect(panel).toContainText("Potential buyers, not established buyers");
  });

  test("a product line shows a candidate count for the cohort kind on screen", async ({ page }) => {
    await openReadiness(page);
    /*
      Neither mocked industry reaches ready, so there is nothing to sell yet and the panel says so
      rather than leaving the reader to infer it from the table.

      This asserted the words "0 candidate". The count is now split into fully met and unresolved,
      because adding those together told a reader there were prospects where some were unanswered
      questions, so the empty case reads "no candidates" instead. Same intent, same guarantee that
      the panel states the absence out loud.
    */
    await expect(page.getByTestId("readiness-candidates-industry_benchmarking"))
      .toContainText("no candidates");
  });

  /**
   * INDETERMINATE IS ITS OWN ANSWER.
   *
   * Retail carries 30 percent attribution coverage, so its concentration figure would be
   * understated by construction. It must not render as a pass, and it must not render as a failure
   * somebody could go and fix either.
   */
  test("concentration reads indeterminate where it cannot be assessed", async ({ page }) => {
    await openReadiness(page);

    await expect(page.getByTestId("readiness-concentration-indeterminate-Retail"))
      .toHaveText("Indeterminate");
    // And the assessable cohort shows a figure instead.
    const technology = page.getByTestId("readiness-cohort-Technology");
    await expect(technology).toContainText("top contributor");
  });

  test("a verdict is a tally with the actual value beside the threshold, never a score", async ({ page }) => {
    await openReadiness(page);

    const row = page.getByTestId("readiness-cohort-Technology");
    await expect(row).toContainText("7 of 8 met");

    await row.click();
    const detail = page.getByTestId("readiness-detail-Technology");
    await expect(detail).toContainText("Genuine eligible manager ratings");
    await expect(detail).toContainText("140 vs at least 100");
    await expect(detail).toContainText("Largest company share");
  });

  test("the indeterminate criterion explains itself in the detail", async ({ page }) => {
    await openReadiness(page);

    await page.getByTestId("readiness-cohort-Retail").click();
    const detail = page.getByTestId("readiness-detail-Retail");
    await expect(detail).toContainText("Indeterminate");
    await expect(detail).toContainText("below the 70% floor");
  });

  test("the unattributed breakdown is shown, because it is why the count is a range", async ({ page }) => {
    await openReadiness(page);

    await page.getByTestId("readiness-cohort-Technology").click();
    await expect(page.getByTestId("readiness-breakdown-Technology"))
      .toContainText("8 anonymous, 3 erased, 1 unlinked");
  });

  /**
   * A WINDOW CAN BE OLD ENOUGH AND STILL UNAVAILABLE.
   *
   * Technology has 565 days of depth, so the 24-month window is not refused for being too young.
   * It is refused for holding 140 of the 240 ratings it needs across 14 of the 18 months it needs,
   * and the panel has to say which.
   */
  test("a window with depth but not volume reads unavailable, with the reason", async ({ page }) => {
    await openReadiness(page);

    await page.getByTestId("readiness-cohort-Technology").click();
    const window24 = page.getByTestId("readiness-window-24");
    await expect(window24).toContainText("Developing");
    await expect(window24).toContainText("140/240");
    await expect(window24).toContainText("14/18");
    await expect(window24).toContainText("only 140 of 240 eligible ratings");
  });

  /**
   * A COMPARISON NEEDS BOTH OF ITS PERIODS.
   *
   * The three-month window is available. Its comparison is not, because the quarter before it
   * holds four ratings. These are two different answers and the panel gives them two columns.
   */
  test("a comparison is unavailable when the previous period is thin, even though the window is available", async ({ page }) => {
    await openReadiness(page);

    await page.getByTestId("readiness-cohort-Technology").click();
    const window3 = page.getByTestId("readiness-window-3");
    await expect(window3).toContainText("Available");

    await expect(page.getByTestId("readiness-comparison-3"))
      .toContainText("nothing sound to compare against");
  });

  test("a projection travels with its assumptions", async ({ page }) => {
    await openReadiness(page);

    await page.getByTestId("readiness-cohort-Technology").click();
    const projection = page.getByTestId("readiness-projection");
    await expect(projection).toContainText("2027-12-18");
    await expect(projection).toContainText("No seasonality, campaign or data cleanup is modelled");
  });

  /**
   * THE RECONSTRUCTION SAYS IT IS A RECONSTRUCTION.
   *
   * It reads the ratings eligible TODAY, so it is revised every time it is recomputed and cannot
   * see what has since been deleted. Drawn as one line with the snapshot series, its early half
   * would silently change whenever a rating was removed.
   */
  test("the reconstructed history is labelled as reconstruction and kept apart from snapshots", async ({ page }) => {
    await openReadiness(page);

    await page.getByTestId("readiness-cohort-Technology").click();
    const caveat = page.getByTestId("readiness-reconstruction-caveat");
    await expect(caveat).toContainText("Reconstructed from the contribution timestamps");
    await expect(caveat).toContainText("never joined to this line");
  });

  test("the chart has one legend entry per series and a readable name for each", async ({ page }) => {
    await openReadiness(page);

    await page.getByTestId("readiness-cohort-Technology").click();
    const legend = page.getByTestId("readiness-legend");
    await expect(legend).toContainText("Eligible ratings");
    await expect(legend).toContainText("Known contributors");
    await expect(legend).toContainText("Rated managers");
  });

  test("privacy defaults to not assessed and is recorded as a person's decision", async ({ page }) => {
    const recorded = await openReadiness(page);

    const row = page.getByTestId("readiness-cohort-Technology");
    await expect(row).toContainText("Not assessed");

    await row.click();
    await page.getByTestId("readiness-privacy-under_review").click();

    await expect.poll(() => recorded.privacy.length).toBeGreaterThan(0);
    expect(recorded.privacy[0]).toMatchObject({
      dimension: "industry", key: "Technology", status: "under_review",
    });
  });

  test("the privacy control states that a threshold is not a clearance", async ({ page }) => {
    await openReadiness(page);

    await page.getByTestId("readiness-cohort-Technology").click();
    await expect(page.getByTestId("readiness-detail-Technology"))
      .toContainText("does not mean data is safe or appropriate to sell");
  });

  test("a threshold can be edited and the change is sent", async ({ page }) => {
    const recorded = await openReadiness(page);

    await page.getByTestId("readiness-toggle-criteria").click();
    const input = page.getByTestId("readiness-threshold-1");
    await expect(input).toBeVisible();
    await input.fill("120");
    await input.blur();

    await expect.poll(() => recorded.criterionUpdates.length).toBeGreaterThan(0);
    expect(recorded.criterionUpdates[0]).toMatchObject({ id: 1, threshold: 120 });
  });

  test("the criteria editor shows each threshold's stored reason", async ({ page }) => {
    await openReadiness(page);

    await page.getByTestId("readiness-toggle-criteria").click();
    await expect(page.getByTestId("readiness-criteria-editor"))
      .toContainText("not driven by a handful of opinions");
  });

  test("a manual capture reports what it wrote", async ({ page }) => {
    const recorded = await openReadiness(page);

    await page.getByTestId("readiness-capture").click();

    await expect.poll(() => recorded.snapshots).toBe(1);
    await expect(page.getByText(/Captured 24 row\(s\)/)).toBeVisible();
  });

  test("a repeat capture on a published date reports skipped, not an error", async ({ page }) => {
    await openReadiness(page, {
      snapshotResult: { date: "2026-12-18", outcome: "skipped" },
    });

    await page.getByTestId("readiness-capture").click();
    await expect(page.getByText(/already published/)).toBeVisible();
  });

  test("switching the cohort kind asks for that kind", async ({ page }) => {
    await openReadiness(page);

    const asked: string[] = [];
    await page.route("**/api/admin/analytics-readiness/dimension**", (r: any) => {
      asked.push(new URL(r.request().url()).searchParams.get("type") ?? "");
      return r.fulfill({ json: { ...DIMENSION, dimension: "role_family", cohorts: [] } });
    });

    await page.getByTestId("readiness-dimension-role_family").click();
    await expect.poll(() => asked).toContain("role_family");
  });

  test("a cohort kind with nothing in it says so rather than rendering an empty table", async ({ page }) => {
    await openReadiness(page, {
      dimension: { ...DIMENSION, total: 0, cohorts: [] },
    });

    await expect(page.getByTestId("readiness-cohorts"))
      .toContainText("No cohort of this kind holds an eligible rating yet");
  });

  test("a cohort below the minimum keeps its counts and loses its averages", async ({ page }) => {
    const small = {
      ...DIMENSION.cohorts[1],
      key: "Tiny",
      eligibleRatings: 2,
      belowMinimumCohort: true,
      averagesWithheld: true,
      averagesWithheldReason: "Fewer than 5 eligible ratings or fewer than 3 known contributors.",
      categoryAverages: null,
    };
    await openReadiness(page, { dimension: { ...DIMENSION, total: 1, cohorts: [small] } });

    const row = page.getByTestId("readiness-cohort-Tiny");
    await expect(row).toContainText("2");

    await row.click();
    const averages = page.getByTestId("readiness-averages-Tiny");
    await expect(averages).toContainText("Withheld");
    await expect(averages).toContainText("too small to average is not too small to count");
  });
});

/*
  ════════════════════════════════════════════════════════════════════════════
  Reading the dashboard: names, intersections, and what a candidate is
  ════════════════════════════════════════════════════════════════════════════
*/
test.describe("the readiness dashboard reads as names and distinctions", () => {

  /**
   * COMPANY COHORTS SHOW THE EMPLOYER, NOT ITS ROW ID.
   *
   * What somebody saw: the Companies view listed employers as 412, 97, 1180. The cohort is keyed
   * by company_id because the benchmark and the privacy verdict are recorded against the id, and
   * the key was the only thing this column had to print. The server now sends the name beside it.
   */
  test("a company cohort is listed by name with the id only on hover", async ({ page }) => {
    const companies = {
      ...DIMENSION,
      dimension: "company",
      label: "Company",
      total: 1,
      cohorts: [{ ...DIMENSION.cohorts[0], key: "412", label: "Globex" }],
    };
    await openReadiness(page, { dimension: companies });

    const row = page.getByTestId("readiness-cohort-412");
    await expect(row).toContainText("Globex");
    await expect(row).not.toContainText("412");
    // Reachable for anybody matching a row against the database, and nowhere else.
    await expect(row.locator("td").first()).toHaveAttribute("title", "id 412");
  });

  test("a cohort with no label still identifies itself by its key", async ({ page }) => {
    const unlabelled = {
      ...DIMENSION,
      total: 1,
      cohorts: [{ ...DIMENSION.cohorts[0], label: undefined }],
    };
    await openReadiness(page, { dimension: unlabelled });

    await expect(page.getByTestId("readiness-cohort-Technology")).toContainText("Technology");
  });

  /**
   * THE INTERSECTION. "How many genuine retail ratings are there in Canada."
   *
   * Both halves go to the server together, and the table says in words what it is showing, because
   * every figure below it is now about an intersection and a reader arriving mid-page has no other
   * way to tell.
   */
  test("narrowing to another cohort sends both halves and says what is on screen", async ({ page }) => {
    const asked: string[] = [];
    await openReadiness(page);

    // Registered after openReadiness, so it wins: routes are last-in-first-served.
    await page.route("**/api/admin/analytics-readiness/dimension**", (r: any) => {
      const url = new URL(r.request().url());
      asked.push(url.search);
      if (url.searchParams.get("type") === "country") {
        return r.fulfill({ json: {
          ...DIMENSION, dimension: "country", label: "Country", total: 1,
          cohorts: [{ ...DIMENSION.cohorts[0], key: "Canada", label: "Canada" }],
        } });
      }
      if (url.searchParams.get("filterKey") === "Canada") {
        return r.fulfill({ json: {
          ...DIMENSION, total: 1,
          filter: { dimension: "country", label: "Country", key: "Canada" },
          cohorts: [{ ...DIMENSION.cohorts[1], eligibleRatings: 9 }],
        } });
      }
      return r.fulfill({ json: DIMENSION });
    });

    await page.getByTestId("readiness-filter-dimension").selectOption("country");
    await expect(page.getByTestId("readiness-filter-key")).toBeEnabled();
    await page.getByTestId("readiness-filter-key").selectOption("Canada");

    await expect(page.getByTestId("readiness-filter-active"))
      .toContainText("Showing industry cohorts within");
    await expect(page.getByTestId("readiness-filter-active")).toContainText("Canada");
    await expect(page.getByTestId("readiness-cohort-Retail")).toContainText("9");

    const narrowed = asked.find(s => s.includes("filterKey"));
    expect(narrowed, "both halves or neither: the server refuses one without the other")
      .toContain("filterType=country");
    expect(narrowed).toContain("filterKey=Canada");
  });

  test("clearing the filter asks again without it", async ({ page }) => {
    const asked: string[] = [];
    await openReadiness(page);
    await page.route("**/api/admin/analytics-readiness/dimension**", (r: any) => {
      const url = new URL(r.request().url());
      asked.push(url.search);
      if (url.searchParams.get("type") === "country") {
        return r.fulfill({ json: {
          ...DIMENSION, dimension: "country", total: 1,
          cohorts: [{ ...DIMENSION.cohorts[0], key: "Canada", label: "Canada" }],
        } });
      }
      return r.fulfill({ json: DIMENSION });
    });

    await page.getByTestId("readiness-filter-dimension").selectOption("country");
    await page.getByTestId("readiness-filter-key").selectOption("Canada");
    await page.getByTestId("readiness-filter-clear").click();

    await expect(page.getByTestId("readiness-filter-active")).toHaveCount(0);
    expect(asked[asked.length - 1]).not.toContain("filterKey");
  });

  test("the cohort kind on screen is not offered as something to narrow by", async ({ page }) => {
    await openReadiness(page);
    const options = await page.getByTestId("readiness-filter-dimension")
      .locator("option").allInnerTexts();
    expect(options).not.toContain("Industries");
    expect(options).toContain("Countries");
  });

  /**
   * A COHORT MEETING EVERY CRITERION IS NOT THE SAME AS ONE NOBODY COULD MEASURE.
   *
   * The tile said "N candidates", which was both added together. A cohort whose concentration is
   * unanswerable is an open question, not a weaker pass, and that figure is the one somebody takes
   * into a commercial conversation.
   */
  test("candidates are split into fully met and unresolved", async ({ page }) => {
    const ready = { ...DIMENSION.cohorts[0], key: "Technology" };
    ready.verdicts = { industry_benchmarking: {
      ...ready.verdicts.industry_benchmarking, met: 8, notMet: 0, indeterminate: 0, status: "ready",
    } };
    const gaps = { ...DIMENSION.cohorts[1], key: "Retail" };
    gaps.verdicts = { industry_benchmarking: {
      ...gaps.verdicts.industry_benchmarking,
      met: 7, notMet: 0, indeterminate: 1, status: "ready_with_gaps",
    } };

    await openReadiness(page, { dimension: { ...DIMENSION, total: 2, cohorts: [ready, gaps] } });

    const met  = page.getByTestId("readiness-candidates-met-industry_benchmarking");
    const open = page.getByTestId("readiness-candidates-gaps-industry_benchmarking");
    await expect(met).toContainText("1 fully met");
    await expect(open).toContainText("1 unresolved");
    // Differentiated by word as well as tint, so it survives a colourblind reader and a print-out.
    await expect(page.getByTestId("readiness-candidates-industry_benchmarking"))
      .not.toContainText("2 candidates");
  });

  test("a product line with nothing to offer says so rather than showing a zero", async ({ page }) => {
    const none = { ...DIMENSION.cohorts[1], key: "Retail" };
    none.verdicts = { industry_benchmarking: {
      ...none.verdicts.industry_benchmarking,
      met: 2, notMet: 6, indeterminate: 0, status: "insufficient",
    } };
    await openReadiness(page, { dimension: { ...DIMENSION, total: 1, cohorts: [none] } });

    await expect(page.getByTestId("readiness-candidates-industry_benchmarking"))
      .toContainText("no candidates");
  });
});
