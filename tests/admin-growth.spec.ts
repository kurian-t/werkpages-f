import { expect, test } from "@playwright/test";
import { mockAdminPage } from "./fixtures";

/**
 * The growth panel on the admin page. ADMIN ONLY, on a page that is admin only.
 *
 * What these tests protect is not that a chart appears. It is that the panel answers the question
 * it was built for - is the product growing, shrinking or holding - without an admin having to
 * read a colour, hover a line, or wonder why today looks like a collapse.
 */

const POINTS = [
  { bucket: "2026-12-09", partial: false, managers: 4, managerReviews: 7, companyReviews: 1 },
  { bucket: "2026-12-10", partial: false, managers: 2, managerReviews: 5, companyReviews: 0 },
  { bucket: "2026-12-11", partial: false, managers: 6, managerReviews: 9, companyReviews: 3 },
  { bucket: "2026-12-12", partial: false, managers: 0, managerReviews: 0, companyReviews: 0 },
  { bucket: "2026-12-13", partial: false, managers: 3, managerReviews: 4, companyReviews: 2 },
  { bucket: "2026-12-14", partial: false, managers: 5, managerReviews: 8, companyReviews: 1 },
  { bucket: "2026-12-15", partial: true,  managers: 1, managerReviews: 2, companyReviews: 0 },
];

const AVERAGES = {
  week:    { days: 7,  managers: { current: 21, previous: 14 },
                       managerReviews: { current: 35, previous: 36 },
                       companyReviews: { current: 7,  previous: 12 } },
  month:   { days: 30, managers: { current: 60, previous: 55 },
                       managerReviews: { current: 120, previous: 118 },
                       companyReviews: { current: 20, previous: 0 } },
  quarter: { days: 90, managers: { current: 150, previous: 150 },
                       managerReviews: { current: 300, previous: 280 },
                       companyReviews: { current: 0,  previous: 0 } },
};

/** Opens the admin page with the growth endpoint mocked, and records what range was asked for. */
async function openGrowth(page: any) {
  await mockAdminPage(page);

  const asked: string[] = [];
  // Registered AFTER mockAdminPage's catch-all, because routes match in reverse order.
  await page.route("**/api/admin/growth*", (route: any) => {
    const range = new URL(route.request().url()).searchParams.get("range") ?? "";
    asked.push(range);
    return route.fulfill({
      json: { range, bucket: range === "year" ? "month" : range === "quarter" ? "week" : "day",
              points: POINTS, averages: AVERAGES },
    });
  });

  await page.goto("/admin");
  await page.getByRole("button", { name: /^growth$/i }).click();
  await expect(page.getByTestId("growth-panel")).toBeVisible();
  return asked;
}

test.describe("the growth panel", () => {
  test("names all three lines in text, so identity is never carried by colour alone", async ({ page }) => {
    await openGrowth(page);

    /*
      Two of the three light-mode hues sit under 3:1 contrast against a white surface. They are
      legible as lines and marginal as colours, so every series has to be named in the product's
      own text ink beside its swatch.
    */
    const legend = page.getByTestId("growth-legend");
    await expect(legend).toContainText("Managers added");
    await expect(legend).toContainText("Manager ratings");
    await expect(legend).toContainText("Company reviews");
  });

  test("the range buttons ask the server for that range", async ({ page }) => {
    const asked = await openGrowth(page);

    await page.getByTestId("growth-range-quarter").click();
    await expect.poll(() => asked.at(-1)).toBe("quarter");

    await page.getByTestId("growth-range-year").click();
    await expect.poll(() => asked.at(-1)).toBe("year");

    // And the chosen one is announced, not merely coloured.
    await expect(page.getByTestId("growth-range-year")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("growth-range-month")).toHaveAttribute("aria-pressed", "false");
  });

  test("the panel opens on the month, so one range is always loaded", async ({ page }) => {
    const asked = await openGrowth(page);
    expect(asked[0]).toBe("month");
  });

  /*
    REGRESSION IN WAITING: the period in progress.

    The last bucket is always part of a day, week or month and is therefore always lower than the
    ones before it. Drawn without a word of explanation, every admin who opens this panel sees a
    cliff at the right-hand edge and reads it as contributions falling off. The caveat belongs on
    the chart, where the cliff is.
  */
  test("says the last point is still filling, where the chart is", async ({ page }) => {
    await openGrowth(page);
    await expect(page.getByTestId("growth-panel"))
      .toContainText(/period in progress and is still filling/i);
  });

  test("every average is shown against the window before it, in words", async ({ page }) => {
    await openGrowth(page);

    const week = page.getByTestId("growth-average-week");
    await expect(week).toContainText("Last 7 days");
    // 21 managers over 7 days.
    await expect(week).toContainText("3.0");
    // 21 against 14 is half as much again.
    await expect(page.getByTestId("growth-trend-week-managers")).toContainText("+50%");
    // 35 against 36 is noise, and must not be reported as a decline.
    await expect(page.getByTestId("growth-trend-week-managerReviews")).toContainText("holding");
    // 7 against 12 is a real fall.
    await expect(page.getByTestId("growth-trend-week-companyReviews")).toContainText("-42%");
  });

  test("does not report a percentage where there is nothing to compare with", async ({ page }) => {
    await openGrowth(page);

    // 20 company reviews this month against none last month: there is no percentage increase
    // from zero, and printing one would be arithmetic theatre.
    await expect(page.getByTestId("growth-trend-month-companyReviews"))
      .toContainText("none in the period before");
    // Nothing in either quarter window is not a trend, and must not read as steady activity.
    await expect(page.getByTestId("growth-trend-quarter-companyReviews"))
      .toContainText("nothing in either period");
  });

  test("every number is readable without the chart at all", async ({ page }) => {
    await openGrowth(page);

    await expect(page.getByTestId("growth-table")).toHaveCount(0);
    await page.getByTestId("growth-table-toggle").click();

    const table = page.getByTestId("growth-table");
    await expect(table).toBeVisible();
    // The day nobody contributed is a row of zeros, not a missing row.
    await expect(table).toContainText("12 December 2026");
    // And the part-period is marked here too, for anyone reading the numbers rather than the lines.
    await expect(table).toContainText("(in progress)");
    await expect(table.getByRole("row")).toHaveCount(POINTS.length + 1);
  });
});
