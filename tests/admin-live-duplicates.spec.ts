import { test, expect } from "./base";
import { mockAdminPage } from "./fixtures";

/**
 * A LIVE PROFILE THAT DUPLICATES ANOTHER LIVE PROFILE.
 *
 * ## The gap
 *
 * `findLiveLookalikes` always matched `approval_status IN ('approved','ghost')` on the far side,
 * so its suggestions were always published profiles. But the only caller passed PENDING ids, so
 * the question "does this live profile duplicate another live profile" was asked nowhere in the
 * product.
 *
 * That is the population duplicate detection exists for. Two live profiles for one person each
 * collect ratings and split that person's average between them, and each one looks perfectly
 * reasonable on its own, so nothing surfaced the pair. A moderator had to notice by eye.
 *
 * ## What is asserted
 *
 * The suggestion appears on the live row, says how far apart the names are and how many ratings
 * the other profile carries, and offers a way to look at it. It offers; it never decides. Merging
 * two PUBLISHED profiles is a different operation from absorbing a submission that was never
 * public, so the row sends that decision to the merge tool rather than doing it inline.
 */
const LIVE_WITH_TWIN = {
  id: 9001,
  name: "Jordan Nicolson",
  company: "Acme Corp",
  companyId: 501,
  title: "Engineering Manager",
  logoUrl: null,
  overallRating: 4.1,
  reviewsCount: 3,
  createdAt: "2026-05-01T00:00:00Z",
  country: "United States",
  state: "California",
  city: "San Francisco",
  titleUnlisted: false,
  duplicateCandidates: [
    {
      id: 9002,
      name: "Jordan Nicholson",
      company: "Acme Corp",
      title: "Engineering Manager",
      slug: "jordan-nicholson",
      approvalStatus: "ghost",
      country: "United States",
      state: "California",
      city: "San Francisco",
      logoUrl: null,
      reviewsCount: 7,
      overallRating: 3.4,
      nameDistance: 1,
    },
  ],
};

const LIVE_WITHOUT_TWIN = { ...LIVE_WITH_TWIN, id: 9003, name: "單 Solo", duplicateCandidates: [] };

async function openLiveProfiles(page: any, rows: any[]) {
  await mockAdminPage(page);
  await page.route(/\/api\/admin\/ghost-managers/, (r: any) =>
    r.fulfill({ json: { data: rows, limit: 50, offset: 0 } }));
  await page.goto("/admin");
  await page.getByRole("button", { name: "Live Profiles" }).click();
}

test.describe("Duplicate suggestions for a published profile", () => {
  test("the live row names the profile it may duplicate, with the evidence", async ({ page }) => {
    await openLiveProfiles(page, [LIVE_WITH_TWIN]);

    const panel = page.getByTestId("live-duplicate-candidates");
    await expect(panel).toBeVisible({ timeout: 10_000 });
    await expect(panel).toContainText("Jordan Nicholson");
    // The distance said plainly: "similar" and "identical" are a different decision.
    await expect(panel).toContainText("1 character different");
    await expect(panel).toContainText("7 ratings");
    // Auto-created is worth knowing before merging: nobody chose to create it.
    await expect(panel).toContainText("auto-created");
  });

  test("it offers a look and sends the merge to the tool built for it", async ({ page }) => {
    await openLiveProfiles(page, [LIVE_WITH_TWIN]);

    /*
      By id, not slug. /manager/:id is the legacy numeric route and redirects to the canonical
      URL itself; a slug in that position asks for a manager whose id is a word, which is how an
      earlier version of the pending panel sent every candidate to "Manager not found".
    */
    await expect(page.getByTestId("live-duplicate-open")).toHaveAttribute("href", "/manager/9002");
    await expect(page.getByTestId("live-duplicate-open")).toHaveAttribute("target", "_blank");

    await page.getByTestId("live-duplicate-merge").click();
    // The merge tab, not an inline merge: two published profiles with ratings and shared URLs is
    // not the same decision as absorbing a submission nobody could see.
    await expect(page.getByRole("heading", { name: "Merge Duplicate Managers" }))
      .toBeVisible({ timeout: 10_000 });
  });

  test("a profile with no lookalike shows no panel at all", async ({ page }) => {
    await openLiveProfiles(page, [LIVE_WITHOUT_TWIN]);

    await expect(page.getByTestId("live-duplicate-candidates")).toHaveCount(0);
  });
});
