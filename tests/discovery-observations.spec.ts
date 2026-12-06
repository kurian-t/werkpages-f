import { test, expect } from "./base";
import {
  MOCK_MANAGERS_LIST,
  MOCK_MANAGER,
  MOCK_USER,
  TEST_MANAGER_ID,
  mockFindManagerPage,
  mockManagerPage,
} from "./fixtures";

/**
 * The four observation events the clients send, asserted at the wire.
 *
 * <h2>Why at the wire and not at a function call</h2>
 *
 * Everything downstream - session assembly, candidate retrieval, the publication gates - reads
 * these bodies and nothing else. A unit test on `recordObservation` would prove the helper posts
 * what it is given; only this proves the PAGES call it, with the right kind, at the right moment.
 * The pipeline being fed nothing at all is an absence, and an absence has no symptom: the admin
 * queue is simply empty and looks like a quiet week.
 *
 * <h2>Fire and forget means nothing may break if it fails</h2>
 *
 * Every event here is posted without being awaited and with an empty catch. So each test also
 * asserts that the thing the visitor came to do still happened, which is the only way to notice
 * that an observation has started blocking a search or a rating form.
 */

/** Collects every observation body the page posts, and answers 202 like the server does. */
async function collectObservations(page: any): Promise<{ kinds: () => string[]; all: () => any[] }> {
  const seen: any[] = [];
  await page.route("**/api/managers/observe", async (route: any) => {
    try {
      seen.push(route.request().postDataJSON());
    } catch {
      seen.push({ unparsable: true });
    }
    await route.fulfill({ status: 202, json: { recorded: true } });
  });
  return {
    kinds: () => seen.map((o) => o?.kind),
    all: () => seen,
  };
}

test.describe("observation events", () => {
  test("submitting a search records search_submitted, and the search still runs", async ({ page }) => {
    const observed = await collectObservations(page);
    await mockFindManagerPage(page, { loggedIn: false });
    await page.goto("/search");

    await page.getByPlaceholder("First name").fill("Alex");
    await page.getByPlaceholder("Last name").fill("Johnson");
    await page.getByPlaceholder(/job title/i).fill("Engineering Manager");
    await page.getByPlaceholder("Company").fill("Acme Corp");
    await page.getByRole("button", { name: /^search$/i }).click();

    await expect.poll(() => observed.kinds()).toContain("search_submitted");

    const submitted = observed.all().find((o) => o.kind === "search_submitted");
    expect(submitted.name).toContain("Alex");
    expect(submitted.company).toBe("Acme Corp");
    expect(submitted.searchAttemptId).toBeTruthy();

    // AND THE SEARCH ITSELF HAPPENED. An observation that broke the search would be a far worse
    // bug than one that never recorded anything.
    await expect(page.getByText(MOCK_MANAGERS_LIST[0].name).first()).toBeVisible({ timeout: 10_000 });
  });

  /**
   * THE DEFAULTED COUNTRY IS NOT AN OBSERVATION ABOUT THE MANAGER.
   *
   * The location field is pre-filled from the visitor's own address, and a search that nobody
   * answered the location question on must not record where the SEARCHER was as a fact about the
   * person being looked up. `recordObservation` has always accepted `country`, so the risk is
   * sending it too eagerly rather than not at all.
   *
   * The flag is `confirmedByPerson`, which is false until somebody touches the field, so a
   * straight-through search sends null however the country box happens to be populated.
   */
  test("a search nobody answered the location on sends no country", async ({ page }) => {
    const observed = await collectObservations(page);
    await mockFindManagerPage(page, { loggedIn: false });
    await page.goto("/search");

    await page.getByPlaceholder("First name").fill("Alex");
    await page.getByPlaceholder("Last name").fill("Johnson");
    await page.getByPlaceholder(/job title/i).fill("Engineering Manager");
    await page.getByPlaceholder("Company").fill("Acme Corp");
    await page.getByRole("button", { name: /^search$/i }).click();

    await expect.poll(() => observed.kinds()).toContain("search_submitted");
    const submitted = observed.all().find((o) => o.kind === "search_submitted");
    expect(submitted.country, "a defaulted country is the searcher's, not the manager's").toBeNull();
    expect(submitted.state).toBeNull();
  });

  /**
   * manager_selected is what resolves a subject, so the id is the whole of it.
   *
   * An event naming nothing cannot resolve anything, which is why `recordObservation` drops a
   * selection with no id client-side as well as the server refusing it.
   */
  test("opening a result records manager_selected with the id", async ({ page }) => {
    const observed = await collectObservations(page);
    await mockFindManagerPage(page, { loggedIn: false });
    await page.goto("/search");

    await page.getByPlaceholder("First name").fill("Alex");
    await page.getByPlaceholder("Last name").fill("Johnson");
    await page.getByPlaceholder(/job title/i).fill("Engineering Manager");
    await page.getByPlaceholder("Company").fill("Acme Corp");
    await page.getByRole("button", { name: /^search$/i }).click();

    /*
      THE TILE, by its test id, because that is the element that carries the onNavigate hook.
      Clicking the NAME inside it is a click on a span, which may or may not bubble to the Link
      depending on how the card is laid out, and an event that fires only sometimes is worse than
      one that never fires.
    */
    const tile = page.getByTestId("manager-tile").first();
    await expect(tile).toBeVisible({ timeout: 10_000 });
    await tile.click();

    await expect.poll(() => observed.kinds()).toContain("manager_selected");
    const selected = observed.all().find((o) => o.kind === "manager_selected");
    expect(selected.selectedManagerId).toBeTruthy();
  });

  /**
   * rating_started says what somebody INTENDED, and nothing more.
   *
   * It qualifies the subject for research and feeds intent confidence. It is not evidence that
   * the named person holds that job, and the publication gates still need their own independent
   * support - which is why it is a distinct kind rather than another snapshot.
   */
  test("opening the rating form records rating_started for that manager", async ({ page }) => {
    const observed = await collectObservations(page);
    await mockManagerPage(page, { loggedIn: true, user: MOCK_USER });
    await page.goto(`/manager/${TEST_MANAGER_ID}`);

    /*
      "Write a review", which is this product's wording, and then the role menu if one appears.
      The menu asks WHICH role before the form opens, and rating_started must fire when the form
      opens rather than when the menu does: opening a menu is not starting a rating.
    */
    const rate = page.getByRole("button", { name: /write a review/i }).first();
    await expect(rate).toBeVisible({ timeout: 15_000 });
    await rate.click();

    const menu = page.getByTestId("review-menu");
    if (await menu.isVisible().catch(() => false)) {
      const unlisted = menu.getByTestId("review-menu-unlisted");
      if (await unlisted.isVisible().catch(() => false)) await unlisted.click();
      else await menu.getByTestId("review-menu-role").first().click();
    }

    await expect.poll(() => observed.kinds(), { timeout: 10_000 })
      .toContain("rating_started");
    const started = observed.all().find((o) => o.kind === "rating_started");
    expect(started.selectedManagerId).toBeTruthy();
    expect(started.name).toBe(MOCK_MANAGER.name);
  });

  /**
   * A browser that refuses sessionStorage still searches; it just teaches us less.
   *
   * Section 10 of the search-flow document: a visitor only knows they are searching, so nothing on
   * this path may surface an error. The whole helper is wrapped in a try, and the event is posted
   * with a null token rather than not at all.
   */
  test("a search still works when the observation endpoint is refusing", async ({ page }) => {
    await page.route("**/api/managers/observe", (route: any) =>
      route.fulfill({ status: 500, json: { error: "down" } }));
    await mockFindManagerPage(page, { loggedIn: false });
    await page.goto("/search");

    await page.getByPlaceholder("First name").fill("Alex");
    await page.getByPlaceholder("Last name").fill("Johnson");
    await page.getByPlaceholder(/job title/i).fill("Engineering Manager");
    await page.getByPlaceholder("Company").fill("Acme Corp");
    await page.getByRole("button", { name: /^search$/i }).click();

    await expect(page.getByText(MOCK_MANAGERS_LIST[0].name).first()).toBeVisible({ timeout: 10_000 });
  });
});
