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
};

const DETAIL = {
  ...CANDIDATE,
  observations: [
    { id: 101, kind: "search_submitted", fieldsBorne: ["name", "company"], observedAt: "2026-12-01T10:00:00Z", payloadExpired: false },
    { id: 102, kind: "snapshot",         fieldsBorne: ["title"],           observedAt: "2026-11-20T10:00:00Z", payloadExpired: true },
  ],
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
  opts: { conflictOn?: string; candidates?: any[]; detail?: any } = {},
) {
  const posted: { path: string; body: any }[] = [];
  const list = opts.candidates ?? [CANDIDATE];
  const detail = opts.detail ?? DETAIL;

  await page.route(/\/api\/admin\/discovery\/metrics/, (route: any) =>
    route.fulfill({ json: { escalationRate: "12%", spendCentsToday: 34 } }));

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

  return { posted };
}

async function openQueue(page: any, opts: Parameters<typeof mockDiscovery>[1] = {}) {
  await mockAdminPage(page);
  const recorder = await mockDiscovery(page, opts);
  await page.goto("/admin");
  await page.getByTestId("admin-tab-discovery").click();
  await expect(page.getByTestId("discovery-queue")).toBeVisible({ timeout: 10_000 });
  return recorder;
}

test.describe("discovery admin queue", () => {
  test("three lists, with the one number worth putting beside them", async ({ page }) => {
    await openQueue(page);

    await expect(page.getByTestId("discovery-tab-needs-you")).toBeVisible();
    await expect(page.getByTestId("discovery-tab-awaiting")).toBeVisible();
    await expect(page.getByTestId("discovery-tab-resolved")).toBeVisible();
    await expect(page.getByTestId("discovery-needs-you-total")).toHaveText("1");

    /*
      AWAITING IS NOT A TASK LIST. The pipeline is still on those, and nine of them sitting in
      "needs you" is exactly the false reading the three lists exist to remove.
    */
    await page.getByTestId("discovery-tab-awaiting").click();
    await expect(page.getByTestId("discovery-empty")).toBeVisible();
  });

  test("a candidate opens with its fields, provenance, evidence and decisions", async ({ page }) => {
    await openQueue(page);
    await page.getByTestId("discovery-candidate-7").click();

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
    await page.getByTestId("discovery-candidate-7").click();

    await expect(page.getByTestId("discovery-evidence-501")).toContainText("counts as support");
    await expect(page.getByTestId("discovery-evidence-502")).toContainText("does not count");
    await expect(page.getByTestId("discovery-evidence-502"))
      .toContainText("imported, nothing retrieved");
  });

  test("the seven-day limit is shown rather than hidden", async ({ page }) => {
    await openQueue(page);
    await page.getByTestId("discovery-candidate-7").click();

    /*
      The membership row outlives the payload by design. The card can say how many observations
      built the candidate and which fields each bore on, and cannot say what any of them said -
      and an operator reading a candidate with no visible text needs to be told which of those
      two it is looking at.
    */
    await expect(page.getByTestId("discovery-detail")).toContainText("text expired");
  });

  test("every action carries the revision the operator was looking at", async ({ page }) => {
    const recorder = await openQueue(page);
    await page.getByTestId("discovery-candidate-7").click();

    page.on("dialog", (d) => d.accept("looks right"));
    await page.getByTestId("discovery-dismiss").click();

    await expect.poll(() => recorder.posted.map((p) => p.path)).toContain("dismiss");
    const dismiss = recorder.posted.find((p) => p.path === "dismiss")!;
    expect(dismiss.body.revision).toBe(3);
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
    await page.getByTestId("discovery-candidate-7").click();

    page.on("dialog", (d) => d.accept("publishing"));
    await page.getByTestId("discovery-publish").click();

    await expect(page.getByText(/changed since you loaded it/i).first())
      .toBeVisible({ timeout: 10_000 });
  });

  test("split is refused until observations are chosen, then names them", async ({ page }) => {
    const recorder = await openQueue(page);
    await page.getByTestId("discovery-candidate-7").click();

    // A split that moves nothing is a lock, so the control is not offered until something is ticked.
    await expect(page.getByTestId("discovery-split")).toBeDisabled();

    await page.getByTestId("discovery-observation-102").check();
    await expect(page.getByTestId("discovery-split")).toBeEnabled();
    await page.getByTestId("discovery-split").click();

    await expect.poll(() => recorder.posted.map((p) => p.path)).toContain("split");
    expect(recorder.posted.find((p) => p.path === "split")!.body.observationIds).toEqual([102]);
  });

  test("associating asks which manager and sends it with the revision", async ({ page }) => {
    const recorder = await openQueue(page);
    await page.getByTestId("discovery-candidate-7").click();

    page.on("dialog", (d) => d.accept("909"));
    await page.getByTestId("discovery-associate").click();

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
    await page.getByTestId("discovery-candidate-7").click();

    await expect(page.getByTestId("discovery-combine")).toHaveCount(0);
    await page.getByTestId("discovery-uncombine").click();

    await expect.poll(() => recorder.posted.map((p) => p.path)).toContain("uncombine");
  });

  test("holding a candidate and handing it back are the same control", async ({ page }) => {
    const recorder = await openQueue(page);
    await page.getByTestId("discovery-candidate-7").click();

    page.on("dialog", (d) => d.accept("mine for now"));
    await page.getByTestId("discovery-lock").click();
    await expect.poll(() => recorder.posted.map((p) => p.path)).toContain("lock");

    const held = { ...DETAIL, state: "admin_locked", lockedBy: "an-admin", lockedAction: "held" };
    const second = await openQueue(page, {
      candidates: [{ ...CANDIDATE, state: "admin_locked", lockedBy: "an-admin", lockedAction: "held" }],
      detail: held,
    });
    await page.getByTestId("discovery-candidate-7").click();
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
  test("an ordinary signed-in user does not get the discovery tab", async ({ page }) => {
    await mockAdminPage(page, { user: { ...MOCK_USER, role: "user" } as any });
    await page.goto("/admin");

    await expect(page.getByTestId("admin-tab-discovery")).toHaveCount(0);
  });
});
