/* ROUTINE CI: core submission: the workplace rating form. Tagged @ci; see playwright.config.ts. */
import { test, expect } from "./base";
import { MOCK_USER, answerLocation } from "./fixtures";

/**
 * Rating a workplace, from the first star to the request that leaves.
 *
 * The existing company specs open this page and assert it exists; almost none of it runs. What
 * that leaves unexercised is every part with a decision in it - the per-step validation, the
 * summary rating that is asked rather than derived, the period, the three submit failures, and
 * the session refresh that is the whole reason a rating unlocks the page without a reload.
 *
 * These walk the form the way somebody filling it in does.
 */

const COMPANY = {
  id: 1, name: "Red Hat", slug: "red-hat", industry: "Software", industrySlug: "software",
  logoUrl: null, managerCount: 3, totalReviews: 12, avgRating: 3.9,
  categoryAverages: {}, managers: [],
};

const CATEGORY_LABELS = [
  "Work–life balance", "Compensation & benefits", "Career growth", "Job security",
  "Workload sustainability", "Senior leadership", "Company communication",
  "Flexibility", "Inclusion & belonging", "Tools & resources",
];

type Options = {
  /** null = signed out. */
  user?: unknown;
  mine?: unknown;
  /** Status the POST answers with; 200 means accept. */
  status?: number;
  query?: string;
};

async function openForm(page: any, opts: Options = {}) {
  const { user = { ...MOCK_USER, hasContributed: true }, mine = null, status = 200, query = "" } = opts;

  if (user) {
    await page.addInitScript((u: any) => localStorage.setItem("authUser", JSON.stringify(u)), user);
  }
  await page.route("**/api/auth/me", (r: any) =>
    user ? r.fulfill({ json: user }) : r.fulfill({ status: 401, json: {} }));
  await page.route("**/api/companies/**", (r: any) => r.fulfill({ json: COMPANY }));
  await page.route("**/api/companies/suggest**", (r: any) =>
    r.fulfill({ json: [{ id: 2, name: "Canonical", slug: "canonical" }] }));
  // After the catch-all, so these win.
  await page.route("**/api/companies/*/rating/mine*", (r: any) => r.fulfill({ json: { review: mine } }));
  await page.route("**/api/companies/*/rating", (r: any) =>
    r.request().method() === "POST"
      ? r.fulfill({ status, json: status === 200 ? { success: true } : { error: "nope" } })
      : r.fulfill({ json: { review: mine } }));

  await page.goto(`/companies/red-hat/rate${query}`);
  await expect(page.getByRole("heading", { name: "Rate a Workplace" })).toBeVisible({ timeout: 10_000 });
}

/*
  A complete period. The "Current" box removes the end date; it does not supply a start.

  The dates step uses the shared WorkTimelineFields control now - the same one the manager and
  add-manager forms use - so the questions are "From"/"Until"/"Current" here as well. This form
  used to carry its own month pickers labelled "Start"/"End" with an "I still work here" box, and
  the identical question behaved differently depending on which page you were on.
*/
async function fillPeriod(page: any) {
  await page.getByLabel("From month").selectOption("03");
  await page.getByLabel("From year").selectOption({ index: 3 });
  await page.getByRole("checkbox", { name: /current/i }).check();
  // Required on this step now; the IP prefill that used to satisfy it is gone.
  await answerLocation(page);
}

/*
  The form is three steps, in this order:

    1. "Company information" - which company this rating is about
    2. "When and where"      - the period worked there
    3. "Rate your experience" - the ten categories, the summary rating and the attestation

  The ratings used to be step 1 of 2. They are last now, in step with the manager review form -
  nobody is asked for eleven ratings before being shown what the form is for. Keep the order in
  these two helpers rather than spelled out in each test.
*/

/** Step 1 → step 2. Company information is prefilled from the company being rated. */
async function goToDatesStep(page: any) {
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Step 2 of 3 · Red Hat")).toBeVisible();
}

/** Step 1 → step 3, filling the period on the way. */
async function goToRatingsStep(page: any) {
  await goToDatesStep(page);
  await fillPeriod(page);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Step 3 of 3 · Red Hat")).toBeVisible();
}

/** Ticks the first-hand-experience attestation, which gates submit. */
async function attest(page: any) {
  await page.locator('input[name="attestation"]').check();
}

/** Fills every star row on the ratings step, plus the summary rating. */
async function rateEverything(page: any, stars = 4) {
  for (const label of CATEGORY_LABELS) {
    await page.getByRole("button", { name: `${label}: ${stars} stars` }).click();
  }
  await page.getByRole("button", { name: `Overall: ${stars} stars` }).click();
}

test.describe("Rating a workplace @ci", () => {
  test("the form opens on company information, naming the company being rated", async ({ page }) => {
    await openForm(page);

    await expect(page.getByText("Step 1 of 3 · Red Hat")).toBeVisible();
    await expect(page.getByText("Company *")).toBeVisible();
    await expect(page.getByText("Red Hat").first()).toBeVisible();
  });

  test("every category the dataset needs is asked for", async ({ page }) => {
    // Ten rows, no N/A. A corpus where half the ratings skipped career growth cannot be sliced
    // by career growth.
    await openForm(page);
    await goToRatingsStep(page);

    for (const label of CATEGORY_LABELS) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
  });

  test("the summary rating is asked for, not derived from the ten above", async ({ page }) => {
    /*
      "The pay was poor and it was chaotic, but I loved working there" is a real position, and an
      average of the ten rows erases exactly that. It is a separate question on purpose.
    */
    await openForm(page);
    await goToRatingsStep(page);

    await expect(page.getByText("Overall, how was working here?")).toBeVisible();
    await expect(page.getByText("Your overall take, not an average of the ratings above.")).toBeVisible();
  });

  test("Next is inert until BOTH the location and the period are answered", async ({ page }) => {
    /*
      Reported: Next was solid while "Where did you work?" read "No location set" and the period
      was empty. Clicking it was correctly refused and the errors appeared, so nothing invalid
      could be submitted - but a button that looks usable and does nothing reads as a broken page,
      and AddBoss and AddInterview have both disabled theirs for as long as they have existed.

      Checked one answer at a time, because a gate that passes on either half is the same bug
      wearing a different number: the location is mandatory and so is the start of the period.
    */
    await openForm(page);
    await goToDatesStep(page);

    const next = page.getByRole("button", { name: "Next" });
    await expect(next).toBeDisabled();

    await answerLocation(page);
    await expect(next).toBeDisabled();

    await page.getByLabel("From month").selectOption("03");
    await page.getByLabel("From year").selectOption({ index: 3 });
    await page.getByRole("checkbox", { name: /current/i }).check();

    await expect(next).toBeEnabled();
    await next.click();
    await expect(page.getByText("Step 3 of 3 · Red Hat")).toBeVisible();
  });

  test("an incomplete ratings step will not submit", async ({ page }) => {
    // The ratings are the last step now, so the thing they block is the submission rather than a
    // Next. Either way nothing half-answered reaches the server.
    await openForm(page);
    await goToRatingsStep(page);
    await attest(page);

    await page.getByRole("button", { name: "Submit rating" }).click();

    // Still on the ratings step, saying what is missing rather than silently doing nothing.
    await expect(page.getByText("Step 3 of 3 · Red Hat")).toBeVisible();
    // exact, or this also matches the step's own "All 10 categories are required."
    await expect(page.getByText("Required", { exact: true }).first()).toBeVisible();
  });

  test("a missing end date does not block the ratings step", async ({ page }) => {
    /*
      The per-step filter. Validation runs over the whole draft, so without splitting it by step
      the ratings page would refuse to advance over a date it has not asked for yet - which is
      precisely the thing that makes long forms get abandoned.
    */
    await openForm(page);
    await goToDatesStep(page);

    await expect(page.getByText("When did you work here?")).toBeVisible();

    // A start and "still here" is a complete period; the absent end date does not hold it back.
    await fillPeriod(page);
    await page.getByRole("button", { name: "Next" }).click();

    await expect(page.getByText("Step 3 of 3 · Red Hat")).toBeVisible();
  });

  test("the period is asked at month precision, and 'still here' replaces the end date", async ({ page }) => {
    // Nobody remembers the day, and asking for one invites invention.
    await openForm(page);
    await goToDatesStep(page);

    await expect(page.getByLabel("From month")).toBeVisible();
    await expect(page.getByLabel("Until month")).toBeVisible();

    // "Current" only becomes available once a start is given - an end with no beginning is not a
    // period, and the control refuses rather than validating after the fact.
    await page.getByLabel("From month").selectOption("03");
    await page.getByLabel("From year").selectOption({ index: 3 });
    await page.getByRole("checkbox", { name: /current/i }).check();
    // Checking "Current" removes the end question rather than disabling it.
    await expect(page.getByLabel("Until month")).toHaveCount(0);
  });

  test("stepping back and forward keeps the ratings already given", async ({ page }) => {
    // Losing ten rows to one misclick is how somebody abandons a form and does not come back.
    await openForm(page);
    await goToRatingsStep(page);
    await rateEverything(page, 5);

    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByText("Step 2 of 3 · Red Hat")).toBeVisible();

    await page.getByRole("button", { name: "Next" }).click();

    await expect(page.getByText("Step 3 of 3 · Red Hat")).toBeVisible();
    await expect(page.getByRole("button", { name: "Overall: 5 stars" }).locator("svg"))
      .toHaveClass(/fill-amber-400/);
    // Nothing is outstanding, so nothing was lost on the way back.
    await expect(page.getByText("Required", { exact: true })).toHaveCount(0);
  });

  test("a complete rating submits and lands back on the company", async ({ page }) => {
    let posted: any = null;
    await openForm(page);
    // After openForm, not before: Playwright matches routes in reverse registration order, so the
    // last one registered is the one that answers.
    await page.route("**/api/companies/*/rating", (r: any) => {
      if (r.request().method() !== "POST") return r.fulfill({ json: { review: null } });
      posted = r.request().postDataJSON();
      return r.fulfill({ status: 200, json: { success: true } });
    });
    await goToRatingsStep(page);
    await rateEverything(page, 4);
    await attest(page);

    await page.getByRole("button", { name: "Submit rating" }).click();

    /*
      A successful rating no longer dead-ends on the company page: it asks whether the reader would
      also rate a manager there (ContributionNextStep). Declining is what lands them back, so this
      asserts the same destination through the step that now precedes it.
    */
    /*
      The company TAB, not the page's default Managers tab: the rating just written is shown
      there, and landing anywhere else hides it. The follow-up offer is a corner card on that
      page, so it no longer stands between submitting and seeing the result - see
      contribution-loop.spec.ts.
    */
    await expect(page).toHaveURL(/\/companies\/red-hat\?tab=company$/, { timeout: 10_000 });
    expect(posted?.overallRating).toBe(4);
    // The handle is generated on this page and sent with the rating, so the card has a byline.
    expect(typeof posted?.author).toBe("string");
    expect(posted.author.length).toBeGreaterThan(0);
  });

  test("somebody who has already rated is updating, not adding", async ({ page }) => {
    // One rating per person per company. The button has to say which of the two is happening.
    await openForm(page, {
      mine: {
        id: "r1", overallRating: 3, ratings: {},
        workedFrom: "2019-03-01", workedUntil: null, author: "CoolLynx30",
      },
    });
    await goToRatingsStep(page);
    await rateEverything(page);

    await expect(page.getByRole("button", { name: "Update rating" })).toBeVisible();
  });

  test("a rejected submission says what went wrong and keeps the answers", async ({ page }) => {
    /*
      Three different failures, three different sentences. A single "something went wrong" over a
      401 sends somebody to retype a form they were never signed in for.
    */
    await openForm(page, { status: 500 });
    await goToRatingsStep(page);
    await rateEverything(page);
    await attest(page);
    await page.getByRole("button", { name: "Submit rating" }).click();

    await expect(page.getByRole("alert")).toContainText("Something went wrong");
    // Still on the form - the answers are not thrown away over a server fault.
    await expect(page.getByText("Step 3 of 3 · Red Hat")).toBeVisible();
  });

  test("a company that has gone says so, rather than blaming the reader", async ({ page }) => {
    await openForm(page, { status: 404 });
    await goToRatingsStep(page);
    await rateEverything(page);
    await attest(page);
    await page.getByRole("button", { name: "Submit rating" }).click();

    await expect(page.getByRole("alert")).toContainText("couldn't find that company");
  });

  test("the identity is generated here and can be rerolled", async ({ page }) => {
    await openForm(page);
    await goToRatingsStep(page);

    const shown = page.locator("text=Your rating will appear as:").locator("xpath=..");
    const before = await shown.innerText();
    await page.getByRole("button", { name: "Regenerate" }).click();

    await expect(async () => expect(await shown.innerText()).not.toBe(before)).toPass();
  });

  test("cancelling returns where the reader came from, not to a default", async ({ page }) => {
    /*
      Somebody who started rating from a manager's profile used to be dropped on the company page
      and lose their place. The company page is still the fallback - a link typed by hand has no
      origin - but when the caller said where they came from, that is where Cancel goes.
    */
    await openForm(page, { query: "?returnTo=/directory" });

    await page.getByRole("button", { name: "Cancel" }).click();

    await expect(page).toHaveURL(/\/directory$/, { timeout: 10_000 });
  });

  test("a returnTo pointing off-site is ignored", async ({ page }) => {
    // It arrives in the query string, so it is somebody else's input, not ours.
    await openForm(page, { query: "?returnTo=https://example.com/phish" });

    await page.getByRole("button", { name: "Cancel" }).click();

    await expect(page).toHaveURL(/\/companies\/red-hat$/, { timeout: 10_000 });
  });

  test("Close leaves the form the same way Cancel does", async ({ page }) => {
    await openForm(page);

    await page.getByLabel("Close").click();

    await expect(page).toHaveURL(/\/companies\/red-hat$/, { timeout: 10_000 });
  });

  test("a rating with an end date records when it ended", async ({ page }) => {
    // Somebody who left is rating the company they left, and when they left is what tells a
    // reader whether the account still describes the place.
    let posted: any = null;
    await openForm(page);
    await page.route("**/api/companies/*/rating", (r: any) => {
      if (r.request().method() !== "POST") return r.fulfill({ json: { review: null } });
      posted = r.request().postDataJSON();
      return r.fulfill({ status: 200, json: { success: true } });
    });

    await goToDatesStep(page);
    await page.getByLabel("From month").selectOption("03");
    await page.getByLabel("From year").selectOption({ index: 5 });
    await page.getByLabel("Until month").selectOption("09");
    await page.getByLabel("Until year").selectOption({ index: 3 });
    // Required on this step now; the IP prefill that used to satisfy it is gone.
    await answerLocation(page);
    await page.getByRole("button", { name: "Next" }).click();

    await rateEverything(page, 3);
    await attest(page);
    await page.getByRole("button", { name: "Submit rating" }).click();

    // Same follow-up offer as above; dismissing it is what returns to the company.
    /*
      The company TAB, not the page's default Managers tab: the rating just written is shown
      there, and landing anywhere else hides it. The follow-up offer is a corner card on that
      page, so it no longer stands between submitting and seeing the result - see
      contribution-loop.spec.ts.
    */
    await expect(page).toHaveURL(/\/companies\/red-hat\?tab=company$/, { timeout: 10_000 });
    expect(posted?.workedUntil).toMatch(/^\d{4}-09$/);
  });

  test("the dates step refuses to advance without a start date", async ({ page }) => {
    /*
      Per-step validation, from the other side. The ratings step filters the date errors out; this
      step filters everything else out, so a missing start date is caught here rather than carried
      to the end and turned into an undated rating.

      This used to prove that by clicking Next and reading the error back. Next is disabled now, so
      the refusal lands before the click rather than after it and there is no error left to read:
      what is asserted is that the button is inert and the form has not moved off step 2. The
      location is answered first, so the one thing holding it back is the missing start date.
    */
    await openForm(page);
    await goToDatesStep(page);
    await answerLocation(page);

    await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
    await expect(page.getByText("Step 2 of 3 · Red Hat")).toBeVisible();
  });

  test("picking a different company moves the form to that company", async ({ page }) => {
    // A different company is a different rating - the draft belongs to the company it was started
    // for, so this navigates rather than quietly re-pointing the answers already given.
    await openForm(page);

    await page.getByRole("button", { name: /edit company details/i }).click();
    await page.getByPlaceholder("e.g. Acme Corp").fill("Canon");
    await page.getByText("Canonical").first().click();

    await expect(page).toHaveURL(/\/companies\/canonical\/rate/, { timeout: 10_000 });
  });

  test("the company being rated can be changed without leaving first", async ({ page }) => {
    // Somebody who opened this from the wrong company should not have to go and find the right one.
    await openForm(page);

    await page.getByRole("button", { name: /edit company details/i }).click();

    await expect(page.getByPlaceholder("e.g. Acme Corp")).toBeVisible();

    /*
      And it closes again with no Done control to press.

      This clicked "done editing company" until 2026-12-01, by which time no such control existed:
      CompanyField passes onEditDone={undefined} deliberately, because picking a company already
      answers the question and a button that only repeated what had just happened was chrome on a
      card meant to read as an answer. The field closes on the pick, or on a pointerdown anywhere
      outside it, which is what this does.
    */
    await page.locator("body").click({ position: { x: 4, y: 4 } });
    await expect(page.getByPlaceholder("e.g. Acme Corp")).toHaveCount(0);
  });
});
