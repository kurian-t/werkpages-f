import { describe, expect, it } from "vitest";

import { Cohort, countCandidates } from "./analyticsReadiness";

/**
 * The readiness helpers that turn a server tally into something a reader can act on.
 *
 * These are the pure parts: what counts as a candidate, and how a verdict is worded. The figures
 * themselves come from the server and are tested against a real database in
 * AnalyticsReadinessIntegrationTest.
 */

/** A cohort carrying nothing but the verdict under test. */
function cohortWith(status: string, productLine = "industry_benchmarking"): Cohort {
  return {
    key: "Technology",
    verdicts: {
      [productLine]: {
        productLine,
        met: 0,
        notMet: 0,
        indeterminate: 0,
        total: 0,
        status: status as never,
        criteria: [],
      },
    },
  } as unknown as Cohort;
}

describe("countCandidates", () => {
  /*
    THE BUG THIS PINS.

    This returned a single number: ready and ready_with_gaps added together. So a cohort meeting
    every criterion counted exactly the same as one whose concentration could not be measured at
    all, and the product tile said "12 candidates" when some unknown number of the twelve were
    open questions rather than prospects. That figure is the one somebody carries into a commercial
    conversation, which is why the two must never be summed into it.
  */
  it("keeps fully met apart from unresolved", () => {
    const counted = countCandidates([
      cohortWith("ready"),
      cohortWith("ready"),
      cohortWith("ready_with_gaps"),
    ], "industry_benchmarking");

    expect(counted.met).toBe(2);
    expect(counted.withGaps).toBe(1);
    expect(counted.total).toBe(3);
  });

  it("counts neither a developing nor an insufficient cohort", () => {
    const counted = countCandidates([
      cohortWith("developing"),
      cohortWith("insufficient"),
    ], "industry_benchmarking");

    expect(counted).toEqual({ met: 0, withGaps: 0, total: 0 });
  });

  it("ignores a cohort that was never judged against this product line", () => {
    const counted = countCandidates(
      [cohortWith("ready", "occupational_benchmarking")],
      "industry_benchmarking",
    );

    expect(counted.total).toBe(0);
  });

  it("reports zero of each rather than nothing for an empty list", () => {
    expect(countCandidates([], "industry_benchmarking"))
      .toEqual({ met: 0, withGaps: 0, total: 0 });
  });
});
