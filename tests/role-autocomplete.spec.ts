import { test, expect } from "./base";
import { mockAddBossPage } from "./fixtures";

/**
 * The job-title typeahead on the add-manager form.
 *
 * This is the half of role normalization that stops the problem rather than cleaning up after it.
 * Backfilling "Snr. Mgr" into "Senior Manager" is a one-off; offering the spelling other people
 * already used means the next person picks it and there is nothing to backfill. Free text still
 * goes through, because plenty of real titles are company-specific and will never be in the list.
 *
 * None of it ran. Every path here - the debounce, the keyboard, the portalled list, the failure -
 * is a way for the control to either stop somebody typing a title or quietly stop suggesting.
 */

const SUGGEST = /\/api\/roles\/suggest/;

/** Ordered by how many people use each spelling; the count is never displayed. */
const ROLES = [
  { title: "Engineering Manager", normalized: "engineering manager", usageCount: 412 },
  { title: "Engineering Director", normalized: "engineering director", usageCount: 88 },
  { title: "Engineering Lead", normalized: "engineering lead", usageCount: 31 },
];

async function openForm(page: any, suggestions: any[] = ROLES) {
  await mockAddBossPage(page);
  await page.route(SUGGEST, (r: any) => r.fulfill({ json: suggestions }));
  await page.goto("/add");
  await expect(page.locator('input[name="title"]')).toBeVisible({ timeout: 10_000 });
}

const title = (page: any) => page.locator('input[name="title"]');

/*
  EVERY option, suggestions and the create row alike.

  The list gained a last row, "Not listed? Add <what you typed>", so that a title the catalogue
  does not hold is offered rather than silently absent - the field used to show nothing at all
  for an unknown title, which read as a broken control. It is a real option: the keyboard reaches
  it and it is the last stop when walking the list.

  So a count of every option is no longer a count of the suggestions. The assertions below say
  which of the two they mean, because "the list offered three spellings" and "the list has three
  rows" stopped being the same sentence.
*/
const options = (page: any) => page.getByRole("option");
/** The suggestion rows alone. */
const suggestions = (page: any) =>
  page.getByRole("option").filter({ hasNotText: "Not listed?" });
/** The create row. Always last, when it is there at all. */
const addRow = (page: any) => page.getByRole("option").filter({ hasText: "Not listed?" });

test.describe("Offering spellings other people already used", () => {
  /**
   * THE EXACT MATCH IS IN THE LIST, AND IT IS SELECTABLE.
   *
   * Reported directly: typing a title the catalogue already holds offered nothing to click.
   * The control filtered out any suggestion identical to what had been typed, as "noise" - and
   * for the one title that matters most it left an empty dropdown.
   *
   * "Manager" is that title. It is the commonest on the site and the fallback this product writes
   * itself, so the person typing it got no row, no confirmation it existed, and no way to file
   * their rating under the catalogued spelling - while a rarer title they half-typed offered a
   * tidy row to click.
   *
   * First, not merely present: it is the best answer by definition and must not sit under four
   * partial ones.
   */
  test("a title the catalogue already holds is offered, first, and can be picked", async ({ page }) => {
    await openForm(page, [
      { title: "Managing Director", normalized: "managing director", usageCount: 12 },
      { title: "Manager",           normalized: "manager",           usageCount: 980 },
    ]);

    await title(page).fill("Manager");

    await expect(suggestions(page).first()).toHaveText(/^Manager$/);
    await expect(suggestions(page)).toHaveCount(2);

    /*
      And picking it files the title, which is the half that proves it is a real option rather
      than a label that happens to be rendered.

      READ OFF THE COLLAPSED LINE, not the input. TitleField closes itself when focus leaves it,
      and a pick is the thing that takes focus away, so by the time the value has landed the
      input is gone and the card is showing it. Asserting on `input[name="title"]` here reports
      "element not found" and reads as the pick having failed, which is how this test first
      looked like a defect in the control.
    */
    await suggestions(page).first().click();
    await expect(page.getByTestId("addboss-title-value")).toHaveText("Manager");
  });

  /**
   * ...and the create row is still suppressed for it.
   *
   * Offering "Not listed? Add Manager" beside a listed Manager would invite somebody to add a
   * second catalogue entry for a title that is already there, which is the duplication the
   * catalogue exists to prevent. The exact row being present is what the suppression now keys on.
   */
  test("a title the catalogue holds is not also offered as something to create", async ({ page }) => {
    await openForm(page, [
      { title: "Manager", normalized: "manager", usageCount: 980 },
    ]);

    await title(page).fill("Manager");

    await expect(suggestions(page)).toHaveCount(1);
    await expect(addRow(page)).toHaveCount(0);
  });

  test("one character is not enough to ask on", async ({ page }) => {
    /*
      Two-character floor plus a debounce. A request per keystroke from the first one would mean
      most of them are for prefixes nobody would search, and the list flickering under the cursor
      while somebody is still typing the first word.
    */
    let asked = 0;
    await openForm(page);
    await page.route(SUGGEST, (r: any) => { asked++; return r.fulfill({ json: ROLES }); });

    await title(page).fill("E");

    await expect(options(page)).toHaveCount(0);
    expect(asked).toBe(0);
  });

  test("two characters bring the list, most-used first", async ({ page }) => {
    // The ordering is the information. Showing the counts as well would turn a quiet nudge into a
    // popularity contest over job titles, which is not what the field is for.
    await openForm(page);

    await title(page).fill("Engineering");

    await expect(suggestions(page)).toHaveCount(3, { timeout: 10_000 });
    await expect(suggestions(page).nth(0)).toHaveText("Engineering Manager");
    await expect(suggestions(page).nth(2)).toHaveText("Engineering Lead");
    // And the create row after them, because "Engineering" is not one of the three.
    await expect(addRow(page)).toHaveCount(1);
    await expect(options(page).last()).toContainText("Not listed?");
  });

  test("a suggestion identical to what was typed is not offered", async ({ page }) => {
    // Offering somebody the exact string already in the box is noise, and it makes the list look
    // broken - one row that does nothing when clicked.
    await openForm(page, [ROLES[0]]);

    await title(page).fill("engineering manager");

    await expect(options(page)).toHaveCount(0);
  });

  test("picking one fills the field and closes the list", async ({ page }) => {
    await openForm(page);
    await title(page).fill("Engineering");
    await expect(suggestions(page)).toHaveCount(3, { timeout: 10_000 });

    await suggestions(page).nth(1).click();

    await expect(title(page)).toHaveValue("Engineering Director");
    await expect(options(page)).toHaveCount(0);
  });

  test("picking one does not immediately re-open the list", async ({ page }) => {
    /*
      Selecting writes to the same value the lookup watches, so without suppressing that one round
      the control answers its own change: the list reopens over the field it just filled, and the
      selection reads as having failed.
    */
    await openForm(page);
    await title(page).fill("Engineering");
    await expect(suggestions(page)).toHaveCount(3, { timeout: 10_000 });

    await suggestions(page).nth(0).click();

    await expect(options(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(options(page)).toHaveCount(0);
  });

  test("a title nobody has used yet is still accepted, and says so", async ({ page }) => {
    /*
      The whole point. A control that only accepts what is already in the list cannot record a
      company-specific title, which is a large share of real ones.

      This asserted that NO list appeared, and passed for the wrong reason: the check ran before
      the debounce and the request had resolved, so it was reading an empty page rather than an
      empty list. What should happen now is that the create row appears and nothing else, which
      is the only feedback distinguishing "your title will be used" from a field that ignored you.
    */
    await openForm(page, []);

    await title(page).fill("Chief Vibes Officer");

    await expect(addRow(page)).toHaveCount(1, { timeout: 10_000 });
    await expect(addRow(page)).toContainText("Chief Vibes Officer", { useInnerText: true });
    await expect(suggestions(page)).toHaveCount(0);
    await expect(title(page)).toHaveValue("Chief Vibes Officer");
  });
});

test.describe("Working the list from the keyboard", () => {
  /*
    Three suggestions and the create row after them: FOUR stops, which is what the wrapping
    tests below count against.
  */
  const STOPS = 4;

  async function openList(page: any) {
    await openForm(page);
    await title(page).fill("Engineering");
    await expect(options(page)).toHaveCount(STOPS, { timeout: 10_000 });
  }

  test("down marks the first, then walks the list", async ({ page }) => {
    await openList(page);

    await title(page).press("ArrowDown");
    await expect(options(page).nth(0)).toHaveAttribute("aria-selected", "true");

    await title(page).press("ArrowDown");
    await expect(options(page).nth(1)).toHaveAttribute("aria-selected", "true");
  });

  test("down past the end returns to the first", async ({ page }) => {
    // Wrapping rather than stopping: a list this short is one where running off the end is a
    // mis-press rather than an intent to leave it.
    await openList(page);

    // One press per stop lands on the last, which is the create row.
    for (let i = 0; i < STOPS; i++) await title(page).press("ArrowDown");
    await expect(options(page).last()).toHaveAttribute("aria-selected", "true");
    await expect(options(page).last()).toContainText("Not listed?");

    // One more wraps.
    await title(page).press("ArrowDown");
    await expect(options(page).nth(0)).toHaveAttribute("aria-selected", "true");
  });

  test("up from nothing selected goes to the last", async ({ page }) => {
    /*
      The list opens with nothing active, so the first Up is a reach for the bottom of it. The
      bottom is now the create row, which is the point of putting it in the same list rather than
      beside it: reaching "add what I typed" takes one key from a closed selection.
    */
    await openList(page);

    await title(page).press("ArrowUp");

    await expect(options(page).last()).toHaveAttribute("aria-selected", "true");
    await expect(options(page).last()).toContainText("Not listed?");
  });

  test("Enter takes the marked one", async ({ page }) => {
    await openList(page);

    await title(page).press("ArrowDown");
    await title(page).press("ArrowDown");
    await title(page).press("Enter");

    await expect(title(page)).toHaveValue("Engineering Director");
    await expect(options(page)).toHaveCount(0);
  });

  test("Enter with nothing marked leaves the typed title alone", async ({ page }) => {
    /*
      Enter here must not silently swap what somebody typed for the first row of a list they never
      looked at. It is also the key that submits, so guessing on it changes the record.
    */
    await openList(page);

    await title(page).press("Enter");

    await expect(title(page)).toHaveValue("Engineering");
  });

  test("Escape closes the list and keeps what was typed", async ({ page }) => {
    await openList(page);

    await title(page).press("Escape");

    await expect(options(page)).toHaveCount(0);
    await expect(title(page)).toHaveValue("Engineering");
  });

  test("the input says whether the list is open", async ({ page }) => {
    // It is a combobox, and assistive tech has no other way to know a list appeared under it.
    await openForm(page);
    await expect(title(page)).toHaveAttribute("aria-expanded", "false");

    await title(page).fill("Engineering");

    await expect(title(page)).toHaveAttribute("aria-expanded", "true", { timeout: 10_000 });
  });
});

test.describe("When the list is in the way", () => {
  test("clicking elsewhere closes it", async ({ page }) => {
    await openForm(page);
    await title(page).fill("Engineering");
    await expect(suggestions(page)).toHaveCount(3, { timeout: 10_000 });

    await page.locator('input[name="firstName"]').click();

    await expect(options(page)).toHaveCount(0);
  });

  test("clicking a suggestion is not treated as clicking away", async ({ page }) => {
    /*
      The list is portalled to the body, so it is not inside the control's own element. The
      outside-click handler checked only that element, closed on mousedown, and unmounted the
      button before its click could land - the dropdown looked unselectable and nobody could say
      why. Same assertion as the click test above, kept separate because this is the regression.
    */
    await openForm(page);
    await title(page).fill("Engineering");
    await expect(suggestions(page)).toHaveCount(3, { timeout: 10_000 });

    await suggestions(page).nth(2).click();

    await expect(title(page)).toHaveValue("Engineering Lead");
  });
});

test.describe("When suggestions are unavailable", () => {
  test("a failed lookup never blocks typing a title", async ({ page }) => {
    /*
      Suggestions are a convenience. A control that surfaces its own outage - an error under the
      field, a spinner that never resolves - makes a working form look broken over a feature the
      person did not ask for.
    */
    await mockAddBossPage(page);
    await page.route(SUGGEST, (r: any) => r.fulfill({ status: 500, json: {} }));
    await page.goto("/add");

    await title(page).fill("Engineering");

    await expect(title(page)).toHaveValue("Engineering");
    await expect(options(page)).toHaveCount(0);
    await expect(page.getByText(/error|failed/i)).toHaveCount(0);
  });

  test("a lookup that never answers is the same as no suggestions", async ({ page }) => {
    await mockAddBossPage(page);
    await page.route(SUGGEST, (r: any) => r.abort("failed"));
    await page.goto("/add");

    await title(page).fill("Engineering Manager");

    await expect(title(page)).toHaveValue("Engineering Manager");
    await expect(options(page)).toHaveCount(0);
  });
});

/**
 * THE LIST MUST NOT COVER THE FIELD IT BELONGS TO.
 *
 * Reported with a screenshot: typing a job title in the add-manager modal put the suggestions
 * directly over the title input, so you could not see what you were typing. The same complaint had
 * already been made about the company field ("the drop down for the company overlaps the typed
 * company name").
 *
 * <h2>Why it happened, and why no existing test saw it</h2>
 *
 * The list is portalled to the body and positioned against the field's measured rectangle. It was
 * measured when the list opened and re-measured only on scroll and on window resize. Inside a
 * modal the anchor MOVES for neither reason - the dialog animates in, a step changes height, a
 * validation line appears above the field - and the list stayed where it was first put while the
 * field slid underneath it.
 *
 * Every other test here asserts what the list CONTAINS and what clicking it does, which is
 * unaffected by where it is drawn. Geometry needs a real browser doing real layout, which is why
 * this one reads boxes rather than text.
 */
test.describe("Where the suggestions are drawn", () => {
  test("the list never covers the field being typed into", async ({ page }) => {
    await openForm(page);
    await title(page).click();
    await title(page).fill("Engineering");
    await expect(suggestions(page).first()).toBeVisible();

    /* Let any entry animation and re-layout settle, which is exactly when it used to go wrong. */
    await page.waitForTimeout(400);

    const field = await title(page).boundingBox();
    const list  = await page.getByRole("listbox").boundingBox();
    expect(field, "the title field should be on screen").not.toBeNull();
    expect(list, "the suggestion list should be on screen").not.toBeNull();

    /*
      Below the field or above it - either is fine and both are used, depending on the room there
      is. What is never acceptable is the two overlapping, which is what covering means.
    */
    const clearlyBelow = list!.y >= field!.y + field!.height - 1;
    const clearlyAbove = list!.y + list!.height <= field!.y + 1;
    expect(clearlyBelow || clearlyAbove,
      `the list (y ${list!.y} to ${list!.y + list!.height}) overlaps the title field `
      + `(y ${field!.y} to ${field!.y + field!.height})`).toBe(true);
  });

  /**
   * And it follows the field when the field moves.
   *
   * The fix re-measures while the list is open rather than only on scroll and resize. Growing
   * something above the field moves it without firing either event, which is the real case: a
   * modal settling, a step changing height, an error line appearing.
   */
  test("the list follows the field when something above it grows", async ({ page }) => {
    await openForm(page);
    await title(page).click();
    await title(page).fill("Engineering");
    await expect(suggestions(page).first()).toBeVisible();

    const before      = await page.getByRole("listbox").boundingBox();
    const fieldBefore = await title(page).boundingBox();

    /* Push the field down, firing neither scroll nor resize. */
    await page.evaluate(() => {
      const input = document.querySelector('input[name="title"]') as HTMLElement | null;
      const form  = input?.closest("form") ?? input?.parentElement;
      const spacer = document.createElement("div");
      spacer.style.height = "160px";
      spacer.setAttribute("data-testid", "layout-shift-spacer");
      form?.prepend(spacer);
    });
    await page.waitForTimeout(400);

    const field = await title(page).boundingBox();
    /*
      The premise first. If the field did not move this test proves nothing about the list, and
      would pass for the wrong reason on any future layout where that injection stops working.
    */
    expect(field!.y, "the field should have been pushed down by the spacer")
      .toBeGreaterThan(fieldBefore!.y + 100);

    const after = await page.getByRole("listbox").boundingBox();
    expect(after!.y, "the list should have followed the field").not.toBe(before!.y);

    const clearlyBelow = after!.y >= field!.y + field!.height - 1;
    const clearlyAbove = after!.y + after!.height <= field!.y + 1;
    expect(clearlyBelow || clearlyAbove,
      "the list stayed where it was put while the field moved out from under it").toBe(true);
  });
});
