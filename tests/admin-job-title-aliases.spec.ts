import { test, expect } from "./base";
import { mockAdminPage } from "./fixtures";

/**
 * THE JOB TITLE ALIAS PANEL: where an unrecognised spelling gets an answer.
 *
 * <h2>What this covers that the sibling spec does not</h2>
 *
 * <p>`admin-job-titles.spec.ts` covers curating a title the list does not OFFER. This covers a
 * title the list does not RECOGNISE, which is a different question: does this spelling MEAN
 * something already curated? No rule can settle that - the production sweep of 2026-12-16 scored
 * "Chief Executive" against "Executive Chef" at 0.72, above any threshold worth having - so the
 * model proposes and an admin decides.
 *
 * <h2>The three things these tests are really protecting</h2>
 *
 * <ol>
 *   <li><b>Nothing is applied behind the admin's back.</b> A recommendation renders as a choice,
 *       never as a change that has already happened.</li>
 *   <li><b>"Could not tell" is an answer, not a failure.</b> It is the answer that stops real
 *       people's job titles being rewritten on a guess, and it must not read as an error.</li>
 *   <li><b>A preview the admin read is the set the apply acts on.</b> The fingerprint goes back
 *       with the apply, and a refusal is reported rather than retried.</li>
 * </ol>
 */

const PROPOSALS = {
  aliases: [
    {
      key: "software engineer manager",
      recommendation: "existing",
      state: "proposed",
      source: "ai",
      canonicalTitle: "Software Engineering Manager",
      proposedTitle: null,
      rationale: "A grammatical variant of the same words.",
      model: "claude-haiku-5-5",
      promptVersion: 1,
      candidates: { offered: [
        { title: "Software Engineering Manager", usageCount: 3, score: 0.91 },
        { title: "Engineering Manager", usageCount: 14, score: 0.62 },
      ] },
      classificationCarried: false,
      decidedAt: null,
      createdAt: "2026-12-16T10:00:00",
    },
    {
      key: "dental hygienist",
      recommendation: "new",
      state: "proposed",
      source: "ai",
      canonicalTitle: null,
      proposedTitle: "Dental Hygienist",
      rationale: "A real job the catalogue does not hold.",
      model: "claude-haiku-5-5",
      promptVersion: 1,
      candidates: { offered: [] },
      classificationCarried: false,
      decidedAt: null,
      createdAt: "2026-12-16T10:00:00",
    },
    {
      key: "lead",
      recommendation: "insufficient",
      state: "proposed",
      source: "ai",
      canonicalTitle: null,
      proposedTitle: null,
      rationale: "Too vague to place: no function is named.",
      model: "claude-haiku-5-5",
      promptVersion: 1,
      candidates: { offered: [{ title: "Team Lead", usageCount: 2, score: 0.5 }] },
      classificationCarried: false,
      decidedAt: null,
      createdAt: "2026-12-16T10:00:00",
    },
  ],
  count: 3,
};

const APPROVED = {
  aliases: [
    {
      key: "software engineer manager",
      recommendation: "existing",
      state: "approved",
      source: "manual",
      canonicalTitle: "Software Engineering Manager",
      proposedTitle: null,
      rationale: "A grammatical variant of the same words.",
      model: "claude-haiku-5-5",
      promptVersion: 1,
      candidates: { offered: [] },
      classificationCarried: false,
      decidedAt: "2026-12-16T11:00:00",
      createdAt: "2026-12-16T10:00:00",
    },
  ],
  count: 1,
};

const PREVIEW = {
  key: "software engineer manager",
  target: "Software Engineering Manager",
  affectedRows: 11,
  managers: 11,
  interviews: 0,
  fingerprint: "abc123",
  sample: [
    { id: "1", name: "Dana Reyes", company: "Northwind", title: "Software Engineer Manager", status: "approved" },
  ],
  classification: {
    fromFamily: "Engineering", fromSeniority: "Manager", fromSource: "manual",
    toFamily: null, toSeniority: null, toSource: null,
  },
};

interface Recorded {
  decisions: any[];
  applies: any[];
  retires: any[];
  passes: string[];
}

async function openAliases(page: any, opts: {
  list?: any;
  preview?: any;
  applyResult?: any;
  retireResult?: any;
  pass?: any;
  passStatus?: number;
} = {}): Promise<Recorded> {
  const recorded: Recorded = { decisions: [], applies: [], retires: [], passes: [] };

  /*
    AFTER mockAdminPage. It installs one catch-all for /api/admin to avoid LIFO surprises, and
    routes are last-registered-wins, so anything registered before it is never reached.
  */
  await mockAdminPage(page);
  await page.route("**/api/admin/job-titles/unlisted**", (r: any) => r.fulfill({ json: { data: [] } }));
  await page.route("**/api/admin/job-titles/aliases", (r: any) =>
    r.fulfill({ json: opts.list ?? PROPOSALS }));
  await page.route("**/api/admin/job-titles/aliases/resolve", (r: any) => {
    recorded.passes.push("resolve");
    return r.fulfill({ status: opts.passStatus ?? 200,
      json: opts.pass ?? { pass: "resolve", asked: 3, proposed: 3, skipped: 0, failed: 0, titles: [] } });
  });
  await page.route("**/api/admin/job-titles/aliases/refresh", (r: any) => {
    recorded.passes.push("refresh");
    return r.fulfill({ json: { pass: "refresh", asked: 0, proposed: 0, skipped: 0, failed: 0, titles: [] } });
  });
  await page.route("**/api/admin/job-titles/aliases/decision", (r: any) => {
    const body = JSON.parse(r.request().postData() ?? "{}");
    recorded.decisions.push(body);
    return r.fulfill({ json: {
      key: body.key,
      state: body.decision === "rejected" ? "rejected" : "approved",
      title: body.title ?? "Software Engineering Manager",
      catalogueId: 42,
    } });
  });
  await page.route("**/api/admin/job-titles/aliases/preview**", (r: any) =>
    r.fulfill({ json: opts.preview ?? PREVIEW }));
  await page.route("**/api/admin/job-titles/aliases/apply", (r: any) => {
    recorded.applies.push(JSON.parse(r.request().postData() ?? "{}"));
    return r.fulfill({ json: opts.applyResult
      ?? { key: "software engineer manager", applied: true, rows: 11, title: "Software Engineering Manager" } });
  });
  await page.route("**/api/admin/job-titles/aliases/retire", (r: any) => {
    recorded.retires.push(JSON.parse(r.request().postData() ?? "{}"));
    return r.fulfill({ json: opts.retireResult
      ?? { key: "software engineer manager", state: "retired", reverted: 9, housedReverted: 2, superseded: 1, needsReview: 3 } });
  });
  await page.route("**/api/admin/job-titles/aliases/applications**", (r: any) =>
    r.fulfill({ json: { key: "software engineer manager", count: 1, applications: [
      { source: "manager", rowId: "1", oldTitle: "Software Engineer Manager",
        newTitle: "Software Engineering Manager", outcome: "applied", revertedTo: null,
        appliedAt: "2026-12-16T11:05:00" },
    ] } }));

  await page.goto("/admin");
  await page.getByRole("button", { name: "Job Titles" }).click();
  return recorded;
}

test.describe("Admin: job title recommendations", () => {
  test("shows each unrecognised title, what was recommended and why", async ({ page }) => {
    await openAliases(page);

    await expect(page.getByTestId("alias-row")).toHaveCount(3);
    await expect(page.getByText("A grammatical variant of the same words.")).toBeVisible();
    /*
      The candidates are collapsed but present. An admin overruling a recommendation needs to see
      what else was on the table, and the score with it: how near, never how right.
    */
    await page.getByTestId("alias-row").filter({ hasText: "software engineer manager" })
      .getByTestId("alias-candidates-toggle").click();
    await expect(page.getByText("Engineering Manager · 14 in use · 0.62 similar")).toBeVisible();
  });

  test("a recommendation renders as a choice, never as a change already made", async ({ page }) => {
    const recorded = await openAliases(page);

    /*
      THE WHOLE POINT OF THE PANEL. Loading it must send no decision at all: a proposal houses
      nothing and changes nothing until somebody presses a button. If this ever fails, the model
      is silently rewriting real people's job titles.
    */
    await expect(page.getByTestId("alias-row")).toHaveCount(3);
    expect(recorded.decisions).toEqual([]);
    expect(recorded.applies).toEqual([]);
  });

  test("accepting an existing title sends the decision and nothing else", async ({ page }) => {
    const recorded = await openAliases(page);

    await page.getByTestId("alias-row").filter({ hasText: "software engineer manager" })
      .getByTestId("alias-use-existing").click();

    await expect.poll(() => recorded.decisions).toEqual([
      { key: "software engineer manager", decision: "approved", title: undefined },
    ]);
    /*
      A decision is not an application. Approving governs future writes; rewriting the eleven
      profiles already stored is a separate step with its own preview, and pressing this must not
      start it.
    */
    expect(recorded.applies).toEqual([]);
  });

  test("a new title can be corrected before it is added", async ({ page }) => {
    const recorded = await openAliases(page);
    const row = page.getByTestId("alias-row").filter({ hasText: "dental hygienist" });

    await expect(row.getByTestId("alias-proposed-title")).toHaveValue("Dental Hygienist");
    await row.getByTestId("alias-proposed-title").fill("Registered Dental Hygienist");
    await row.getByTestId("alias-accept-new").click();

    await expect.poll(() => recorded.decisions).toEqual([
      { key: "dental hygienist", decision: "approved", title: "Registered Dental Hygienist" },
    ]);
  });

  test("typing in the proposed title keeps the caret: one tree, props only", async ({ page }) => {
    await openAliases(page);
    const field = page.getByTestId("alias-row").filter({ hasText: "dental hygienist" })
      .getByTestId("alias-proposed-title");

    /*
      THE REGRESSION SECTION 46 NAMES. Rendering a field one way when it is empty and another way
      when it has a value unmounts the input on the first keystroke and the word vanishes. This
      field is one tree whose props change, so clearing it and typing a word keeps every letter
      and the focus.
    */
    await field.fill("");
    await field.type("Hygienist");
    await expect(field).toHaveValue("Hygienist");
    await expect(field).toBeFocused();
  });

  test("\"could not tell\" is offered as an answer, not as a failure", async ({ page }) => {
    const recorded = await openAliases(page);
    const row = page.getByTestId("alias-row").filter({ hasText: "Too vague to place" });

    /*
      It must not read as an error. The model was asked and declined, which is the outcome that
      protects everybody carrying the spelling from a guess - and the admin still gets the same
      two controls, so declining costs one look rather than the question.
    */
    await expect(row.getByText(/no match was confident enough/i)).toBeVisible();
    await expect(row.getByTestId("alias-accept-new")).toBeDisabled();

    await row.getByTestId("alias-reject").click();
    await expect.poll(() => recorded.decisions).toEqual([
      { key: "lead", decision: "rejected", title: undefined },
    ]);
  });

  test("rejecting sends a rejection and never a title", async ({ page }) => {
    const recorded = await openAliases(page);

    await page.getByTestId("alias-row").filter({ hasText: "software engineer manager" })
      .getByTestId("alias-reject").click();

    await expect.poll(() => recorded.decisions.map((d: any) => d.decision)).toEqual(["rejected"]);
    expect(recorded.decisions[0].title).toBeUndefined();
  });
});

test.describe("Admin: applying an accepted title to records already stored", () => {
  test("the preview says how many records and shows some of them", async ({ page }) => {
    await openAliases(page, { list: APPROVED });

    await page.getByTestId("alias-preview").click();
    await expect(page.getByTestId("alias-affected")).toHaveText("11");
    await expect(page.getByTestId("alias-preview-sample")).toContainText("Dana Reyes");
    /*
      A hand-made classification moving with the title is a fact an admin should see before it
      happens, not afterwards in an audit row.
    */
    await expect(page.getByText(/role family and seniority set by hand would move/i)).toBeVisible();
  });

  test("the apply quotes back the fingerprint of the preview that was read", async ({ page }) => {
    const recorded = await openAliases(page, { list: APPROVED });

    await page.getByTestId("alias-preview").click();
    await expect(page.getByTestId("alias-affected")).toHaveText("11");
    await page.getByTestId("alias-apply").click();

    /*
      THE FINGERPRINT IS THE CONSENT. A count cannot tell that one row left the affected set while
      another joined it; the digest covers every affected row's identity and its current title, so
      the server can refuse an apply whose set has moved. Sending it is what makes that refusal
      possible, so an apply without it is the bug.
    */
    await expect.poll(() => recorded.applies).toEqual([
      { key: "software engineer manager", fingerprint: "abc123" },
    ]);
  });

  test("a set that moved since the preview is reported, not retried", async ({ page }) => {
    const recorded = await openAliases(page, {
      list: APPROVED,
      applyResult: { key: "software engineer manager", applied: false, reason: "stale_preview" },
    });

    await page.getByTestId("alias-preview").click();
    await expect(page.getByTestId("alias-affected")).toHaveText("11");
    await page.getByTestId("alias-apply").click();

    await expect(page.getByText(/changed since this preview/i)).toBeVisible();
    /*
      Once. Retrying with the same fingerprint would be refused again, and retrying with a fresh
      one would apply to a set the admin never saw.
    */
    await expect.poll(() => recorded.applies.length).toBe(1);
  });

  test("withdrawing reports what went back and what needs a person", async ({ page }) => {
    const recorded = await openAliases(page, { list: APPROVED });

    await page.getByTestId("alias-retire").click();

    await expect.poll(() => recorded.retires).toEqual([{ key: "software engineer manager" }]);
    /*
      Eleven were changed and eleven are not claimed back. Three cannot be attributed to this alias
      and are reported for a person rather than guessed at, because an incorrect automatic reversal
      is worse than a row somebody has to look at.
    */
    await expect(page.getByText(/11 put back, 3 need a look/i)).toBeVisible();
  });

  test("the history shows what was rewritten and to what", async ({ page }) => {
    await openAliases(page, { list: APPROVED });

    await page.getByTestId("alias-history").click();
    await expect(page.getByTestId("alias-history-row"))
      .toContainText("Software Engineer Manager → Software Engineering Manager · applied");
  });

  test("a title the catalogue was simply missing cannot be withdrawn", async ({ page }) => {
    await openAliases(page, { list: { count: 1, aliases: [{
      ...APPROVED.aliases[0],
      key: "dental hygienist",
      state: "promoted",
      recommendation: "new",
      canonicalTitle: "Dental Hygienist",
      proposedTitle: "Dental Hygienist",
    }] } });

    /*
      There is no alias to withdraw: the title is curated under its own spelling and the catalogue
      block houses it. V138's conflict triggers make an approved alias for a catalogued key
      impossible in both directions, so offering "withdraw" here would offer something the database
      refuses.
    */
    await expect(page.getByTestId("alias-retire")).toHaveCount(0);
    await expect(page.getByTestId("alias-preview")).toBeVisible();
  });
});

test.describe("Admin: running the resolution pass", () => {
  test("asks for a pass and says how many titles came back", async ({ page }) => {
    const recorded = await openAliases(page);

    await page.getByTestId("resolve-titles").click();
    await expect.poll(() => recorded.passes).toEqual(["resolve"]);
    await expect(page.getByText(/3 titles resolved/i)).toBeVisible();
  });

  test("a paused switch says so rather than \"nothing found\"", async ({ page }) => {
    await openAliases(page, { pass: {
      pass: "resolve", asked: 0, proposed: 0, skipped: 2, failed: 0,
      titles: [{ key: "lead", title: "Lead", status: "ai_paused", detail: "no call was made" }],
    } });

    await page.getByTestId("resolve-titles").click();
    /*
      A run that asked nothing because an operator switched AI off is not a run that found nothing.
      Reading them the same way is how somebody concludes the queue is clear when it is untouched.
    */
    await expect(page.getByText(/switched off/i)).toBeVisible();
  });

  test("a deployment with no key says that, rather than failing silently", async ({ page }) => {
    await openAliases(page, { passStatus: 503, pass: { error: "not configured" } });

    await page.getByTestId("resolve-titles").click();
    await expect(page.getByText(/not configured on this deployment/i)).toBeVisible();
  });

  test("re-checking proposals is a separate button", async ({ page }) => {
    const recorded = await openAliases(page);

    await page.getByTestId("refresh-titles").click();
    await expect.poll(() => recorded.passes).toEqual(["refresh"]);
    await expect(page.getByText(/nothing left to ask about/i)).toBeVisible();
  });
});
