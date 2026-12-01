import { test, expect } from "./base";
import { MOCK_EXISTING_REVIEW, MOCK_MANAGER, mockManagerPage } from "./fixtures";

/**
 * WHICH ROLE AM I RATING, ASKED ONCE.
 *
 * <p>Asked for on 2026-11-30, after watching the form ask a question that had just been answered:
 * "when we select this, I do not think we should be showing all the other options for rating at
 * this point, because the user has explicitly picked one".
 *
 * <p>The menu on the profile is the picker now, for a first rating as much as for an edit. Which
 * role somebody held is a question with a short list of answers, and this page already asks that
 * kind of question with a menu. The form's own picker remains for the two cases the menu cannot
 * settle: a role we hold no record of, and a restored draft that nothing outside the form chose
 * anything for.
 *
 * <p>Requires a bundle built with VITE_ROLE_AWARE_SUBMISSION=true, like every other spec covering
 * this flow. The shipped build has it off, so these self-skip in the standard suite - see
 * OPEN_ISSUES issue 36 - and the headline suite total does not cover them.
 */

/* A numeric id, because the employments endpoint takes a bigint and BossProfile declines to fetch
   when the slug-shaped fixture id will not convert. See review-role-choice.spec.ts. */
const MID = 4242;
const NUMERIC_MANAGER = { ...MOCK_MANAGER, id: MID };

const FLAG_ON = process.env.VITE_ROLE_AWARE_SUBMISSION === "true";

const role = (roleId: number, title: string, company = "Avgtest Co", companyId = 55) => ({
  roleId,
  companyId,
  company,
  title,
  state: "accepted",
  periodKnown: true,
  startDate: "2021-03-01",
  endDate: null,
  selectable: true,
  isCurrentRoleWithoutRecord: false,
  source: "contributor",
  companyDomain: null,
  companyLogoUrl: null,
  companyBrandfetchIconUrl: null,
});

const TWO_JOBS = [
  role(9001, "Director of Operations"),
  role(9002, "Shift Lead"),
];

/** AFTER mockManagerPage, always: routes are last-registered-wins. */
async function mockEmployments(page: any, employments: any[]) {
  await page.route(/\/api\/managers\/[^/]+\/selectable-employments/, (route: any) =>
    route.fulfill({ json: { managerId: MID, employments } })
  );
}

async function openProfile(page: any, employments: any[]) {
  await mockManagerPage(page, { loggedIn: true, manager: NUMERIC_MANAGER });
  await mockEmployments(page, employments);
  await page.goto(`/manager/${MID}`);
  await expect(page.getByRole("button", { name: /write a review/i }).first())
    .toBeVisible({ timeout: 10_000 });
}

test.describe("Choosing the role before the form opens", () => {
  test.skip(!FLAG_ON, "needs a bundle built with VITE_ROLE_AWARE_SUBMISSION=true");

  test("the rate button offers the roles by name instead of opening the form", async ({ page }) => {
    await openProfile(page, TWO_JOBS);

    await page.getByRole("button", { name: /write a review/i }).first().click();

    const menu = page.getByTestId("review-menu");
    await expect(menu).toBeVisible({ timeout: 10_000 });
    await expect(menu.getByTestId("review-menu-role")).toHaveCount(2);
    await expect(menu.getByTestId("review-menu-unlisted")).toBeVisible();
    /*
      Nobody has rated anything yet, so there is no list of reviews to edit above the roles. The
      heading that introduces that list used to render over an empty one.
    */
    await expect(menu.getByText(/your reviews/i)).toHaveCount(0);
    // The form has not opened: the question is being asked, not answered twice.
    await expect(page.getByTestId("review-role-choice")).toHaveCount(0);
  });

  test("picking a role opens the form on that role and nothing else", async ({ page }) => {
    await openProfile(page, TWO_JOBS);
    await page.getByRole("button", { name: /write a review/i }).first().click();

    await page.getByTestId("review-menu-role").filter({ hasText: "Shift Lead" }).click();

    const picker = page.getByTestId("review-role-choice");
    await expect(picker).toBeVisible({ timeout: 10_000 });
    /*
      THE WHOLE POINT. Re-listing every role here asks what the menu has just answered, and leaves
      the answer one stray click away from being changed into one they did not mean.
    */
    await expect(picker.getByTestId("role-card")).toHaveCount(1);
    await expect(picker.getByTestId("role-card")).toContainText("Shift Lead");
    await expect(picker.getByTestId("role-add-role")).toHaveCount(0);
    await expect(page.getByTestId("role-add-tile")).toHaveCount(0);
    // Chosen, and open on the one question a recorded role still has to ask.
    await expect(picker.getByTestId("role-timeline")).toBeVisible();
  });

  /**
   * "A ROLE THAT ISN'T LISTED" SHOWS WHAT IS LISTED.
   *
   * <p>It briefly opened an add-only screen, on the reasoning that the menu had just offered these
   * roles and they were turned down. Asked for on 2026-11-30: show them anyway, with the add
   * paths, and say which ones are already rated.
   *
   * <p>Both halves matter. Somebody looking for a missing role has to see what IS held to be sure
   * theirs is not among it - and the role they are hunting for may be one they have already rated,
   * which the menu leaves out by design, so an add-only screen answered "it isn't there" when the
   * truth was "it is, and it is yours".
   */
  test("'a role that isn't listed' shows the recorded roles, the add paths, and which roles are spoken for", async ({ page }) => {
    await mockManagerPage(page, {
      loggedIn: true,
      manager: NUMERIC_MANAGER,
      // One of the two jobs below, already rated by this reader.
      existingUserReviews: [{
        ...MOCK_EXISTING_REVIEW,
        managerTitle: "Shift Lead",
        managerCompany: "Avgtest Co",
      }],
    });
    await mockEmployments(page, TWO_JOBS);
    await page.goto(`/manager/${MID}`);

    await page.getByRole("button", { name: /edit your review/i }).first().click();
    await page.getByTestId("review-menu-unlisted").click();

    const picker = page.getByTestId("review-role-choice");
    await expect(picker).toBeVisible({ timeout: 10_000 });

    // Every recorded role, not just the ones still open to rating.
    await expect(picker.getByTestId("role-card")).toHaveCount(2);
    // The rated one says so, and cannot be chosen into a refusal two steps later.
    const rated = picker.getByTestId("role-card").filter({ hasText: "Shift Lead" });
    await expect(rated.getByTestId("role-card-rated")).toBeVisible();
    await expect(rated).toHaveAttribute("aria-disabled", "true");
    // The other is still an answer.
    await expect(picker.getByTestId("role-card").filter({ hasText: "Director of Operations" }))
      .not.toHaveAttribute("aria-disabled", "true");
    // And both ways of adding one remain.
    await expect(picker.getByTestId("role-add-role")).toHaveCount(1);
    await expect(page.getByTestId("role-not-listed")).toBeVisible();
  });

  test("a manager with no roles to list goes straight to the form", async ({ page }) => {
    /*
      SECTION 44, and the reason the menu is conditional at all. A search-created manager has no
      employment record, so a menu here would hold one row reading "a role that isn't listed" -
      a click that asks nothing. The form's own picker is the whole question in that case, exactly
      as it was before the menu existed.
    */
    await openProfile(page, []);

    await page.getByRole("button", { name: /write a review/i }).first().click();

    await expect(page.getByTestId("review-role-choice")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("review-menu")).toHaveCount(0);
    // And it is the full picker, so the role can still be described.
    await expect(page.getByTestId("role-not-listed")).toBeVisible();
  });

  /**
   * THE PERIOD CANNOT TRAP SOMEBODY IN A REFUSAL IT WILL NOT LET THEM LEAVE.
   *
   * <p>Reported on 2026-11-30, with a screenshot: "I can't uncheck current box :( I can't select
   * next." They had taken the menu's offer to rate a second role, given a start date and ticked
   * Current, and the period then overlapped the review they already had.
   *
   * <p>Two faults, one screen. The overlap refused the step - a rule the server has never held,
   * and one the menu above actively invites people to break, because working with a manager in
   * two roles at once is ordinary. And the Current box was DISABLED while that refusal stood,
   * which with Current ticked removes the To selects as well: the form refused over a period and
   * left no control on the screen able to change it. The only way out was to abandon the review.
   *
   * <p>Whatever a caller's reason for disabling that box, it can only ever stop it being turned
   * ON. Turning it off is how somebody answers the question differently.
   */
  test("an overlapping period is a caution the reader can act on, not a dead end", async ({ page }) => {
    await mockManagerPage(page, {
      loggedIn: true,
      manager: NUMERIC_MANAGER,
      // Covers Jan 2021 to Dec 2022, so anything open-ended before that overlaps it.
      existingUserReviews: [{ ...MOCK_EXISTING_REVIEW, id: "rv-earlier" }],
    });
    await mockEmployments(page, TWO_JOBS);
    await page.goto(`/manager/${MID}`);

    await page.getByRole("button", { name: /edit your review/i }).first().click();
    await page.getByTestId("review-menu-role").first().click();
    await expect(page.getByTestId("review-role-choice")).toBeVisible({ timeout: 10_000 });

    await page.getByLabel("From month").selectOption("02");
    await page.getByLabel("From year").selectOption("2010");
    const current = page.getByRole("checkbox", { name: "Current" });
    await current.check();

    await expect(page.getByText(/already have a review that overlaps this period/i)).toBeVisible();
    // The way out stays open: the box is still operable, and unticking it brings the To selects
    // back. Both of these were impossible, which is what made the refusal a dead end.
    await expect(current).toBeEnabled();
    await current.uncheck();
    await expect(page.getByLabel("Until month")).toBeVisible();

    // And the overlapping period itself is allowed through, because it is allowed.
    await current.check();
    await page.getByRole("button", { name: "Next" }).first().click();
    await expect(page.getByRole("heading", { name: /rate /i }).first())
      .toBeVisible({ timeout: 10_000 });
  });
});
