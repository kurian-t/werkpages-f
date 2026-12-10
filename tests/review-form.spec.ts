import { test, expect } from "./base";
import {
  TEST_MANAGER_ID,
  mockManagerPage,
  rateAllFiveStars,
  clickWriteAReview,
  attestFirstHandExperience,
  advanceToDatesStep,
  fillDatesAndAdvance,
  answerLocation,
  MOCK_USER,
} from "./fixtures";
import { scopedDraftKey } from "../client/lib/draftScope";

/**
 * Answers the period this form asks for, on step 1.
 *
 * <p>Local to this spec rather than another shared fixture: the three walks below each need it
 * at a different point, and {@code fillDatesAndAdvance} also presses Next, which is exactly what
 * two of them are testing.
 */
async function fillReviewPeriod(page: any) {
  await page.getByLabel("From month").selectOption("01");
  await page.getByLabel("From year").selectOption("2023");
  await page.getByRole("checkbox", { name: /current/i }).check();
}

test.describe("Review form - multi-step flow", () => {
  test.beforeEach(async ({ page }) => {
    await mockManagerPage(page);
  });

  test("manager profile loads with Write a Review button", async ({ page }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    // Use the h1 heading to avoid matching the "Worked with Alex Johnson?" sub-heading
    await expect(
      page.getByRole("heading", { name: "Alex Johnson", exact: true })
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      page.getByRole("button", { name: /write a review/i }).first()
    ).toBeVisible();
  });

  test("step 1 (manager information): opens on the role being reviewed and can advance", async ({
    page,
  }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);

    await expect(page.getByRole("heading", { name: "Write a Review" })).toBeVisible();
    await expect(page.getByText(/step 1 of 2/i)).toBeVisible();

    /*
      THE PERIOD IS PART OF THIS STEP, so Next waits for it. The role and company are prefilled
      from the manager being rated, but "when did you work with them" is nobody's to prefill.
    */
    await expect(page.getByRole("button", { name: /^next$/i })).toBeDisabled();
    await fillReviewPeriod(page);
    await expect(page.getByRole("button", { name: /^next$/i })).toBeEnabled();
  });

  test("step 2 (ratings): Submit is disabled until all categories are rated", async ({
    page,
  }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);
    await advanceToDatesStep(page);
    await fillDatesAndAdvance(page);

    // Attest first, so the only thing still holding Submit back is the ratings themselves.
    await attestFirstHandExperience(page);
    await expect(page.getByRole("button", { name: /^submit review$/i })).toBeDisabled();

    await rateAllFiveStars(page);

    await expect(page.getByRole("button", { name: /^submit review$/i })).toBeEnabled();
  });

  test("step 1 (dates): Next disabled until a from-date is given", async ({
    page,
  }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);
    await advanceToDatesStep(page);

    await expect(page.getByText(/posting anonymously/i)).toBeVisible();
    await expect(page.getByText(/step 1 of 2/i)).toBeVisible();

    // Next disabled with no dates
    await expect(page.getByRole("button", { name: /^next$/i })).toBeDisabled();

    // Fill from-date + check "Current"
    await page.getByLabel("From month").selectOption("01");
    await page.getByLabel("From year").selectOption("2023");
    await page.getByRole("checkbox", { name: /current/i }).check();

    await expect(page.getByRole("button", { name: /^next$/i })).toBeEnabled();
  });

  test("step 1: from-date after to-date shows validation error", async ({
    page,
  }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);
    await advanceToDatesStep(page);

    // Set from=Dec 2023, to=Jan 2022 (inverted)
    await page.getByLabel("From month").selectOption("12");
    await page.getByLabel("From year").selectOption("2023");
    await page.getByLabel("Until month").selectOption("01");
    await page.getByLabel("Until year").selectOption("2022");

    await expect(
      page.getByText(/'From' date cannot be later than/i)
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^next$/i })).toBeDisabled();
  });

  test("step 2 (identity): attribution options shown, submit triggers auth when logged out", async ({
    page,
  }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);

    // Step 1 → 2 → 3
    await advanceToDatesStep(page);
    await fillDatesAndAdvance(page);

    // Step 3 - ratings, identity and attestation all live here
    await expect(page.getByText(/posting anonymously/i)).toBeVisible({ timeout: 3_000 });
    await expect(page.getByText(/step 2 of 2/i)).toBeVisible();
    await expect(page.getByText(/randomly generated/i)).toBeVisible();

    // Submit without being signed in → auth modal opens (Google button appears)
    await rateAllFiveStars(page);
    await attestFirstHandExperience(page);
    await page.getByRole("button", { name: /submit review/i }).click();
    await expect(
      page.getByRole("button", { name: /continue with email/i })
    ).toBeVisible({ timeout: 5_000 });
  });

  test("can cancel the review form from step 1", async ({ page }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);
    await expect(page.getByRole("heading", { name: "Write a Review" })).toBeVisible();

    await page.getByRole("button", { name: /cancel/i }).click();
    await expect(page.getByRole("heading", { name: "Write a Review" })).not.toBeVisible();
  });

  test("Back button steps back through the form", async ({ page }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);
    await advanceToDatesStep(page);

    await expect(page.getByText(/posting anonymously/i)).toBeVisible();

    await page.getByRole("button", { name: /^back$/i }).first().click();
    await expect(page.getByRole("heading", { name: /write a review/i })).toBeVisible();
  });

  test("step 2: anonymous posting card is shown with generated name and regenerate button", async ({
    page,
  }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);

    await advanceToDatesStep(page);
    await fillDatesAndAdvance(page);

    // Anonymous posting card
    await expect(page.getByText(/posting anonymously/i)).toBeVisible({ timeout: 3_000 });
    await expect(page.getByText(/your review will appear as/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /regenerate/i })).toBeVisible();
    await expect(page.getByText(/randomly generated/i)).toBeVisible();
  });

  test("step 2: progress bar shows 2 of 2 at the ratings step", async ({
    page,
  }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);

    await advanceToDatesStep(page);
    await fillDatesAndAdvance(page);

    await expect(page.getByText(/step 2 of 2/i)).toBeVisible({ timeout: 3_000 });
  });

  test("review form shows manager name in header throughout all steps", async ({
    page,
  }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);

    // Manager name should appear in the form header
    await expect(
      page.getByText(/alex johnson/i).first()
    ).toBeVisible({ timeout: 5_000 });
  });
});

/**
 * YOU CANNOT GET PAST STEP 1 WITHOUT A FROM-DATE, AND THE BUTTON MUST LOOK LIKE IT.
 *
 * Reported with a screenshot: "From" empty, "Current" ticked, and Next sitting there in full
 * solid purple as though the form were ready. "The user should NOT be able to go forward without
 * adding dates. Why is there no tests for this?"
 *
 * There was a test, and it is the one above: "Next disabled until a from-date is given". It
 * asserts toBeDisabled(), which Playwright also satisfies from aria-disabled - and the button is
 * deliberately aria-disabled rather than really disabled, so that clicking it can explain itself.
 * So the existing test passed without ever proving the two things that actually matter:
 *
 *   1. that pressing it does not advance, and
 *   2. that it does not LOOK ready, which is the whole of the complaint.
 *
 * Both are asserted here, the second by reading the rendered opacity rather than by looking for a
 * class name - a class in a template is not proof that the rule it names was generated.
 */
test.describe("Step 1 refuses to advance without dates", () => {
  /* The same fixture the tests above use; without it the page asks the real backend. */
  test.beforeEach(async ({ page }) => {
    await mockManagerPage(page);
  });

  test("pressing Next with no From stays on step 1 and says why", async ({ page }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);
    await answerLocation(page, "review");

    await expect(page.getByText(/step 1 of 2/i)).toBeVisible();

    /*
      HOW THE SCREENSHOT'S STATE IS REACHED, which is the whole of this test.

      Current is disabled until a From is given, so it cannot be the first thing ticked - the
      reported state is "Current ticked, From empty", and the only way there is to answer From,
      tick Current while it is live, and then take From away again. Nothing re-examines the
      period at that moment, so a form that was valid a keystroke ago stays looking valid.
    */
    await page.getByLabel("From month").selectOption("01");
    await page.getByLabel("From year").selectOption("2023");
    await page.getByRole("checkbox", { name: /current/i }).check();
    await page.getByLabel("From month").selectOption("");
    await page.getByLabel("From year").selectOption("");

    /*
      FORCED, BECAUSE A REAL PERSON CAN CLICK IT. The button is aria-disabled rather than really
      disabled, precisely so that pressing it can explain what is missing - and Playwright treats
      aria-disabled as not clickable, so an ordinary click here would time out and prove nothing
      about what happens when somebody actually presses it.
    */
    const next = page.getByRole("button", { name: /^next$/i });
    await next.click({ force: true });

    /* Still here. Advancing would have put the ratings on screen. */
    await expect(page.getByText(/step 1 of 2/i)).toBeVisible();
    await expect(page.getByText(/add the dates you worked with/i)).toBeVisible();
  });

  test("Next does not look ready while the dates are missing", async ({ page }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);
    await answerLocation(page, "review");
    /* The same route to the reported state; see the test above. */
    await page.getByLabel("From month").selectOption("01");
    await page.getByLabel("From year").selectOption("2023");
    await page.getByRole("checkbox", { name: /current/i }).check();
    await page.getByLabel("From month").selectOption("");
    await page.getByLabel("From year").selectOption("");

    const next = page.getByRole("button", { name: /^next$/i });
    await expect(next).toHaveAttribute("aria-disabled", "true");

    /*
      READ OFF THE DOM, not the class list. aria-disabled:opacity-50 is a Tailwind variant, and a
      variant that is not generated leaves the attribute set and the button looking perfectly
      ready - which is exactly what the screenshot showed.
    */
    const dimmed = await next.evaluate(
      (el) => parseFloat(getComputedStyle(el).opacity));
    expect(dimmed, "a button that refuses must not look ready").toBeLessThan(1);

    /*
      AND ONCE THE PERIOD IS ANSWERED AGAIN IT IS READY IN BOTH SENSES.

      Current has to be ticked a second time, and that is correct rather than a nuisance: taking
      From away disables Current and clears it, because a disabled control must never be the one
      thing that would clear a refusal. So a From on its own is still an unanswered period - no
      end date and no claim that it is ongoing - and the button is right to keep refusing until
      one of the two is given.
    */
    await page.getByLabel("From month").selectOption("01");
    await page.getByLabel("From year").selectOption("2023");
    await expect(next).toHaveAttribute("aria-disabled", "true");
    await page.getByRole("checkbox", { name: /current/i }).check();
    await expect(next).not.toHaveAttribute("aria-disabled", "true");
    /*
      POLLED, because the button carries transition-all: the opacity animates back to 1 and a
      single reading taken on the same tick catches it mid-flight at 0.5.
    */
    await expect.poll(
      () => next.evaluate((el) => parseFloat(getComputedStyle(el).opacity)),
      { message: "a button that is ready must look ready" },
    ).toBe(1);
  });
});

/**
 * A RESTORED DRAFT MUST NOT PUT THE FORM INTO A STATE NOBODY COULD HAVE TYPED.
 *
 * Reported from production with a screenshot: "Current" ticked while "From" was empty, on a step
 * whose Next then refuses. The controls make that unreachable - Current is disabled until a From
 * is given, and taking the From away clears it - so it can only arrive from the one place that
 * writes the period without going through them: restoring a saved draft, which set the two
 * fields independently and revalidated nothing.
 *
 * "Still working there" with no start says nothing at all, and it leaves the step stuck in a way
 * whose only exit is noticing that an unrelated-looking checkbox has to be cleared first.
 *
 * Here rather than beside the other resume tests because this file runs against the legacy
 * bundle, where the period is on screen as the form opens. On the role-aware bundle it lives on
 * the chosen role card, so a test there would be asserting about a control nothing had rendered.
 */
test.describe("A restored draft cannot claim an ongoing role with no start", () => {
  const seedDraft = async (page: any, over: Record<string, unknown>) => {
    await page.addInitScript(
      ([user, key, d]: [unknown, string, unknown]) => {
        localStorage.setItem("authUser", JSON.stringify(user));
        localStorage.setItem(key, JSON.stringify(d));
      },
      [MOCK_USER, scopedDraftKey("rmm_pending_review", MOCK_USER.id), {
        returnTo: `/manager/${TEST_MANAGER_ID}`,
        managerId: TEST_MANAGER_ID,
        /* Incomplete on purpose, so it resumes and waits rather than submitting itself. */
        modalRatings: {},
        reviewAttested: false,
        savedAt: Date.now(),
        ...over,
      }],
    );
    await mockManagerPage(page, { loggedIn: true, user: MOCK_USER });
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
  };

  test("an ongoing period with no start comes back unticked", async ({ page }) => {
    await seedDraft(page, {
      reviewWorkedFrom: { month: "", year: "" },
      reviewWorkedUntil: { month: "", year: "" },
      reviewCurrentlyWorking: true,
    });
    await clickWriteAReview(page);

    const current = page.getByRole("checkbox", { name: /current/i });
    await expect(current).toBeVisible({ timeout: 15_000 });
    await expect(current).not.toBeChecked();
  });

  /**
   * THE PRODUCTION SEQUENCE, REPRODUCED.
   *
   * Four frames showed From blank, then "Add a 'To' date or check 'Current' to mark this as
   * ongoing" appearing beside it, then Current becoming tickable, then Next going solid over two
   * date boxes that still looked empty.
   *
   * A <select> whose value matches no <option> renders BLANK while the state keeps the value.
   * An unpadded month - "9" where the options are "01".."12" - does exactly that: invisible on
   * screen, and isFilled() true in memory, which is what unlocks Current and then the step.
   *
   * This is the only writer of the period that is not the control itself, so that is where such
   * a value has to have come from and where it has to be refused.
   */
  test("a month the selects cannot show is dropped, not kept invisibly", async ({ page }) => {
    await seedDraft(page, {
      /* Unpadded: isFilled() says yes, the select shows nothing. */
      reviewWorkedFrom: { month: "9", year: "2020" },
      reviewWorkedUntil: { month: "", year: "" },
      reviewCurrentlyWorking: false,
    });
    await clickWriteAReview(page);

    const current = page.getByRole("checkbox", { name: /current/i });
    await expect(current).toBeVisible({ timeout: 15_000 });

    /* What the field shows and what the form believes must be the same thing. */
    await expect(page.getByLabel("From month")).toHaveValue("");
    await expect(page.getByLabel("From year")).toHaveValue("");
    await expect(page.getByText(/to mark this as ongoing/i)).toHaveCount(0);
    await expect(current, "an invisible start must not unlock the ongoing tick").toBeDisabled();
  });

  test("an ongoing period WITH a start is left exactly as it was", async ({ page }) => {
    /*
      The other half, and the one that stops this becoming a fix that quietly drops a real answer:
      somebody who said "since March 2021, still there" gets that back untouched.
    */
    await seedDraft(page, {
      reviewWorkedFrom: { month: "03", year: "2021" },
      reviewWorkedUntil: { month: "", year: "" },
      reviewCurrentlyWorking: true,
    });
    await clickWriteAReview(page);

    const current = page.getByRole("checkbox", { name: /current/i });
    await expect(current).toBeVisible({ timeout: 15_000 });
    await expect(current).toBeChecked();
    await expect(page.getByLabel("From year")).toHaveValue("2021");
  });
});

/**
 * OPENING A DATE DROPDOWN AND LEAVING IT MUST CHANGE NOTHING.
 *
 * Reported from production, in the reporter's words: "the user clicked and exited it... nothing
 * was selected but it was enough to make the form believe something was there."
 *
 * The form then showed a warning about the end date, unlocked "Current", and lit up Next - over
 * two date boxes that still looked empty.
 */
test.describe("Touching a date box without choosing", () => {
  test.beforeEach(async ({ page }) => {
    await mockManagerPage(page);
  });

  test("opening and leaving the From boxes leaves the form empty", async ({ page }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);
    await answerLocation(page, "review");

    const month = page.getByLabel("From month");
    const year  = page.getByLabel("From year");

    /* Open it, leave it, and go elsewhere - the whole of what was described. */
    await month.click();
    await page.keyboard.press("Escape");
    await year.click();
    await page.keyboard.press("Escape");
    await page.getByText(/when did you work with/i).click();

    await expect(month).toHaveValue("");
    await expect(year).toHaveValue("");
    /* This message only appears when the form thinks a start date is there. */
    await expect(page.getByText(/to mark this as ongoing/i)).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: /current/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /^next$/i }))
      .toHaveAttribute("aria-disabled", "true");
  });

  /** The same, driven from the keyboard, which is where a select is easiest to half-answer. */
  test("tabbing through the From boxes leaves the form empty", async ({ page }) => {
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await clickWriteAReview(page);
    await answerLocation(page, "review");

    await page.getByLabel("From month").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");

    await expect(page.getByLabel("From month")).toHaveValue("");
    await expect(page.getByLabel("From year")).toHaveValue("");
    await expect(page.getByText(/to mark this as ongoing/i)).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: /current/i })).toBeDisabled();
  });
});
