import { test, expect } from "./base";
import { MOCK_ADMIN_USER, mockAdminPage } from "./fixtures";

/**
 * THE ADMIN QUEUE COSTS ONE REQUEST, NOT ONE PER ROW.
 *
 * Reported from RateMyManagers production on 2026-12-06, and this panel carried the identical fan-out: refreshing the admin panel three times made the whole
 * page fail with `{"error":"Too many requests. Please try again later."}`, and the console filled
 * with `GET /api/managers/<id>/reviews?limit=10` returning 429.
 *
 * It was never a rate-limit problem. The panel loaded the pending queue and then fired one further
 * request per row to fetch that row's ratings. The queue's limit defaults to 50 server-side, so a
 * single page load cost up to 59 requests against a budget of 200 per minute per address - and the
 * third refresh crossed it. The limiter was doing exactly its job; the page was asking fifty-one
 * times for something it could ask for once.
 *
 * `GET /api/admin/pending-managers` now carries each row's ratings, batched in one query for the
 * whole page, and the panel reads them off the row it already has.
 *
 * Both halves are asserted, because either one alone passes in the broken world:
 *   - zero per-row requests, which is the bug; and
 *   - the ratings still on screen, since an admin approving a manager is deciding about their
 *     ratings and must not be shown a queue with them silently missing.
 */

/** Twenty rows, each carrying its own ratings exactly as the endpoint now sends them. */
function queueOf(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: 9000 + i,
    name: `Pending Person ${i}`,
    title: "Director",
    company: `Company ${i}`,
    submittedBy: "testuser",
    createdAt: new Date().toISOString(),
    isAutoCreated: false,
    duplicateCandidates: [],
    reviews: [
      {
        id: 50_000 + i,
        author: `Rater ${i}`,
        overallRating: 4,
        /* The card shows the role the rating was left against, not any free-form text: a rating
           here is scores. See the render in Admin.tsx. */
        managerTitle: "Director",
        managerCompany: `Company ${i}`,
        disposition: "live",
        createdAt: new Date().toISOString(),
        ratings: {},
      },
    ],
  }));
}

test("loading the admin queue fires no per-row ratings request", async ({ page }) => {
  const ROWS = 20;
  const perRowCalls: string[] = [];
  const nearestCalls: any[] = [];

  await mockAdminPage(page, { user: MOCK_ADMIN_USER, pendingManagers: queueOf(ROWS) });

  /*
    Count them rather than block them. Fulfilling these would hide the bug: the page would look
    perfectly correct in the test while still costing one request per row in production, which is
    precisely how this shipped.
  */
  await page.route(/\/api\/managers\/\d+\/reviews/, (route) => {
    perRowCalls.push(route.request().url());
    return route.fulfill({ json: { data: [], total: 0 } });
  });

  /*
    THE SAME RULE, FOR THE TITLE SUGGESTIONS ADDED AFTERWARDS.

    The queue now also asks what the house spelling of each row's title is, so that approving a
    row does not quietly publish a new variant into the picker. That question has the same shape as
    the ratings did and would have the same failure: one request per card is one request per card
    whatever it is asking about. Counted here rather than only in the discovery spec because this
    is the file with twenty rows in it.
  */
  await page.route(/\/api\/admin\/roles\/nearest/, (route) => {
    nearestCalls.push(route.request().postDataJSON?.() ?? null);
    return route.fulfill({ json: {} });
  });

  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: /Admin Panel/i })).toBeVisible({ timeout: 10_000 });

  // The queue has rendered, so anything it was going to ask for has been asked for.
  await expect(page.getByText("Pending Person 0")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(`Pending Person ${ROWS - 1}`)).toBeVisible();

  /*
    THE BUG ITSELF, asserted before the rendering below so that a regression reports the cause
    rather than a symptom of it. Reintroducing the per-row fetch makes this line fail naming the
    count; leaving it until last would instead fail on a missing rater's name, which sends the
    reader looking at the card markup.
  */
  expect(
    perRowCalls,
    `the panel must read each row's ratings from the queue response. It made ${perRowCalls.length} `
    + `per-row request(s) instead, which with a 50-row queue is what exhausted the 200/min rate `
    + `limit after three refreshes in production.`
  ).toEqual([]);

  /*
    And the ratings are on screen, from the queue payload alone. Asserted on the rater's name,
    which is what the card actually renders - exact, because getByText matches substrings and
    "Rater 1" would otherwise also match "Rater 10" through "Rater 19".

    This half matters as much as the count: a panel that simply stopped showing ratings would
    satisfy the assertion above, and would quietly leave admins approving managers without seeing
    what they are approving.
  */
  await expect(page.getByText("Rater 0", { exact: true })).toBeVisible();
  await expect(page.getByText(`Rater ${ROWS - 1}`, { exact: true })).toBeVisible();

  /*
    One request for twenty rows, carrying the distinct titles rather than one per card. Twenty rows
    share one title here, which is itself the point: the page asks about SPELLINGS, and a queue of
    fifty directors is one question.
  */
  expect(
    nearestCalls.length,
    `the title suggestions must be asked for once for the whole page. ${nearestCalls.length} `
    + `request(s) were made for ${ROWS} rows.`
  ).toBe(1);
  expect(nearestCalls[0]?.titles).toEqual(["Director"]);
});

test("a queue row with no ratings says so without asking the server", async ({ page }) => {
  const perRowCalls: string[] = [];

  await mockAdminPage(page, {
    user: MOCK_ADMIN_USER,
    pendingManagers: [
      {
        id: 9100,
        name: "Ratingless Person",
        title: "Manager",
        company: "QuietCo",
        submittedBy: "testuser",
        createdAt: new Date().toISOString(),
        isAutoCreated: false,
        duplicateCandidates: [],
        reviews: [],
      },
    ],
  });

  await page.route(/\/api\/managers\/\d+\/reviews/, (route) => {
    perRowCalls.push(route.request().url());
    return route.fulfill({ json: { data: [], total: 0 } });
  });

  await page.goto("/admin");
  await expect(page.getByText("Ratingless Person")).toBeVisible({ timeout: 10_000 });

  await expect(page.getByText(/No reviews yet/i)).toBeVisible();
  expect(perRowCalls, "an empty list is an answer; it is not a reason to go and ask")
    .toEqual([]);
});
