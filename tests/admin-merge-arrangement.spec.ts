import { test, expect } from "./base";
import { mockAdminPage } from "./fixtures";

/**
 * ARRANGING THE ROLES WHEN TWO PROFILES BECOME ONE.
 *
 * ## What went wrong
 *
 * A manager was in the pending queue with the same name as a published profile but a different
 * employer and title, because the person had changed jobs. Approving it offered the merge, the
 * merge was taken, and the new role appeared nowhere: "no remenance of the new role appeared -
 * just the old one".
 *
 * The role was never deleted. It had no DATES, because a manager record says where somebody works
 * and never since when, so the trajectory applied its documented fallback - no date means older -
 * and drew the just-approved job as the person's oldest position, under a header still naming the
 * employer they had left. Kept in the database, invisible on the page.
 *
 * ## What is asserted here
 *
 * That the admin is asked. Pressing Merge opens an arrangement built from what the merge will
 * actually produce, the roles can be ordered, marked current or past, and dated, and what the
 * admin set is what gets sent. The backend half - that the order, the standing, the dates and the
 * profile header all follow the arrangement - is proved in ManagerMergeIntegrationTest, because
 * only a real database can see it.
 */

const PENDING = {
  id: 7001,
  name: "Priya Raghunathan",
  company: "Globex",
  companyId: 602,
  title: "Depot Manager",
  logoUrl: null,
  overallRating: 0,
  reviewsCount: 0,
  createdAt: "2026-12-01T00:00:00Z",
  country: "Canada",
  titleUnlisted: false,
  reviews: [],
  duplicateCandidates: [
    {
      id: 7002,
      name: "Priya Raghunathan",
      company: "Halverson Logistics",
      title: "Operations Lead",
      slug: "priya-raghunathan",
      approvalStatus: "approved",
      country: "Canada",
      logoUrl: null,
      reviewsCount: 4,
      overallRating: 4.2,
      nameDistance: 0,
    },
  ],
};

/** What the server says the merge will produce: two jobs, neither with a date. */
const PREVIEW = [
  { companyId: 501, company: "Halverson Logistics", title: "Operations Lead",
    periods: 1, startDate: null, endDate: null, standing: "unknown", order: 1, from: "survivor" },
  { companyId: 602, company: "Globex", title: "Depot Manager",
    periods: 1, startDate: null, endDate: null, standing: "unknown", order: 2, from: "absorbed" },
];

async function openArrangement(
  page: any,
  opts: { preview?: any[]; previewStatus?: number; previewError?: string } = {},
) {
  const posted: any[] = [];
  await mockAdminPage(page, { pendingManagers: [PENDING] });

  // Registered AFTER mockAdminPage so it wins: Playwright routes are last-in-first-served, which
  // is what the fixture's single /api/admin handler is written around.
  await page.route(/\/merge\/\d+\/preview/, (r: any) =>
    opts.previewStatus
      ? r.fulfill({ status: opts.previewStatus, json: { error: opts.previewError } })
      : r.fulfill({ json: { data: opts.preview ?? PREVIEW } }));

  await page.route(/\/api\/admin\/managers\/\d+\/merge\/\d+$/, async (r: any) => {
    posted.push(JSON.parse(r.request().postData() ?? "{}"));
    await r.fulfill({ json: { movedReviews: 4, parkedReviews: 0, rolesArranged: 2 } });
  });

  await page.goto("/admin");
  await page.getByTestId("duplicate-candidate-merge").first().click();
  await page.getByTestId("duplicate-candidate-merge-confirm").click();
  return posted;
}

test.describe("The merge asks where the roles go", () => {
  test("pressing Merge opens the arrangement instead of merging", async ({ page }) => {
    const posted = await openArrangement(page);

    await expect(page.getByTestId("merge-arrangement")).toBeVisible({ timeout: 10_000 });
    // THE WHOLE POINT: nothing has been written yet.
    expect(posted).toHaveLength(0);
  });

  test("it lists every role the merged profile will have, and where each came from", async ({ page }) => {
    await openArrangement(page);

    const roles = page.getByTestId("merge-arrangement-role");
    await expect(roles).toHaveCount(2, { timeout: 10_000 });
    await expect(roles.nth(0)).toContainText("Operations Lead");
    await expect(roles.nth(0)).toContainText("already on the profile");
    await expect(roles.nth(1)).toContainText("Depot Manager");
    // Which side asserted it, because that is how an admin recognises the submission's own job.
    await expect(roles.nth(1)).toContainText("from the submission");
  });

  test("the order the admin sets is the order that is sent", async ({ page }) => {
    const posted = await openArrangement(page);
    await expect(page.getByTestId("merge-arrangement")).toBeVisible({ timeout: 10_000 });

    // Move the submission's job above the published one, then merge.
    await page.getByTestId("merge-arrangement-up").nth(1).click();
    await expect(page.getByTestId("merge-arrangement-role").nth(0)).toContainText("Depot Manager");
    await page.getByTestId("merge-arrangement-confirm").click();

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0].roles.map((r: any) => [r.title, r.order]))
      .toEqual([["Depot Manager", 1], ["Operations Lead", 2]]);
  });

  test("the current role and the past one are sent as the admin marked them", async ({ page }) => {
    const posted = await openArrangement(page);
    await expect(page.getByTestId("merge-arrangement")).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("merge-arrangement-standing").nth(0).selectOption("past");
    await page.getByTestId("merge-arrangement-standing").nth(1).selectOption("current");
    await page.getByTestId("merge-arrangement-confirm").click();

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0].roles.map((r: any) => [r.title, r.standing]))
      .toEqual([["Operations Lead", "past"], ["Depot Manager", "current"]]);
  });

  test("choosing a second current role un-chooses the first", async ({ page }) => {
    // Rather than letting two be marked and the merge refuse at the end. The server still checks.
    const posted = await openArrangement(page);
    await expect(page.getByTestId("merge-arrangement")).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("merge-arrangement-standing").nth(0).selectOption("current");
    await page.getByTestId("merge-arrangement-standing").nth(1).selectOption("current");
    await page.getByTestId("merge-arrangement-confirm").click();

    await expect.poll(() => posted.length).toBe(1);
    const currents = posted[0].roles.filter((r: any) => r.standing === "current");
    expect(currents).toHaveLength(1);
    expect(currents[0].title).toBe("Depot Manager");
  });

  test("dates the admin knows are sent, and a blank one is omitted rather than sent empty", async ({ page }) => {
    const posted = await openArrangement(page);
    await expect(page.getByTestId("merge-arrangement")).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("merge-arrangement-start").nth(0).fill("2018-03-01");
    await page.getByTestId("merge-arrangement-end").nth(0).fill("2023-09-30");
    await page.getByTestId("merge-arrangement-start").nth(1).fill("2023-10-01");
    await page.getByTestId("merge-arrangement-confirm").click();

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0].roles[0]).toMatchObject({
      title: "Operations Lead", startDate: "2018-03-01", endDate: "2023-09-30",
    });
    expect(posted[0].roles[1]).toMatchObject({ title: "Depot Manager", startDate: "2023-10-01" });
    /*
      An untouched date input submits "", and sending that as a date would either be refused or,
      worse, read as "clear what is recorded". It is left out instead.
    */
    expect(posted[0].roles[1]).not.toHaveProperty("endDate");
  });

  test("a role that ends before it starts cannot be merged", async ({ page }) => {
    const posted = await openArrangement(page);
    await expect(page.getByTestId("merge-arrangement")).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("merge-arrangement-start").nth(0).fill("2023-01-01");
    await page.getByTestId("merge-arrangement-end").nth(0).fill("2019-01-01");

    await expect(page.getByTestId("merge-arrangement-backwards")).toBeVisible();
    await expect(page.getByTestId("merge-arrangement-confirm")).toBeDisabled();
    expect(posted).toHaveLength(0);
  });

  test("a role recorded as several periods says why its dates are locked", async ({ page }) => {
    /*
      One employer and title can be two jobs - somebody leaves and returns - and one pair of dates
      cannot describe both. The server refuses it rather than giving two live periods the same
      start day, so the inputs are disabled instead of letting somebody fill in a doomed form.
    */
    await openArrangement(page, {
      preview: [{ ...PREVIEW[0], periods: 2 }, PREVIEW[1]],
    });
    await expect(page.getByTestId("merge-arrangement")).toBeVisible({ timeout: 10_000 });

    await expect(page.getByTestId("merge-arrangement-periods")).toContainText("2 separate periods");
    await expect(page.getByTestId("merge-arrangement-start").nth(0)).toBeDisabled();
    // The order and the standing are still editable, because those still apply.
    await expect(page.getByTestId("merge-arrangement-standing").nth(0)).toBeEnabled();
  });

  test("a refusal from the preview is shown, and nothing can be merged behind it", async ({ page }) => {
    /*
      The preview runs the real merge and rolls it back, so a refusal here is the refusal the merge
      itself would give. Finding out now is the honest moment.
    */
    const posted = await openArrangement(page, {
      previewStatus: 409,
      previewError: "\"Nowhere Freight Ltd\" is not a company on the platform.",
    });

    await expect(page.getByTestId("merge-arrangement-error"))
      .toContainText("Nowhere Freight Ltd", { timeout: 10_000 });
    await expect(page.getByTestId("merge-arrangement-confirm")).toBeDisabled();
    expect(posted).toHaveLength(0);
  });

  test("cancelling writes nothing", async ({ page }) => {
    const posted = await openArrangement(page);
    await expect(page.getByTestId("merge-arrangement")).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("merge-arrangement-cancel").click();

    await expect(page.getByTestId("merge-arrangement")).toBeHidden();
    expect(posted).toHaveLength(0);
  });

  test("two profiles with no roles on record say so rather than showing an empty list", async ({ page }) => {
    await openArrangement(page, { preview: [] });

    await expect(page.getByTestId("merge-arrangement-empty"))
      .toContainText("nothing to arrange", { timeout: 10_000 });
    // Still mergeable: the ratings move whether or not there is a role to place.
    await expect(page.getByTestId("merge-arrangement-confirm")).toBeEnabled();
  });
});
