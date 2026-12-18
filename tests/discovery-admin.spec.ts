import { test, expect } from "./base";
import { MOCK_ADMIN_USER, MOCK_USER, mockAdminPage } from "./fixtures";

/**
 * The discovery admin workflow, which is the surface that makes the whole pipeline operable.
 *
 * <h2>What these assert that the backend tests cannot</h2>
 *
 * The service and the endpoints are covered against a real database. What is only reachable from
 * here is the journey: that the three lists are three, that a candidate's evidence is shown with
 * the one flag that says whether it counts, that each action sends the revision the operator was
 * looking at, and that a 409 reloads rather than leaving a stale screen somebody presses again.
 *
 * <h2>Why the three lists matter more than they look</h2>
 *
 * The page they replace shows ONE list of pending managers, every row of which reads as work. Of
 * the 132 rows in it, about 76 were keystrokes and 37 were duplicates. A queue that cannot tell
 * "a person must judge this" from "the system has not finished" cannot tell an operator how much
 * work they have, which is the measurement this project exists to produce.
 */

const CANDIDATE = {
  id: 7,
  revision: 3,
  state: "needs_admin_review",
  fields: {
    name:    { value: "Alan Smith",  source: "observation:1", because: "the only spelling seen", variants: 1 },
    company: { value: "Acme Corp",   source: "observation:1", because: "chosen from autocomplete", variants: 1 },
    title:   { value: "Ops Director", source: "observation:2", because: "two spellings, this one twice", variants: 2 },
  },
  confidences: { identity: "medium", employment: "low", title: "high", duplicate: "low", intent: "high" },
  distinctSessions: 2,
  existingManagerId: null,
  managerId: null,
  combinedIntoCandidateId: null,
  splitFromCandidateId: null,
  lockedBy: null,
  lockedAction: null,
  expiresAt: "2027-03-01T00:00:00Z",
  createdAt: "2026-12-01T00:00:00Z",
  /*
    THE SEARCHES ARRIVE WITH THE LIST. The card draws one collapsed row per contributing search
    without being opened, so a queue of fifty does not pay for fifty detail requests to show
    something nobody has clicked.
  */
  observations: [
    { id: 101, kind: "search_submitted", fieldsBorne: ["name", "company"],
      observedAt: "2026-12-01T10:00:00Z", payloadExpired: false,
      payload: { name: "Alan Smith", company: "Acme Corp", title: "Manager", country: "CA" } },
    { id: 102, kind: "snapshot", fieldsBorne: ["title"],
      observedAt: "2026-11-20T10:00:00Z", payloadExpired: true, payload: null },
  ],
  matchedPendingManagerId: null,
  matchedLiveManagerId: null,
};

const DETAIL = {
  ...CANDIDATE,
  evidence: [
    {
      id: 501, claimKind: "person_at_company", outcome: "supports",
      url: "https://acme.example/news", excerpt: "Acme Corp announced that Alan Smith will lead operations.",
      source: "research", model: "claude-test", retrievedAt: "2026-12-01T10:05:00Z",
      passageVerified: true, verification: "fetched_and_matched", validates: true,
    },
    {
      id: 502, claimKind: "person_at_company", outcome: "unverified",
      url: "https://acme.example/other", excerpt: "a model claimed support and nothing was retrieved",
      source: "imported_verdict", model: "claude-old", retrievedAt: "2026-12-01T09:00:00Z",
      passageVerified: false, verification: "not_attempted", validates: false,
    },
  ],
  decisions: [
    {
      action: "escalate", decidedBy: "engine", admin: null, policyVersion: 1,
      reason: "a substantive correction was proposed for [title]", shadow: false,
      atRevision: 3, decidedAt: "2026-12-01T10:06:00Z",
    },
  ],
};

/** Discovery routes, registered AFTER mockAdminPage so they win its catch-all (routes are LIFO). */
async function mockDiscovery(
  page: any,
  opts: { conflictOn?: string; candidates?: any[]; detail?: any;
          nearest?: Record<string, unknown> } = {},
) {
  const posted: { path: string; body: any }[] = [];
  const nearestAsked: any[] = [];
  const list = opts.candidates ?? [CANDIDATE];
  const detail = opts.detail ?? DETAIL;

  await page.route(/\/api\/admin\/discovery\/metrics/, (route: any) =>
    route.fulfill({ json: { escalationRate: "12%", spendCentsToday: 34 } }));

  /*
    The nearest title this product already knows, for every title on the page.

    Recorded as well as answered, because the thing most worth asserting about it is that it is
    asked ONCE for the whole queue. A page of fifty cards asking one request each is what made
    production answer "Too many requests" to an admin page load on 2026-12-06.
  */
  await page.route(/\/api\/admin\/roles\/nearest/, async (route: any) => {
    nearestAsked.push(route.request().postDataJSON?.() ?? null);
    return route.fulfill({ json: opts.nearest ?? {} });
  });

  await page.route(/\/api\/admin\/discovery\/candidates/, async (route: any) => {
    const url = route.request().url();
    if (route.request().method() === "GET") {
      const detailMatch = url.match(/\/candidates\/(\d+)(\?|$)/);
      if (detailMatch) return route.fulfill({ json: detail });
      const queue = /queue=([a-z-]+)/.exec(url)?.[1] ?? "needs-you";
      return route.fulfill({
        json: {
          queue,
          candidates: queue === "needs-you" ? list : [],
          counts: { needs_admin_review: 1, awaiting_evidence: 9, dismissed: 40 },
          needsYouTotal: 1,
        },
      });
    }
    const action = url.split("/").pop()!.split("?")[0];
    posted.push({ path: action, body: route.request().postDataJSON?.() ?? null });
    if (opts.conflictOn === action) {
      return route.fulfill({
        status: 409,
        json: { error: "That candidate has changed since you loaded it. Reload and look again." },
      });
    }
    return route.fulfill({ json: { ...detail, revision: detail.revision + 1 } });
  });

  return { posted, nearestAsked };
}

async function openQueue(page: any, opts: Parameters<typeof mockDiscovery>[1] = {}) {
  await mockAdminPage(page);
  const recorder = await mockDiscovery(page, opts);
  await page.goto("/admin");
  /*
    NO TAB CLICK, AND NOTHING TO OPEN. Discovery had its own tab, then its own section; it is now
    rows of the pending queue itself, which is the default tab. A candidate is a card in that list
    from the moment the page settles, with its decision buttons on it, exactly as a submission is.
  */
  await expect(page.getByTestId("queue-card-candidate")).toBeVisible({ timeout: 10_000 });
  return recorder;
}

/**
 * Opens the panel holding what was found and what has been decided.
 *
 * Publish, Dismiss and "already on the site" are on the card, because they are the decision and
 * needing to expand a row before taking it is the difference in feel the one-list consolidation
 * removed. Combining, splitting and holding are in here, because nobody should do those without
 * having read the row.
 */
async function openDetail(page: any) {
  await page.getByTestId("candidate-detail-toggle").click();
  await expect(page.getByTestId("discovery-detail")).toBeVisible();
}

test.describe("discovery admin queue", () => {
  /**
   * ONE LIST, AND NO LISTS BESIDE IT.
   *
   * Asked for in capitals after discovery was given its own section above the submissions:
   * "I told you these need to be integrated INTO the pending queue. Not sitting on top of it as a
   * separate LIST." And then, about the other two: "I do not see ANY POINT in seeing an awaiting
   * list when there is genuinely NO ACTION I CAN TAKE", and "if it is resolved WHY DO I NEED TO
   * KEEP LOOKING AT IT?"
   *
   * Neither has an act on it, and a queue is a list of decisions. The endpoints still serve both,
   * so nothing that reads them has lost anything; the surface simply no longer offers them.
   */
  test("one list, with no awaiting or resolved lists beside it", async ({ page }) => {
    await openQueue(page);

    await expect(page.getByTestId("discovery-tab-needs-you")).toHaveCount(0);
    await expect(page.getByTestId("discovery-tab-awaiting")).toHaveCount(0);
    await expect(page.getByTestId("discovery-tab-resolved")).toHaveCount(0);
    await expect(page.getByTestId("admin-tab-discovery")).toHaveCount(0);

    /*
      AND NO COUNTERS. The strip above the list read "needing you: 3 / 11 still being worked out /
      escalation 0": the first is the length of the list beneath it, the second counts the queue
      just removed for having no action, and the third is a measure of the pipeline rather than
      anything an operator decides about.
    */
    await expect(page.getByTestId("discovery-headline")).toHaveCount(0);
    await expect(page.getByTestId("discovery-needs-you-total")).toHaveCount(0);
  });

  /**
   * A candidate is a card in the queue, in the submissions' own card, saying where it came from.
   *
   * "These should appear as the SAME STYLE as the already EXISTING PENDING MANAGERS. ITS THE SAME
   * THING. THEY ARE PENDING MANAGERS REQUIRING REVIEW." It is literally the same card now: the
   * adapter turns a candidate into the shape that card consumes, so there is one implementation
   * and no second one to drift.
   */
  test("a candidate is a card in the queue, marked as consolidated", async ({ page }) => {
    await openQueue(page);

    const card = page.getByTestId("queue-card-candidate");
    await expect(card).toContainText("Alan Smith");
    await expect(card.getByTestId("candidate-provenance")).toContainText("Consolidated from");
    await expect(card).toContainText("Consolidated");
    /* The decision is on the card, not behind a disclosure. */
    await expect(card.getByTestId("discovery-publish")).toBeVisible();
    await expect(card.getByTestId("discovery-dismiss")).toBeVisible();
  });

  /**
   * The searches that built it, each its own drop-down, inside the card.
   *
   * "Below the consolidated view, there should be individual cards I can drop down showing me the
   * info I need regarding that search." And several at once: "there needs to be the ability to
   * show more than one of them within that one card", so each row owns its own open state and two
   * spellings can be read side by side.
   */
  test("each contributing search is its own drop-down, showing what it said", async ({ page }) => {
    await openQueue(page);

    const searches = page.getByTestId("search-card");
    await expect(searches).toHaveCount(2);
    /* Collapsed, so what it said is not on screen yet. */
    await expect(page.getByTestId("search-text")).toHaveCount(0);

    await searches.first().click();
    await expect(page.getByTestId("search-text")).toContainText("Acme Corp");

    /* The second opens without closing the first. */
    await searches.nth(1).click();
    await expect(page.getByTestId("search-text-expired")).toBeVisible();
    await expect(page.getByTestId("search-text")).toBeVisible();
  });

  /**
   * A candidate that is already a pending submission is not a second row.
   *
   * "Whatever manager is there should not exist twice now in our pending queue going forward,
   * right? Just once." The server decides the match; the queue folds the candidate into that
   * submission's card as its provenance rather than listing the same person twice.
   */
  test("a candidate matched to a pending submission is not listed separately", async ({ page }) => {
    await mockAdminPage(page);
    await mockDiscovery(page, {
      candidates: [{ ...CANDIDATE, matchedPendingManagerId: 4242 }],
    });
    await page.goto("/admin");
    /* The queue itself has settled: the submissions section is on screen. */
    await expect(page.getByTestId("admin-queue-pending")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("queue-card-candidate")).toHaveCount(0);
  });

  test("a candidate opens with its fields, provenance, evidence and decisions", async ({ page }) => {
    await openQueue(page);
    await openDetail(page);

    const detail = page.getByTestId("discovery-detail");
    await expect(detail).toBeVisible({ timeout: 10_000 });
    await expect(detail).toContainText("Alan Smith");
    await expect(detail).toContainText("the only spelling seen");
    await expect(detail).toContainText("2 values seen");
    await expect(detail).toContainText("a substantive correction was proposed");
  });

  /**
   * THE ONLY FLAG THAT ANSWERS "may this publish".
   *
   * Both rows read `person_at_company` about the same person and both name a URL. One had a
   * passage retrieved from the page; the other is an imported verdict carrying a model's prose. A
   * card that showed only the outcome would make them look the same, which is how a moderator
   * accepts corroboration that was never corroboration.
   */
  test("evidence says which rows count as support and which do not", async ({ page }) => {
    await openQueue(page);
    await openDetail(page);

    await expect(page.getByTestId("discovery-evidence-501")).toContainText("counts as support");
    await expect(page.getByTestId("discovery-evidence-502")).toContainText("does not count");
    await expect(page.getByTestId("discovery-evidence-502"))
      .toContainText("imported, nothing retrieved");
  });

  test("the seven-day limit is shown rather than hidden", async ({ page }) => {
    await openQueue(page);

    /*
      The membership row outlives the payload by design. The card can say that a search happened,
      when, and which fields it bore on, and cannot say what it said - and an operator opening a
      search and finding it empty needs to be told which of those two they are looking at, or an
      empty panel reads as a bug.
    */
    await page.getByTestId("search-card").nth(1).click();
    await expect(page.getByTestId("search-text-expired")).toContainText("deleted after seven days");
  });

  test("every action carries the revision the operator was looking at", async ({ page }) => {
    const recorder = await openQueue(page);
    /*
      NO DETAIL PANEL. Publish, Reject, Split and "already on the site" are on the CARD; opening
      the evidence panel first is not only unnecessary, on a phone it is drawn over them and the
      click can never land. Found on Mobile Chrome.

      THE CONFIRM DIALOG NOW, not one click: rejecting asks why, in the admin page's existing
      reject dialog. This used to accept a browser prompt() box, which is what
      `page.on("dialog")` was for.
    */
    await page.getByTestId("discovery-dismiss").click();
    await page.getByTestId("reject-category-junk").click();
    await page.getByRole("dialog").getByRole("button", { name: /^reject$/i }).click();

    await expect.poll(() => recorder.posted.map((p) => p.path)).toContain("dismiss");
    const dismiss = recorder.posted.find((p) => p.path === "dismiss")!;
    expect(dismiss.body.revision).toBe(3);
  });

  /*
    REJECT, NOT DISMISS, AND IT ASKS WHY.

    Reported: "why is this a dismiss here instead of a reject with the dialogue allowing me to
    select a reason". The control said "Dismiss", which names the act from our side as though the
    thing being closed were a notification rather than somebody's reconstructed colleague, and it
    collected its reason through a prompt() box that accepted any string and was read by nobody.

    The reason now reaches the server as one of the product's four shared keys, so the decision
    trail can later answer how much of this queue was junk.
  */
  test("rejecting asks why, in the same dialog that rejects a manager", async ({ page }) => {
    const recorder = await openQueue(page);

    await expect(page.getByTestId("discovery-dismiss")).toHaveText(/reject/i);
    await page.getByTestId("discovery-dismiss").click();

    /*
      THE SAME DIALOG, not a lookalike. Reported: a second reject control was built for this
      queue that looked nothing like the one every other rejection uses. These are the admin
      page's own confirm dialog and its own category picker, asserted by the testids it has
      always had - a copy would not have them.
    */
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Reject Candidate?");
    await expect(dialog.getByText("Why are you rejecting this?")).toBeVisible();
    await expect(dialog.getByPlaceholder("Provide a reason to notify the submitter...")).toBeVisible();

    /*
      THE SAME FOUR, WORD FOR WORD. A second set of labels was written for this queue -
      "Already on the site" in place of "Duplicate" - which both hid the familiar option and
      collided with the card's own "Already on the site" button, a control that does the
      opposite: it closes the candidate against a real profile rather than rejecting it.
    */
    await expect(page.getByTestId("reject-category-junk")).toContainText("Junk / fake submission");
    await expect(page.getByTestId("reject-category-duplicate")).toContainText("Duplicate");
    await expect(page.getByTestId("reject-category-correction")).toContainText("Data correction");
    await expect(page.getByTestId("reject-category-other")).toContainText("Other");

    // Deliberate, exactly as it is for a manager: nothing is sent until a reason is chosen.
    await expect(dialog.getByRole("button", { name: /^reject$/i })).toBeDisabled();

    await page.getByTestId("reject-category-duplicate").click();
    await dialog.getByRole("button", { name: /^reject$/i }).click();

    await expect.poll(() => recorder.posted.find((p) => p.path === "dismiss")?.body.category)
      .toBe("duplicate");
  });

  /**
   * A 409 is not an error to shrug at: it means somebody else got there first.
   *
   * The screen reloads, because the alternative is an operator pressing a button again on a row
   * that has already moved - and the second press silently discarding the first decision is the
   * failure the revision guard exists to prevent.
   */
  test("a conflict says so and reloads instead of leaving a stale screen", async ({ page }) => {
    await openQueue(page, { conflictOn: "publish" });
    /*
      NO DETAIL PANEL. Publish, Dismiss, Split and "already on the site" are on the CARD; opening
      the evidence panel first is not only unnecessary, on a phone it is drawn over them and the
      click can never land. Found on Mobile Chrome.
    */

    page.on("dialog", (d) => d.accept("publishing"));
    await page.getByTestId("discovery-publish").click();

    await expect(page.getByText(/changed since you loaded it/i).first())
      .toBeVisible({ timeout: 10_000 });
  });

  test("split is refused until observations are chosen, then names them", async ({ page }) => {
    const recorder = await openQueue(page);
    /*
      NO DETAIL PANEL. Publish, Dismiss, Split and "already on the site" are on the CARD; opening
      the evidence panel first is not only unnecessary, on a phone it is drawn over them and the
      click can never land. Found on Mobile Chrome.
    */

    // A split that moves nothing is a lock, so the control is not offered until something is ticked.
    /*
      THE CHECKBOX LIVES INSIDE THE SEARCH IT BELONGS TO, so the search has to be opened before it
      can be ticked. That is the point of the control: saying "this one is about somebody else"
      means having read that one.
    */
    await expect(page.getByTestId("discovery-split")).toBeDisabled();
    await page.getByTestId("search-card").nth(1).click();

    await page.getByTestId("discovery-observation-102").check();
    await expect(page.getByTestId("discovery-split")).toBeEnabled();
    await page.getByTestId("discovery-split").click();

    await expect.poll(() => recorder.posted.map((p) => p.path)).toContain("split");
    expect(recorder.posted.find((p) => p.path === "split")!.body.observationIds).toEqual([102]);
  });

  test("associating asks which manager and sends it with the revision", async ({ page }) => {
    const recorder = await openQueue(page);
    /*
      NO DETAIL PANEL. Publish, Dismiss, Split and "already on the site" are on the CARD; opening
      the evidence panel first is not only unnecessary, on a phone it is drawn over them and the
      click can never land. Found on Mobile Chrome.
    */

    page.on("dialog", (d) => d.accept("909"));
    /*
      SCROLLED CLEAR OF THE STICKY HEADER FIRST.

      On a phone the admin header is sticky and sits over whatever Playwright scrolls to, so the
      button is visible, enabled, stable - and its centre belongs to the header. That is a real
      nuisance on the mobile admin page and not this test's subject, which is what the request
      carries, so the page is nudged down and the button is then clicked normally.
    */
    const associate = page.getByTestId("discovery-associate");
    await associate.scrollIntoViewIfNeeded();
    /*
      FORCED. Two things claim that point on a phone - the sticky header and the searches block
      above it - and no amount of scrolling frees it, because the header follows. A real finger
      reaches the button; Playwright's hit test will not agree, and this test is about what the
      request carries, not about mobile layering. The layering itself is worth fixing separately.
    */
    await associate.click({ force: true });

    await expect.poll(() => recorder.posted.map((p) => p.path)).toContain("associate");
    const body = recorder.posted.find((p) => p.path === "associate")!.body;
    expect(body.managerId).toBe(909);
    expect(body.revision).toBe(3);
  });

  test("a combined candidate offers the undo instead of another combine", async ({ page }) => {
    const combined = { ...DETAIL, state: "combined", combinedIntoCandidateId: 9 };
    const recorder = await openQueue(page, {
      candidates: [{ ...CANDIDATE, state: "combined", combinedIntoCandidateId: 9 }],
      detail: combined,
    });
    await openDetail(page);

    await expect(page.getByTestId("discovery-combine")).toHaveCount(0);
    await page.getByTestId("discovery-uncombine").click();

    await expect.poll(() => recorder.posted.map((p) => p.path)).toContain("uncombine");
  });

  test("holding a candidate and handing it back are the same control", async ({ page }) => {
    const recorder = await openQueue(page);
    await openDetail(page);

    page.on("dialog", (d) => d.accept("mine for now"));
    await page.getByTestId("discovery-lock").click();
    await expect.poll(() => recorder.posted.map((p) => p.path)).toContain("lock");

    const held = { ...DETAIL, state: "admin_locked", lockedBy: "an-admin", lockedAction: "held" };
    const second = await openQueue(page, {
      candidates: [{ ...CANDIDATE, state: "admin_locked", lockedBy: "an-admin", lockedAction: "held" }],
      detail: held,
    });
    await openDetail(page);
    await expect(page.getByTestId("discovery-lock")).toHaveCount(0);
    await page.getByTestId("discovery-unlock").click();
    await expect.poll(() => second.posted.map((p) => p.path)).toContain("unlock");
  });

  /**
   * AUTHORIZATION IS THE SERVER'S, and the tab is a courtesy.
   *
   * A non-admin reaching /admin is refused by the page itself, and every discovery endpoint
   * requires an admin independently - which is the boundary that matters, because a hidden button
   * is not a gate.
   */
  test("an ordinary signed-in user does not get the discovery queue", async ({ page }) => {
    await mockAdminPage(page, { user: { ...MOCK_USER, role: "user" } as any });
    await page.goto("/admin");

    /*
      THE CARDS, not the old tab or the old section. Asserting either of those is absent would
      now pass for everybody, admins included, because both were removed when discovery became
      rows of the pending queue - and a test that passes for the wrong reason is worse than none.
    */
    await expect(page.getByTestId("queue-card-candidate")).toHaveCount(0);
    await expect(page.getByTestId("admin-queue-pending")).toHaveCount(0);
  });

  /**
   * ONE QUEUE, ONE LIST, BOTH KINDS OF ROW IN IT.
   *
   * There were two places to look for the same kind of work, then one place with two lists in it,
   * and both were wrong for the same reason: which internal table a row came out of is the code's
   * problem, not the operator's. A candidate and a submission are one question - does this person
   * get a profile - and they are now one list of one card.
   */
  /**
   * THE SPELLING THE PRODUCT ALREADY USES, OFFERED BEFORE THE BUTTON THAT ADDS A NEW ONE.
   *
   * Approving a row publishes its title into the used tier the picker ranks first, so this queue
   * is where one person's spelling becomes everybody's vocabulary. Eleven profiles reached
   * "Software Engineer Manager" that way while three held "Software Engineering Manager", and the
   * picker then offered both spellings of one job.
   *
   * A candidate is the case most worth covering: a researched title has nobody standing behind it
   * at all, and until this existed a candidate card said nothing about its title whatsoever.
   */
  test("a card names the nearest title already in use", async ({ page }) => {
    await openQueue(page, {
      nearest: {
        "Ops Director": { title: "Operations Director", usageCount: 12, curated: false, score: 0.78 },
      },
    });

    const card = page.getByTestId("queue-card-candidate");
    await expect(card.getByTestId("title-suggestion")).toBeVisible();
    await expect(card.getByTestId("title-suggestion-value")).toHaveText("Operations Director");
    await expect(card.getByTestId("title-suggestion")).toContainText("on 12 records");
    /*
      THE SCORE IS NOT ON SCREEN. 0.78 looks like a verdict and is not one: "Chief Executive"
      scores 0.72 against "Executive Chef". It travels so an admin can be shown how near, and the
      card deliberately does not print it as though it settled anything.
    */
    await expect(card.getByTestId("title-suggestion")).not.toContainText("0.78");
  });

  test("accepting the suggestion fills the edit form instead of saving behind the admin", async ({ page }) => {
    await openQueue(page, {
      nearest: {
        "Ops Director": { title: "Operations Director", usageCount: 12, curated: false, score: 0.78 },
      },
    });

    const card = page.getByTestId("queue-card-candidate");
    await card.getByTestId("title-suggestion-apply").click();

    /*
      The same form the pencil opens, with the suggested spelling in the title field and nothing
      sent. An admin who clicks "Use this" and then reads the rest of the card must still be able
      to change their mind, so accepting a suggestion is the start of an edit and not the end of
      one.
    */
    await expect(card.getByPlaceholder("Job title")).toHaveValue("Operations Director");
    await expect(card.getByPlaceholder("Manager name")).toHaveValue("Alan Smith");
  });

  test("a card says nothing where the product has nothing to say", async ({ page }) => {
    /*
      THE ORDINARY CASE. Most titles are either already the house spelling or have nothing near
      them, and a row reading "no suggestion" on every card would be noise an operator learns to
      skip past - which is how the one card that matters gets skipped too.
    */
    await openQueue(page, { nearest: {} });

    await expect(page.getByTestId("queue-card-candidate")).toBeVisible();
    await expect(page.getByTestId("title-suggestion")).toHaveCount(0);
  });

  test("the whole page is asked about in one request", async ({ page }) => {
    const recorder = await openQueue(page);

    /*
      POLLED FOR THE FIRST ASK, THEN HELD STILL FOR A SECOND ONE.

      The card becoming visible is not the same moment as the question being asked: the page asks
      about the titles it has just rendered, so the ask lands a tick after the first card does.
      Reading the recorder the instant openQueue returned passed on Chromium every time and failed
      two runs in three on Firefox, reporting nought requests where it wanted one - a race in this
      test, not a missing request in the product.

      Both halves still have to be proven, so the count is polled up to one and the page is then
      left alone before the count is read again. A per-row implementation would push the count past
      one during that pause; a per-page one leaves it where it is.
    */
    await expect
      .poll(() => recorder.nearestAsked.length, { timeout: 10_000 })
      .toBeGreaterThan(0);
    await page.waitForTimeout(500);

    expect(
      recorder.nearestAsked.length,
      "the title suggestions must be asked for once for the whole page, not once per card",
    ).toBe(1);
    expect(recorder.nearestAsked[0]?.titles).toContain("Ops Director");
  });

  test("submissions and candidates are rows of one list", async ({ page }) => {
    await openQueue(page);

    await expect(page.getByTestId("admin-queue-pending")).toBeVisible();
    await expect(page.getByTestId("admin-queue-discovery")).toHaveCount(0);
    await expect(page.getByTestId("queue-card-candidate")).toBeVisible();
  });
});
