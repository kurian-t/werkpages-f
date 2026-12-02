/* ROUTINE CI: erasure: a contributor removing their own rating. Tagged @ci; see playwright.config.ts. */
import { test, expect } from "./base";
import { MOCK_MY_REVIEW, MOCK_USER, mockAccountSettingsPage } from "./fixtures";

/**
 * The work-timeline step of the review editor, and deleting a review from the list.
 *
 * The timeline is where a review is anchored to a period, and every guard on it exists because the
 * alternative is a claim nobody can check: a review of a manager somebody never reported to, two
 * reviews of the same manager covering the same months, a period that ends before it starts, a date
 * in a month that has not happened. None of those guards ran.
 *
 * The row-level delete is the other gap. It is a second, entirely separate delete path from the one
 * inside the editor - different handler, different confirmation - and it is destructive with a
 * 30-day consequence attached.
 */

const MANAGER_ID = MOCK_MY_REVIEW.managerId;

/** The review under edit, with its dates overridable per test. */
function review(over: Record<string, unknown> = {}) {
  return { ...MOCK_MY_REVIEW, ...over };
}

async function openTimeline(page: any, reviews = [review()]) {
  await mockAccountSettingsPage(page, { reviews });
  await page.goto("/settings");
  await expect(page.getByText("Alex Johnson").first()).toBeVisible({ timeout: 10_000 });
  // "Edit review" is the control's name on every viewport now: the visible word is hidden below
  // sm, so naming it by that text only worked on a wide screen.
  await page.getByRole("button", { name: "Edit review" }).first().click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("heading", { name: "Work timeline" })).toBeVisible();
}

/** The four date selects, in DOM order: from-month, from-year, to-month, to-year. */
const dates = (page: any) => page.locator("select");

test.describe("Anchoring a review to a period @ci", () => {
  test("the end date stays shut until a start date is given", async ({ page }) => {
    /*
      An end with no beginning describes nothing, and the pair is read as a range everywhere it is
      used. Disabling rather than validating means the impossible state is never entered.
    */
    await openTimeline(page, [review({ workedFrom: null, workedUntil: null })]);

    await expect(dates(page).nth(2)).toBeDisabled();
    await expect(dates(page).nth(3)).toBeDisabled();
    await expect(page.getByRole("checkbox")).toBeDisabled();
  });

  test("a start date opens the rest of the step", async ({ page }) => {
    await openTimeline(page, [review({ workedFrom: null, workedUntil: null })]);

    await dates(page).nth(0).selectOption("03");
    await dates(page).nth(1).selectOption("2022");

    await expect(dates(page).nth(2)).toBeEnabled();
    await expect(page.getByRole("checkbox")).toBeEnabled();
  });

  test("a start after the end is refused in place, not on save", async ({ page }) => {
    /*
      Stated next to the fields and the save disabled, rather than accepted and rejected by a toast
      afterwards - by then the reader has to work out which of the four selects was wrong.
    */
    await openTimeline(page, [review({ workedFrom: "2021-01", workedUntil: "2022-12" })]);

    await dates(page).nth(1).selectOption("2023");

    await expect(page.getByText("The 'from' date cannot be after the 'to' date.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeDisabled();
  });

  test("correcting the dates clears the refusal", async ({ page }) => {
    await openTimeline(page, [review({ workedFrom: "2021-01", workedUntil: "2022-12" })]);
    await dates(page).nth(1).selectOption("2023");
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeDisabled();

    await dates(page).nth(3).selectOption("2024");

    await expect(page.getByText("The 'from' date cannot be after the 'to' date.")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeEnabled();
  });

  test("still being in the role replaces the end date rather than guessing one", async ({ page }) => {
    // An open-ended period is a real answer. Filling today's date instead would assert the role
    // ended this month, which is the opposite of what the reader said.
    await openTimeline(page);

    await page.getByRole("checkbox").check();

    await expect(dates(page)).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeEnabled();
  });

  test("an open-ended period is sent as no end date at all", async ({ page }) => {
    /*
      Null, not an empty string or today. The read side treats null as "still there" and renders it
      as Present; anything else there would print a date nobody gave.
    */
    let sent: any = null;
    await openTimeline(page);
    await page.route(new RegExp("/api/managers/.+/reviews/.+"), (r: any) => {
      if (r.request().method() !== "PUT") return r.continue();
      sent = r.request().postDataJSON();
      return r.fulfill({ status: 200, json: { ...MOCK_MY_REVIEW } });
    });

    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Save Changes" }).click();

    await expect(async () => expect(sent).not.toBeNull()).toPass({ timeout: 10_000 });
    expect(sent.workedUntil).toBeNull();
    expect(sent.workedFrom).toBe("2021-01");
  });
});

test.describe("Two reviews of the same manager @ci", () => {
  /*
    Overlapping periods on the same manager are FLAGGED, not refused.

    They used to be refused, on the reasoning that one stretch of time counted twice is the
    cheapest way to move a manager's average. The product now treats that as advice instead,
    because the overlap is just as often legitimate - the copy itself says so: "That is fine if
    this is a different role: people work with the same manager in two roles, at two employers,
    or across a move." Two roles under one manager genuinely overlap, and refusing them made an
    accurate pair of reviews unsaveable.

    So the warning appears and the form stays saveable. The tests below assert exactly where the
    line now falls: flagged when the manager and the dates both coincide, silent otherwise.
  */

  const EARLIER = review({ id: "review-2", workedFrom: "2019-01", workedUntil: "2020-06" });

  test("a period covering one already claimed is flagged, and still saveable", async ({ page }) => {
    await openTimeline(page, [review({ workedFrom: "2021-01", workedUntil: "2022-12" }), EARLIER]);

    await dates(page).nth(1).selectOption("2019");

    await expect(page.getByText(/already have a review that overlaps this period/i)).toBeVisible();
    /*
      ENABLED. This asserted toBeDisabled until 2026-12-01, and had been wrong since the overlap
      rule became an advisory: the warning renders and the save goes through. Worth keeping as an
      assertion rather than deleting the test, because a warning that silently disabled the only
      button on the screen would be a dead end with no way out of it and nothing saying so.
    */
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeEnabled();
  });

  test("a period that merely abuts another is allowed", async ({ page }) => {
    // Ends June 2020, next begins July 2020. Adjacent is not overlapping, and an off-by-one in the
    // comparison would make an accurate pair of reviews unsaveable.
    await openTimeline(page, [review({ workedFrom: "2021-01", workedUntil: "2022-12" }), EARLIER]);

    await dates(page).nth(0).selectOption("07");
    await dates(page).nth(1).selectOption("2020");

    await expect(page.getByText(/already have a review that overlaps/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeEnabled();
  });

  test("the same period under a different manager is not an overlap", async ({ page }) => {
    /*
      Two managers at once is ordinary - a dotted line, a transfer mid-quarter. The rule is about
      double-counting one manager, so it has to be keyed on the manager and not on the dates alone.
    */
    const otherManager = review({ id: "review-3", managerId: MANAGER_ID + 99, workedFrom: "2019-01", workedUntil: "2020-06" });
    await openTimeline(page, [review({ workedFrom: "2021-01", workedUntil: "2022-12" }), otherManager]);

    await dates(page).nth(0).selectOption("01");
    await dates(page).nth(1).selectOption("2019");
    await dates(page).nth(2).selectOption("06");
    await dates(page).nth(3).selectOption("2020");

    await expect(page.getByText(/already have a review that overlaps/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeEnabled();
  });

  test("a review does not overlap itself", async ({ page }) => {
    // The obvious way to write this check catches the review being edited and makes its own dates
    // unsaveable, so opening an edit and changing nothing else would refuse to save.
    await openTimeline(page, [review({ workedFrom: "2021-01", workedUntil: "2022-12" })]);

    await expect(page.getByText(/already have a review that overlaps/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeEnabled();
  });

  test("an open-ended period overlaps everything after its start", async ({ page }) => {
    // "Still there" has no end, so anything from its start onward is inside it. Treating the missing
    // end as zero rather than as unbounded would let a later review slip past the check.
    const later = review({ id: "review-4", workedFrom: "2023-01", workedUntil: "2023-06" });
    await openTimeline(page, [review({ workedFrom: "2021-01", workedUntil: "2022-12" }), later]);

    await page.getByRole("checkbox").check();

    await expect(page.getByText(/already have a review that overlaps this period/i)).toBeVisible();
  });

  /**
   * AN OVERLAP IS SAID, AND THEN THE SAVE GOES THROUGH.
   *
   * <p>Reported on 2026-11-30: "I can't select next... you could work with someone at two
   * different workplaces." The reader was blocked by this rule on the review form, and this
   * editor held the same rule over Save Changes.
   *
   * <p>It is not the product's rule. The server refuses a second review of the SAME ROLE - one
   * title and company per person per manager - and has never looked at whether the periods meet.
   * Overlapping ones are ordinary: two roles at once, two employers at once, a contract running
   * alongside a job, a move mid-quarter. The profile's role menu now offers "rate them in another
   * role" outright, so the commonest way to meet the refusal was to accept that offer.
   *
   * <p>The notice stays, because an unintended overlap is still worth seeing. What goes is the
   * refusal behind it.
   */
  test("an overlapping period is a caution, and the save still goes through", async ({ page }) => {
    const earlier = review({ id: "review-2", workedFrom: "2019-01", workedUntil: "2020-06" });
    await openTimeline(page, [review({ workedFrom: "2021-01", workedUntil: "2022-12" }), earlier]);

    await dates(page).nth(1).selectOption("2019");

    await expect(page.getByText(/already have a review that overlaps this period/i)).toBeVisible();
    // The half that changed. This read toBeDisabled, and there was no way past it on this screen.
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeEnabled();
  });
});

test.describe("Unlinking a rating from the list @ci", () => {
  /*
    A separate path from the edit inside the editor: its own handler, and its confirmation rendered
    inline on the row rather than as a dialog. It cannot be undone and it costs the reader the
    ability to rate this manager ever again, so the warning and the outcome both have to be right.

    REWRITTEN 2026-11-14, having been written earlier the same day against a review DELETE that
    Rev 268 had already replaced with an unlink. Every string was wrong: "Delete review" for a
    control titled "Unlink rating", "Delete this review?" for "Unlink this rating?", "Yes, delete"
    for "Yes, unlink", a "Review deleted." toast for "Rating unlinked from your account.", and a
    30-day resubmission cooldown that the unlink contract does not have at all. The product was
    right throughout. AccountSettings.tsx:328 states the rule: "POST .../unlink, NOT DELETE. The
    rating stays published; only the ownership link is severed."

    WHAT THE REWRITE ASSERTS THAT THE OLD VERSION COULD NOT. The cost of unlinking is not that the
    rating goes away, which is what the old wording told the reader. It is that the rating STAYS
    published and counted while the reader loses all control of it. That is a harder thing to
    agree to, so the warning has to say all three parts, and now the test checks all three.
  */

  async function openList(page: any) {
    await mockAccountSettingsPage(page, { reviews: [review()] });
    await page.goto("/settings");
    await expect(page.getByText("Alex Johnson").first()).toBeVisible({ timeout: 10_000 });
  }

  const unlink = (page: any) => page.getByTitle("Unlink rating");

  test("the row asks before it unlinks, and says what it actually costs", async ({ page }) => {
    await openList(page);

    await unlink(page).click();

    await expect(page.getByText("Unlink this rating from your account?")).toBeVisible();
    await expect(page.getByText(/disconnects the rating from your account straight away/i))
      .toBeVisible();
    await expect(page.getByText(/remains published anonymously/i)).toBeVisible();
    await expect(page.getByText(/not be able to rate this manager again/i)).toBeVisible();
  });

  test("keeping it leaves the rating and restores the row", async ({ page }) => {
    await openList(page);
    await unlink(page).click();

    await page.getByRole("button", { name: "Keep it" }).click();

    await expect(page.getByText("Unlink this rating from your account?")).toHaveCount(0);
    await expect(page.getByText("Alex Johnson").first()).toBeVisible();
    await expect(unlink(page)).toBeVisible();
  });

  test("confirming unlinks it and takes the row off the list", async ({ page }) => {
    await openList(page);
    await unlink(page).click();

    await page.getByRole("button", { name: "Yes, unlink" }).click();

    await expect(page.getByText("Rating unlinked from your account.")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("Alex Johnson")).toHaveCount(0);
  });

  test("a failed unlink says so and keeps the row", async ({ page }) => {
    /*
      The row leaves local state on success rather than by refetching, so a failure reported as a
      success would take the rating off the screen while the account still owned it, and the reader
      would find it back on the next visit having been told it was gone.

      Registered after the fixture's handler deliberately: Playwright gives precedence to the most
      recently added route, so this 500 wins for the unlink and the fixture still serves everything
      else the page needs.
    */
    await openList(page);
    await page.route(/\/unlink$/, (r: any) => r.fulfill({ status: 500, json: {} }));

    await unlink(page).click();
    await page.getByRole("button", { name: "Yes, unlink" }).click();

    await expect(page.getByText(/Failed to unlink rating/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Alex Johnson").first()).toBeVisible();
  });
});

test.describe("A suspended account @ci", () => {
  test("can still read what it wrote but cannot change it", async ({ page }) => {
    /*
      Read access is deliberate: a suspension stops somebody adding to the record, it does not hide
      their own account from them. Both controls are disabled rather than removed, and both say why
      - a button that silently vanishes reads as a bug rather than a decision.
    */
    await mockAccountSettingsPage(page, {
      reviews: [review()],
      user: { ...MOCK_USER, isBanned: true },
    });
    await page.goto("/settings");
    await expect(page.getByText("Alex Johnson").first()).toBeVisible({ timeout: 10_000 });

    await expect(page.getByRole("button", { name: "Edit review" }).first()).toBeDisabled();
    await expect(page.getByTitle("Unlink rating")).toBeDisabled();
    // filter to what this viewport actually shows: several controls carry the suspended title and
    // the first in the DOM is not necessarily one that is on screen at phone width.
    await expect(
      page.getByTitle("Your account has been suspended").filter({ visible: true }).first()
    ).toBeVisible();
  });
});
