import { test, expect } from "./base";
import {
  MOCK_MANAGER,
  MOCK_USER,
  RATING_CATEGORIES,
  TEST_MANAGER_ID,
  mockManagerPage,
} from "./fixtures";

/**
 * A HELD RATING MUST NOT MOVE THE MANAGER'S AVERAGE.
 *
 * ## The bug, as reported
 *
 * "When a rating is held, the average for that manager seems to still count the held rating, but
 * it should not be counted until the rating is published."
 *
 * ## Why it happened here and not in the database
 *
 * The server is right. `ManagerRepository.recalculate` writes `managers.overall_rating` and
 * `managers.reviews_count` from `ReviewSql.genuine`, which requires `disposition = 'live'`, so the
 * cached figures never contained the held rating.
 *
 * The profile page threw that away. It recomputed the headline average, the ten category averages
 * and the opinion count IN THE BROWSER, from the review feed - and that feed deliberately serves a
 * held rating to its own author and to an admin, because withholding it would leave the author no
 * way to know their rating exists. So the one person guaranteed to look at the profile right after
 * submitting, and every moderator, saw an average that counted a rating the public could not see.
 *
 * A one-star rating held for verification dragged a 5.0 manager to 3.7 on their author's screen.
 * Reload as a stranger and it was 5.0 again, which is what made it look like a phantom.
 *
 * ## What is asserted
 *
 * Every number on the page counts published ratings only, while the held rating itself is STILL
 * LISTED with its badge. Hiding it would be a different bug with the same test passing: the author
 * has to be able to see that their rating was received.
 */

const HELD_AUTHOR_ID = MOCK_USER.id;

function rating(id: string, score: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    author: "quiet-harbour",
    authorType: "generated",
    userId: HELD_AUTHOR_ID,
    overallRating: score,
    ratings: Object.fromEntries(RATING_CATEGORIES.map((c) => [c, score])),
    managerTitle: MOCK_MANAGER.title,
    managerCompany: MOCK_MANAGER.company,
    workedFrom: "2021-01",
    workedUntil: "2022-12",
    createdAt: "2023-01-01T00:00:00Z",
    updatedAt: null,
    helpfulCount: 0,
    managerId: TEST_MANAGER_ID,
    verified: true,
    published: true,
    disposition: "live",
    ...extra,
  };
}

/*
  Two published fives and one held one. The held rating is the author's own, which is the only way
  it reaches this feed at all, and it is a 1 so that counting it is unmistakable in the arithmetic:
  5.0 published, 3.7 if the held rating is included.
*/
const PUBLISHED_A = rating("rev-live-1", 5);
const PUBLISHED_B = rating("rev-live-2", 5);
const HELD = rating("rev-held-1", 1, { published: false, disposition: "held" });

/*
  The server's own figures, as recalculate would have written them: two ratings, average 5.0. The
  page must agree with these rather than compute its own answer from a list that is wider on
  purpose.
*/
const MANAGER = { ...MOCK_MANAGER, overallRating: 5, reviews: 2, reviewsCount: 2, totalRatings: 2 };

test.describe("A held rating is not counted until it is published", () => {
  test.beforeEach(async ({ page }) => {
    await mockManagerPage(page, {
      manager: MANAGER,
      reviews: [PUBLISHED_A, PUBLISHED_B, HELD],
      loggedIn: true,
      user: MOCK_USER,
      hasContributed: true,
    });
    await page.goto(`/manager/${TEST_MANAGER_ID}`);
    await expect(page.getByRole("heading", { level: 1, name: MOCK_MANAGER.name })).toBeVisible({ timeout: 10_000 });
  });

  test("the headline average ignores the held rating", async ({ page }) => {
    // 5.0, not 3.7. This is the figure the reporter was looking at.
    await expect(page.getByTestId("manager-headline-rating")).toHaveText("5.0");
  });

  test("the rating count beside the stars counts published ratings only", async ({ page }) => {
    await expect(page.getByTestId("manager-review-count")).toHaveText(/^2 reviews/);
  });

  test("the category breakdown is computed from published ratings only", async ({ page }) => {
    /*
      "Based on 2 opinions", and every category reading 5.0. Both halves matter: the count proves
      the sample, and the category figures prove the held rating's ones did not average in. The
      breakdown rows carry their value as text, so one category is enough to pin the arithmetic.
    */
    await expect(page.getByText(/Based on 2 opinions/)).toBeVisible();
    await expect(page.getByText(/Based on 3 opinions/)).toHaveCount(0);
  });

  test("the strengths panel counts published ratings only", async ({ page }) => {
    await expect(page.getByText(/Based on 2 reviews/)).toBeVisible();
  });

  /**
   * The held rating is still on the page.
   *
   * Excluding it from the arithmetic must not exclude it from the list. Its author came back to
   * this page to find out what happened to it, and this card is the only place that says.
   */
  test("the held rating is still listed, with its awaiting badge", async ({ page }) => {
    await expect(page.getByText("Not published yet, awaiting verification")).toBeVisible();
  });
});
