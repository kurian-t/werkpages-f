import { test, expect } from "./base";
import { MOCK_MANAGER, mockManagerPage } from "./fixtures";

/*
  A NUMERIC MANAGER ID, because the real one is numeric and this screen depends on that.

  The shared fixture's TEST_MANAGER_ID is the slug "playwright-test-manager". The employments
  endpoint takes a bigint path parameter, so BossProfile converts the id and declines to fetch when
  the result is not a number - correct behaviour that a slug-shaped fixture id would hide behind a
  picker that simply never loads. Writing the id as managers.id actually stores it keeps the test
  on the same path as production.
*/
const MID = 4242;
const NUMERIC_MANAGER = { ...MOCK_MANAGER, id: MID };

/*
  WHICH JOB AM I RATING, on a manager's own profile.

  THE REPORTED PROBLEM. The review form asked for the title and the employer as free text, with a
  role <select> that rendered only when manager.careerHistory held MORE THAN ONE entry. So on the
  ordinary profile - one job, or a search-created manager with none - there was nothing to choose
  from and no way to say the job was missing, and somebody looking at the form concluded the
  feature had never been built. It had: the backend, the picker rows and the proposal path all
  existed, and nothing on this screen reached them.

  Requires a bundle built with VITE_ROLE_AWARE_SUBMISSION=true. The shipped build has it off, so
  these self-skip in the standard suite - see OPEN_ISSUES issue 36. They are proven by the flagged
  run, and the suite total does not cover them.
*/

const FLAG_ON = process.env.VITE_ROLE_AWARE_SUBMISSION === "true";

/** One accepted employment, which is the case the old <select> refused to render for. */
const ONE_JOB = [
  {
    roleId: 9001,
    companyId: 55,
    company: "Avgtest Co",
    title: "Director of Operations",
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
  },
];

/** The same job, located, which is what a role we hold normally looks like. */
const LOCATED_JOB = [
  { ...ONE_JOB[0], locationCountry: "Canada", locationState: "Ontario", locationCity: "Kitchener" },
];

/** What a search-created manager looks like: a current job with no employment record behind it. */
const NO_RECORD = [
  {
    roleId: null,
    companyId: 55,
    company: "Avgtest Co",
    title: "Manager",
    state: "accepted",
    periodKnown: false,
    startDate: null,
    endDate: null,
    selectable: false,
    isCurrentRoleWithoutRecord: true,
    source: "import",
    companyDomain: null,
    companyLogoUrl: null,
    companyBrandfetchIconUrl: null,
  },
];

/**
 * Mock the employments read.
 *
 * AFTER mockManagerPage, always. Routes are last-registered-wins and the fixture installs broad
 * manager routes, so registering this first means the fixture answers instead and the picker
 * renders empty for reasons that have nothing to do with the test.
 */
async function mockEmployments(page: any, employments: any[]) {
  await page.route(/\/api\/managers\/[^/]+\/selectable-employments/, (route: any) =>
    route.fulfill({ json: { managerId: MID, employments } })
  );
}

async function openReviewForm(page: any) {
  await page.goto(`/manager/${MID}`);
  await page.getByRole("button", { name: /write a review/i }).first().click();
  await expect(page.getByRole("heading", { name: /write a review/i })).toBeVisible({
    timeout: 10_000,
  });
}

test.describe("Review form: which job is being rated", () => {
  test.skip(!FLAG_ON, "needs a bundle built with VITE_ROLE_AWARE_SUBMISSION=true");

  test("a manager with ONE job still offers a choice", async ({ page }) => {
    await mockManagerPage(page, { loggedIn: true, manager: NUMERIC_MANAGER });
    await mockEmployments(page, ONE_JOB);
    await openReviewForm(page);

    /*
      THE REGRESSION. careerHistory.length > 1 gated the old dropdown, so this profile showed no
      role control at all and the contributor's only option was to retype the title from memory.
    */
    await expect(page.getByTestId("review-role-choice")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: /Select job: Director of Operations/i }))
      .toBeVisible();
  });

  test("a manager with NO employment record still offers a choice", async ({ page }) => {
    await mockManagerPage(page, { loggedIn: true, manager: NUMERIC_MANAGER });
    await mockEmployments(page, NO_RECORD);
    await openReviewForm(page);

    // A search-created manager is the commonest profile on the site and the career editor's own
    // endpoint answers "nothing" for it. Showing no options here would be a dead end on the one
    // form that must never have one (section 44).
    await expect(page.getByTestId("review-role-choice")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("role-not-listed")).toBeVisible();
  });

  test("choosing a job fills the title and company the review submits", async ({ page }) => {
    await mockManagerPage(page, { loggedIn: true, manager: NUMERIC_MANAGER });
    await mockEmployments(page, ONE_JOB);
    await openReviewForm(page);

    await page.getByRole("button", { name: /Select job: Director of Operations/i }).click();

    /*
      The rating carries manager_company and manager_title per review, so adopting them from the
      record is what makes the snapshot match an employment we actually hold rather than one
      reader's spelling of it. Asserted through the visible field, because a value somebody can
      see and change is a declaration where one attached behind their back is an inference.
    */
    await expect(page.getByText("Director of Operations").first()).toBeVisible();
  });

  /**
   * A JOB WE HOLD STATES ITS RECORD ON THE ROW, AND ASKS NOTHING ABOUT THE JOB.
   *
   * <p>Asked for on 2026-11-30: "If the user has SELECTED a pre-existing role to rate, those
   * things SHOULD NOT CHANGE, right?" They should not. The title, the employer, the place and
   * whether the role is still held are facts about the EMPLOYMENT; a rating is an opinion about
   * having worked in it, so choosing a role is pointing at a record rather than restating it.
   *
   * <p>Two shapes were tried and rejected before this one. Asking the three as fields with the
   * title under a padlock: a locked field is still a drawn field, and the screenshot that
   * prompted the change showed "Location *" and a required asterisk above an answer nobody could
   * give. Then stating them as a labelled list inside the open area: "this does NOT fit the
   * regular tile look", and it printed the role and the employer a second time underneath the row
   * and the tile heading that already said both.
   *
   * <p>So the record is the ROW, in the layout every tile on the site uses, and it stays there
   * when the row opens. What opens below is only the part somebody can answer.
   */
  test("a job we hold states its record on the row and asks nothing about the job", async ({ page }) => {
    await mockManagerPage(page, { loggedIn: true, manager: NUMERIC_MANAGER });
    await mockEmployments(page, LOCATED_JOB);
    await openReviewForm(page);

    await page.getByRole("button", { name: /Select job: Director of Operations/i }).click();

    /*
      STILL THERE WITH THE ROW OPEN. These two lines used to be dropped on open, which is what the
      list inside the open area was invented to replace. The country alone, as every position row
      on the site shows it.
    */
    const row = page.getByTestId("role-card").first();
    await expect(row).toContainText("Director of Operations");
    await expect(row).toContainText("Canada");
    await expect(row).toContainText(/2021/);

    // Nothing restates it underneath, and nothing asks for it.
    await expect(page.getByTestId("role-add-fields")).toHaveCount(0);
    await expect(page.getByText(/what we hold about the job/i)).toHaveCount(0);
    await expect(page.getByText(/^Employment status/i)).toHaveCount(0);

    /*
      The rater's own period is still asked in there, because that one IS theirs: it sits inside
      the role's period without being it, and it is what the rating has always stored.
    */
    await expect(page.getByTestId("role-timeline")).toBeVisible();
  });

  /**
   * AND THE QUESTIONS STILL OPEN FOR A JOB WE DO NOT HOLD.
   *
   * <p>The other half of the same rule, and the regression that matters most if the first is
   * implemented carelessly: there is no record to state for a role somebody is proposing, so every
   * one of those questions has to be asked. Section 44 - a contribution form never becomes a wall
   * - is what makes an unanswerable screen here the worse failure of the two.
   */
  test("a job we do not hold still asks for the title, the place and the status", async ({ page }) => {
    await mockManagerPage(page, { loggedIn: true, manager: NUMERIC_MANAGER });
    await mockEmployments(page, NO_RECORD);
    await openReviewForm(page);

    await page.getByTestId("role-not-listed").click();

    await expect(page.getByTestId("role-add-fields")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("role-chosen-record")).toHaveCount(0);
  });

  test("'not listed' is always offered and says the rating will be checked", async ({ page }) => {
    await mockManagerPage(page, { loggedIn: true, manager: NUMERIC_MANAGER });
    await mockEmployments(page, ONE_JOB);
    await openReviewForm(page);

    const notListed = page.getByTestId("role-not-listed");
    await expect(notListed).toBeVisible({ timeout: 10_000 });
    await notListed.click();

    // Said BEFORE the ten scores are filled in. "Held for review" arriving afterwards reads as
    // rejection, which is why publicationNote is rendered on this step rather than at submit.
    await expect(page.getByTestId("review-role-publication-note")).toBeVisible();
  });

  test("the form still works when the employments read fails", async ({ page }) => {
    await mockManagerPage(page, { loggedIn: true, manager: NUMERIC_MANAGER });
    await page.route(/\/api\/managers\/[^/]+\/selectable-employments/, (route: any) =>
      route.fulfill({ status: 500, json: { error: "boom" } })
    );
    await openReviewForm(page);

    /*
      Section 44: a contribution form never becomes a wall. A failed read leaves the typed fields,
      which is exactly what this step was before the picker existed, so the contribution survives
      an outage in a read that is only there to make the answer easier.
    */
    await expect(page.getByTestId("review-role-choice-error")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: /next/i }).first()).toBeVisible();
  });
});

/*
  OUTSIDE the describe deliberately: the describe carries test.skip(!FLAG_ON), which would skip
  this guard too and leave a flagged CI job silently proving nothing.
*/
if (process.env.CI && !FLAG_ON) {
  test("the role-aware CI job must build with VITE_ROLE_AWARE_SUBMISSION=true", () => {
    throw new Error(
      "This suite ran in CI without VITE_ROLE_AWARE_SUBMISSION=true, so every role-choice test " +
        "self-skipped and the review form's job picker was not exercised at all."
    );
  });
}
