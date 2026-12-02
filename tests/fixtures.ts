import { Page, expect } from "@playwright/test";

// ─── IDs ─────────────────────────────────────────────────────────────────────

/*
  A NUMERIC ID, BECAUSE A MANAGER ID IS A NUMBER.

  This was "playwright-test-manager", and that one string silently switched off the whole
  role-picker half of the review form in every spec that used it. BossProfile reads the employments
  the form offers with

      const id = manager?.id == null ? null : Number(manager.id);
      if (!id || Number.isNaN(id)) return;

  which is correct for production and NaN for a word. So GET /api/managers/:id/employments was
  never requested, the picker had no roles to offer, and step 1 showed only "Add a role at another
  employer" with Next disabled and no date fields anywhere - because the period lives inside the
  chosen role. 74 specs then waited thirty seconds for "From month" on a form that was behaving
  exactly as designed.

  Nothing reads this as a word: it is a path segment and the subject of route patterns, so a number
  serves both and is what the product actually passes.
*/
export const TEST_MANAGER_ID = "424242";
export const TEST_PENDING_MANAGER_ID = "pending-manager-1";

// ─── Mock users ──────────────────────────────────────────────────────────────

export const MOCK_USER = {
  id: "test-user-1",
  username: "testuser",
  firstName: "Test",
  lastName: "User",
  email: "test@example.com",
  role: "user",
  isBanned: false,
  hasContributed: true,
};

export const MOCK_ADMIN_USER = {
  id: "admin-user-1",
  username: "adminuser",
  firstName: "Admin",
  lastName: "User",
  email: "admin@example.com",
  role: "admin",
  isBanned: false,
};

export const MOCK_BANNABLE_USER = {
  id: "normal-user-1",
  username: "normaluser",
  firstName: "Normal",
  lastName: "User",
  isBanned: false,
};

// ─── Mock managers ───────────────────────────────────────────────────────────

export const TEST_COMPANY_SLUG = "acme-corp";
export const TEST_MANAGER_SLUG = "alex-johnson";

export const MOCK_MANAGER = {
  id: TEST_MANAGER_ID,
  slug: TEST_MANAGER_SLUG,
  companySlug: TEST_COMPANY_SLUG,
  name: "Alex Johnson",
  title: "Engineering Manager",
  company: "Acme Corp",
  status: "active",
  approvalStatus: "approved",
  image: "A",
  bio: "A test manager for Playwright tests.",
  overallRating: 3.8,
  totalRatings: 12,
  linkedinUrl: null,
  companyLogoUrl: null,
  careerHistory: [
    {
      id: "ch-1",
      title: "Engineering Manager",
      company: "Acme Corp",
      startDate: "2020-01",
      endDate: null,
    },
  ],
};

export const MOCK_PENDING_MANAGER = {
  id: TEST_PENDING_MANAGER_ID,
  slug: TEST_PENDING_MANAGER_ID,
  name: "Jane Smith",
  title: "Product Manager",
  company: "Beta Corp",
  status: "active",
  approvalStatus: "pending_approval",
  image: "J",
  bio: "A pending manager submission.",
  overallRating: null,
  totalRatings: 0,
  linkedinUrl: null,
  companyLogoUrl: null,
  careerHistory: [],
};

export const MOCK_MANAGERS_LIST = [
  {
    id: TEST_MANAGER_ID,
    name: "Alex Johnson",
    title: "Engineering Manager",
    company: "Acme Corp",
    overallRating: 3.8,
    reviews: 12,
    approvalStatus: "approved",
    image: "A",
  },
  {
    id: "manager-2",
    name: "Sarah Connor",
    title: "Product Manager",
    company: "Skynet Inc",
    overallRating: 4.5,
    reviews: 8,
    approvalStatus: "approved",
    image: "S",
  },
];

export const MOCK_COMPANIES_LIST = ["Acme Corp", "Skynet Inc", "Beta Corp"];

// Visitor geo as resolved from /api/geo (Cloudflare headers). Used to pre-fill the
// Add Manager form and to stamp ghost/find-or-create submissions.
export const MOCK_GEO = { country: "United States", state: "California", city: "San Francisco" };

// ─── Mock reviews ─────────────────────────────────────────────────────────────

export const RATING_CATEGORIES = [
  "Communication Style",
  "Perceived Approachability",
  "Perceived Clarity of Expectations",
  "Feedback Style",
  "Perceived Supportiveness",
  "Decision Making Style",
  "Organization and Planning Style",
  "Delegation Style",
  "Perceived Professional Demeanor",
  "Overall Working Experience",
];

export const MOCK_EXISTING_REVIEW = {
  id: "review-1",
  author: "testuser",
  authorType: "username",
  overallRating: 4,
  ratings: Object.fromEntries(RATING_CATEGORIES.map((c) => [c, 4])),
  managerTitle: "Engineering Manager",
  managerCompany: "Acme Corp",
  workedFrom: "2021-01",
  workedUntil: "2022-12",
  createdAt: "2023-01-01T00:00:00Z",
  updatedAt: null,
  helpfulCount: 0,
  managerId: TEST_MANAGER_ID,
};

/** Review as returned by GET /api/users/me/reviews (has managerName) */
export const MOCK_MY_REVIEW = {
  ...MOCK_EXISTING_REVIEW,
  managerName: "Alex Johnson",
};

export const MOCK_PENDING_SUBMISSION = {
  id: "pending-sub-1",
  name: "Jane Smith",
  title: "Product Manager",
  company: "Beta Corp",
  approvalStatus: "pending_approval",
  bio: null,
  linkedinUrl: null,
  image: "J",
  status: "active",
};

// ─── Mock notifications ───────────────────────────────────────────────────────

export const MOCK_NOTIFICATION_APPROVED = {
  id: "notif-1",
  type: "manager_approved",
  title: "Manager Approved",
  message: "Your manager submission 'Alex Johnson' has been approved and is now live.",
  read: false,
  createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
  managerId: TEST_MANAGER_ID,
};

export const MOCK_NOTIFICATION_REJECTED = {
  id: "notif-2",
  type: "manager_rejected",
  title: "Manager Rejected",
  message: "Your submitted manager profile for Bad Manager at Some Corp was not approved. Reason: Duplicate profile",
  read: true,
  createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  managerId: null,
};

// ─── Mock admin data ──────────────────────────────────────────────────────────

export const MOCK_PENDING_ADMIN_MANAGER = {
  id: "admin-pm-1",
  name: "John Doe",
  title: "VP Engineering",
  company: "Foo Inc",
  submittedBy: "testuser",
  createdAt: new Date().toISOString(),
  isAutoCreated: false,
};

export const MOCK_AUTO_CREATED_ADMIN_MANAGER = {
  id: "admin-pm-auto-1",
  name: "Go Person",
  title: "Engineer",
  company: "Go",
  submittedBy: null,
  createdAt: new Date().toISOString(),
  isAutoCreated: true,
};

export const MOCK_EDIT_REQUEST = {
  id: "edit-req-1",
  managerId: TEST_MANAGER_ID,
  managerName: "Alex Johnson",
  requestedBy: "testuser",
  proposedTitle: "Senior Engineering Manager",
  proposedCompany: "Acme Corp",
  currentTitle: "Engineering Manager",
  currentCompany: "Acme Corp",
  createdAt: new Date().toISOString(),
};

export const MOCK_BANNED_USER_ENTRY = {
  id: "ban-1",
  userId: "banned-user-1",
  username: "baduser",
  reason: "Spam",
  bannedBy: "adminuser",
  bannedAt: new Date().toISOString(),
};

export const MOCK_ADMIN_COMPANIES = [
  { id: 1, name: "Acme Corp",  status: "approved", managerCount: 3 },
  { id: 2, name: "Skynet Inc", status: "approved", managerCount: 1 },
];

/** Mock fixture for AddBoss search results (duplicate detection) */
export const MOCK_SIMILAR_MANAGERS: any[] = [];

// ─── Mock company data ────────────────────────────────────────────────────────

export const MOCK_COMPANY_LISTING = [
  {
    name: "Acme Corp",
    slug: TEST_COMPANY_SLUG,
    managerCount: 3,
    totalReviews: 15,
    avgRating: 4.1,
  },
  {
    name: "Skynet Inc",
    slug: "skynet-inc",
    managerCount: 1,
    totalReviews: 5,
    avgRating: 3.8,
  },
];

export const MOCK_COMPANY_PROFILE = {
  id: 1,
  name: "Acme Corp",
  managerCount: 2,
  totalReviews: 12,
  avgRating: 4.1,
  categoryAverages: {
    "Communication Style": 4.3,
    "Perceived Approachability": 4.5,
    "Perceived Clarity of Expectations": 4.0,
    "Feedback Style": 3.8,
    "Perceived Supportiveness": 4.2,
    "Decision Making Style": 3.9,
    "Organization and Planning Style": 4.1,
    "Delegation Style": 3.7,
    "Perceived Professional Demeanor": 4.4,
    "Overall Working Experience": 4.0,
  },
  managers: [
    {
      id: TEST_MANAGER_ID,
      name: "Alex Johnson",
      title: "Engineering Manager",
      overallRating: 4.3,
      reviewsCount: 8,
      company: "Acme Corp",
      approvalStatus: "approved",
    },
    {
      id: "manager-2",
      name: "Sam Lee",
      title: "Director of Engineering",
      overallRating: 3.9,
      reviewsCount: 4,
      company: "Acme Corp",
      approvalStatus: "approved",
    },
  ],
};

// ─── Page-level mock setup helpers ───────────────────────────────────────────

/**
 * Sets up API mocks for the manager profile page (BossProfile).
 * Register routes BEFORE navigating.
 */
export async function mockManagerPage(
  page: Page,
  opts: {
    manager?: typeof MOCK_MANAGER;
    existingUserReviews?: typeof MOCK_EXISTING_REVIEW[];
    /**
     * The PUBLIC review feed, which is a different question from existingUserReviews.
     *
     * The real endpoint serves an author their own held rating in this feed - withholding it
     * would leave them no way to know it exists - so a test about what the author sees has to be
     * able to say so. Defaults to empty, which is what every existing caller relied on.
     */
    reviews?: any[];
    loggedIn?: boolean;
    hasContributed?: boolean;
    user?: typeof MOCK_USER;
    /**
     * The roles the review form offers, from GET /api/managers/:id/employments.
     *
     * <p>Defaults to ONE recorded, rateable role matching the manager, because that is the
     * ordinary profile: somebody with a job we hold a record of. Nothing mocked this endpoint, so
     * it fell through the vite proxy to whatever backend was running and came back empty - which
     * left the review form offering only "Add a role at another employer", with Next disabled and
     * no date fields on screen at all. Every walk through the form then timed out, which is where
     * most of the suite's red came from.
     *
     * <p>Pass `[]` for a profile with no recorded role, which is the add-a-role path and a real
     * case: a search-created manager has no career_history row behind them.
     */
    employments?: any[];
  } = {}
) {
  /*
    Geo is mocked here, not left to the network.

    Nothing mocked /api/geo for a manager page, so it fell through the vite proxy to whatever
    backend happened to be running locally - and the manager form's first step waits on it. That
    passes on a machine with the backend up and hangs anywhere it is not, which includes CI. The
    suite was green here only because :8889 happened to be running.
  */
  await page.route(/\/api\/geo/, (route) => route.fulfill({ json: MOCK_GEO }));
  const {
    manager = MOCK_MANAGER,
    existingUserReviews = [],
    reviews = [],
    loggedIn = false,
    hasContributed = true,
    user = MOCK_USER,
    employments: roleEmployments = [{
      roleId: 9101,
      companyId: 501,
      company: manager.company,
      title: manager.title,
      state: "accepted",
      periodKnown: true,
      startDate: "2023-01-01",
      endDate: null,
      selectable: true,
      declaredCountry: null,
      declaredState: null,
      declaredCity: null,
    }],
  } = opts;

  await page.route("**/api/auth/me", (route) => {
    if (loggedIn) {
      route.fulfill({ json: { ...user, hasContributed } });
    } else {
      route.fulfill({ status: 401, json: { error: "Unauthorized" } });
    }
  });

  /*
    THE ROLES THE FORM ASKS ABOUT, before the manager payload itself.

    The path is `selectable-employments`, which is what fetchManagerEmployments actually calls -
    not `employments`. Registered as its own route because `/api/managers/:id` is matched with a
    `$` anchor and would not catch it anyway.

    Shape per the Employment type: roleId and companyId are real ids, `selectable` is true exactly
    when roleId is non-null, and `state: "accepted"` is what lets a rating against it publish at
    once. A 404 here would mean the SERVER's flag is off, which the client reads as "this flow does
    not exist" rather than as a failure, so returning one would quietly test the legacy path.
  */
  await page.route(new RegExp(`/api/managers/${manager.id}/selectable-employments`), (route) =>
    route.fulfill({ json: { managerId: manager.id, employments: roleEmployments } }));

  await page.route(
    new RegExp(`/api/managers/${manager.id}$`),
    (route) => {
      route.fulfill({ json: manager });
    }
  );

  // Slug-based lookup (used when navigating to /companies/:companySlug/managers/:managerSlug)
  await page.route(
    new RegExp(`/api/managers/by-slug/${manager.slug}`),
    (route) => {
      route.fulfill({ json: manager });
    }
  );

  // Reviews endpoint - GET (feed + per-user), POST (submit), DELETE (single review)
  await page.route(
    new RegExp(`/api/managers/${manager.id}/reviews`),
    (route) => {
      const method = route.request().method();

      if (method === "POST") {
        route.fulfill({
          status: 201,
          json: { ...MOCK_EXISTING_REVIEW, id: "review-new" },
        });
        return;
      }
      if (method === "DELETE") {
        route.fulfill({ status: 200, json: { success: true } });
        return;
      }

      const url = route.request().url();
      if (url.includes("userId=")) {
        route.fulfill({ json: { data: existingUserReviews } });
      } else {
        route.fulfill({ json: { data: reviews } });
      }
    }
  );

  await page.route(
    `**/api/managers/${manager.id}/career-segments`,
    (route) => route.fulfill({ json: { data: [] } })
  );

  await page.route(
    `**/api/managers/${manager.id}/pending-edits`,
    (route) => route.fulfill({ json: { data: [] } })
  );

  if (loggedIn) {
    await page.addInitScript((u) => {
      localStorage.setItem("authUser", JSON.stringify(u));
    }, { ...user, hasContributed });
  }
}

/**
 * Sets up API mocks for the Directory page.
 */
export async function mockDirectoryPage(
  page: Page,
  opts: {
    loggedIn?: boolean;
    hasContributed?: boolean;
    managers?: any[];
    searchResultsEmpty?: boolean;
    pendingSubmissions?: any[];
  } = {}
) {
  const {
    loggedIn = false,
    hasContributed = true,
    managers = MOCK_MANAGERS_LIST,
    searchResultsEmpty = false,
    pendingSubmissions = [],
  } = opts;

  await page.route("**/api/auth/me", (route) => {
    if (loggedIn) {
      route.fulfill({ json: { ...MOCK_USER, hasContributed } });
    } else {
      route.fulfill({ status: 401, json: { error: "Unauthorized" } });
    }
  });

  /*
    THE COMPLETED SEARCH IS A POST.

    A finished four-field search resolves the company and creates it when we do not hold it, which
    is a write and no longer sits behind a GET. The GET remains for read-only discovery and for
    paging. Both are mocked, from one body of logic, so a spec cannot pass against one verb while
    the product uses the other.
  */
  await page.route(/\/api\/managers\/search$/, (route) => {
    const body = route.request().postDataJSON() ?? {};
    const search = `${body.firstName ?? ""} ${body.lastName ?? ""}`.trim();
    if (searchResultsEmpty || search) {
      const filtered = searchResultsEmpty
        ? []
        : managers.filter((m: any) => m.name.toLowerCase().includes(search.toLowerCase()));
      return route.fulfill({ json: { data: filtered, total: filtered.length, hasMore: false } });
    }
    return route.fulfill({ json: { data: managers, total: managers.length, hasMore: false } });
  });

  // Matches /api/managers?limit=...&offset=... (the list endpoint)
  await page.route(/\/api\/managers\?/, (route) => {
    const url = new URL(route.request().url());
    /*
      THE FOUR-FIELD CONTRACT.

      All three manager-search entry points - /find, /directory and the Find a Manager form on a
      company profile - submit first name, last name, job title and company as separate
      parameters, and the server matches on the name while company and title rank rather than
      filter. This mock used to read a single `search` string, which the directory stopped sending
      when it moved onto the shared flow; the parameter was then always empty, so the mock
      returned the unfiltered list and the test believed the search had done nothing.

      `search` is still read as a fallback because the free-text browse path on /directory - a
      different feature from the manager-search form - does still use it.
    */
    const first = url.searchParams.get("firstName") || "";
    const last  = url.searchParams.get("lastName")  || "";
    const search = (first || last)
      ? `${first} ${last}`.trim()
      : (url.searchParams.get("search") || "");
    if (searchResultsEmpty || (search && search !== "")) {
      const filtered = searchResultsEmpty
        ? []
        : managers.filter((m) =>
            m.name.toLowerCase().includes(search.toLowerCase())
          );
      route.fulfill({
        json: { data: filtered, total: filtered.length },
      });
    } else {
      route.fulfill({ json: { data: managers, total: managers.length } });
    }
  });

  await page.route(/\/api\/geo/, (route) => route.fulfill({ json: MOCK_GEO }));

  await page.route("**/api/companies", (route) => {
    route.fulfill({ json: MOCK_COMPANIES_LIST });
  });

  await page.route(/\/api\/companies\/suggest/, (route) => {
    const url = new URL(route.request().url());
    const query = (url.searchParams.get("query") || "").toLowerCase();
    const matches = MOCK_COMPANIES_LIST
      .filter(c => c.toLowerCase().includes(query))
      .slice(0, 6)
      .map(name => ({
        name,
        domain: `${name.toLowerCase().replace(/\s+/g, "")}.com`,
      }));
    route.fulfill({ json: matches });
  });

  await page.route("**/api/users/me/submitted-managers", (route) => {
    if (loggedIn) {
      route.fulfill({ json: { data: pendingSubmissions } });
    } else {
      route.fulfill({ status: 401, json: { error: "Unauthorized" } });
    }
  });

  if (loggedIn) {
    await page.addInitScript((u) => {
      localStorage.setItem("authUser", JSON.stringify(u));
    }, { ...MOCK_USER, hasContributed });
  }
}

/**
 * Sets up API mocks for the AccountSettings page (/settings).
 * All list endpoints return { data: [...] } to match Axios res.data.data access.
 */
export async function mockAccountSettingsPage(
  page: Page,
  opts: {
    reviews?: any[];
    submittedManagers?: any[];
    user?: typeof MOCK_USER;
  } = {}
) {
  const { reviews = [MOCK_MY_REVIEW], submittedManagers = [], user = MOCK_USER } = opts;

  await page.route("**/api/auth/me", (route) =>
    route.fulfill({ json: user })
  );

  // Returns paginated response - component reads res.data.data, res.data.total
  await page.route(/\/api\/users\/me\/reviews/, (route) =>
    route.fulfill({ json: { data: reviews, total: reviews.length, limit: 50, offset: 0 } })
  );

  await page.route("**/api/users/me/submitted-managers", (route) =>
    route.fulfill({ json: { data: submittedManagers } })
  );

  // Edit review (PUT), legacy delete (DELETE), and unlink (POST .../unlink).
  //
  // THE UNLINK BRANCH IS NOT OPTIONAL. Rev 268 replaced deleting a rating with severing the
  // ownership link, and that is a POST to .../unlink, which this pattern matches but which fell
  // through to route.continue() - so it left the page, hit the vite proxy, and in CI found nothing
  // on :8889. Every test of the unlink row failed on a connection error rather than on anything it
  // was asserting. Matched on the suffix rather than on POST alone, so any other POST under a
  // review keeps continuing as before.
  await page.route(new RegExp("/api/managers/.+/reviews/.+"), (route) => {
    const method = route.request().method();
    if (method === "PUT") {
      route.fulfill({ status: 200, json: { ...MOCK_MY_REVIEW } });
    } else if (method === "DELETE") {
      route.fulfill({ status: 200, json: { success: true } });
    } else if (method === "POST" && route.request().url().endsWith("/unlink")) {
      route.fulfill({ status: 200, json: { success: true } });
    } else {
      route.continue();
    }
  });

  // Edit submitted manager
  await page.route(new RegExp("/api/managers/[^/]+$"), (route) => {
    if (route.request().method() === "PUT") {
      route.fulfill({ status: 200, json: MOCK_PENDING_MANAGER });
    } else {
      route.continue();
    }
  });

  await page.addInitScript((u) => {
    localStorage.setItem("authUser", JSON.stringify(u));
  }, user);
}

/**
 * Sets up API mocks for the Admin page (/admin).
 * Uses a SINGLE route handler to avoid Playwright's LIFO route ordering issue
 * (last-registered route fires first, breaking specific handlers).
 * All list endpoints return { data: [...] } to match res.data.data access.
 */
export async function mockAdminPage(
  page: Page,
  opts: {
    user?: typeof MOCK_ADMIN_USER;
    pendingManagers?: any[];
    editRequests?: any[];
    bannedUsers?: any[];
    allUsers?: any[];
    similarManagers?: any[];
    companies?: any[];
  } = {}
) {
  const {
    user = MOCK_ADMIN_USER,
    pendingManagers = [MOCK_PENDING_ADMIN_MANAGER],
    editRequests = [MOCK_EDIT_REQUEST],
    bannedUsers = [MOCK_BANNED_USER_ENTRY],
    allUsers = [MOCK_USER, MOCK_BANNABLE_USER],
    similarManagers = [
      MOCK_MANAGER,
      { ...MOCK_MANAGER, id: "manager-dup", name: "Alex Johnson (Duplicate)" },
    ],
    companies = MOCK_ADMIN_COMPANIES,
  } = opts;

  await page.route("**/api/auth/me", (route) =>
    route.fulfill({ json: user })
  );

  // Single handler for all /api/admin/* routes to avoid LIFO ordering surprises
  await page.route(/\/api\/admin/, (route) => {
    const method = route.request().method();
    const url = route.request().url();

    if (method === "GET") {
      if (url.includes("/pending-managers")) {
        route.fulfill({ json: { data: pendingManagers } });
      } else if (url.includes("/pending-edits")) {
        route.fulfill({ json: { data: editRequests } });
      } else if (url.includes("/banned-users")) {
        route.fulfill({ json: { data: bannedUsers } });
      } else if (url.includes("/users")) {
        route.fulfill({ json: { data: allUsers } });
      } else if (url.includes("/companies")) {
        route.fulfill({ json: { data: companies } });
      } else {
        route.fulfill({ json: { data: [] } });
      }
    } else {
      // POST / PUT / DELETE - admin actions (approve, reject, ban, unban, merge, rename)
      route.fulfill({ status: 200, json: { success: true } });
    }
  });

  // Merge duplicate search - under /api/managers/similar, not /api/admin/
  await page.route(/\/api\/managers\/similar/, (route) =>
    route.fulfill({ json: { data: similarManagers } })
  );

  await page.addInitScript((u) => {
    localStorage.setItem("authUser", JSON.stringify(u));
  }, user);
}

/**
 * Sets up API mocks for the Notifications page (/notifications).
 */
export async function mockNotificationsPage(
  page: Page,
  opts: {
    notifications?: any[];
    user?: typeof MOCK_USER;
  } = {}
) {
  const { notifications = [MOCK_NOTIFICATION_APPROVED, MOCK_NOTIFICATION_REJECTED], user = MOCK_USER } = opts;

  await page.route("**/api/auth/me", (route) =>
    route.fulfill({ json: user })
  );

  // Returns { data: [...] } - component does res.data.data
  await page.route("**/api/notifications", (route) =>
    route.fulfill({ json: { data: notifications } })
  );

  await page.route(/\/api\/notifications\/.+\/read/, (route) =>
    route.fulfill({ status: 200, json: { success: true } })
  );

  await page.addInitScript((u) => {
    localStorage.setItem("authUser", JSON.stringify(u));
  }, user);
}

/**
 * Sets up API mocks for the AddBoss page (/add).
 */
export async function mockAddBossPage(
  page: Page,
  opts: {
    loggedIn?: boolean;
    user?: typeof MOCK_USER;
    similarManagers?: any[];
    submitResponse?: { status?: number; json?: any };
  } = {}
) {
  const {
    loggedIn = false,
    user = MOCK_USER,
    similarManagers = [],
    submitResponse = { status: 201, json: { id: "new-manager-1", slug: "new-manager-1" } },
  } = opts;

  /*
    The company picker's own endpoint.

    Without this the request falls through to the vite proxy and whatever backend happens to be
    running on the developer's machine - which answers, so the dropdown fills and the tests pass.
    CI has no backend: the proxy refuses the connection, the lookup returns nothing, and the four
    tests that pick a company fail there and only there. Mocked here so the form's picker is
    answered by the same fixture that answers the rest of the form.
  */
  /*
    The location picker's own endpoint, for exactly the same reason as the company one below.

    It also has to be answered because Location is now REQUIRED and starts empty: the form no
    longer prefills the visitor's geography, so a test that does not choose a place cannot get
    past step 1. Left unmocked this reaches the real corpus in S3 through the vite proxy, which
    is slow, costs reads, and answers nothing at all in CI.
  */
  await page.route(/\/api\/company-locations\/suggest/, (route) =>
    route.fulfill({ json: [DEFAULT_LOCATION_SUGGESTION] }));

  await page.route(/\/api\/companies\/suggest/, (route) => {
    const query = (new URL(route.request().url()).searchParams.get("query") || "").toLowerCase();
    route.fulfill({
      json: MOCK_COMPANIES_LIST
        .filter((c) => c.toLowerCase().includes(query))
        .slice(0, 6)
        .map((name) => ({ name, domain: `${name.toLowerCase().replace(/\s+/g, "")}.com` })),
    });
  });
  await page.route("**/api/auth/me", (route) => {
    if (loggedIn) {
      route.fulfill({ json: user });
    } else {
      route.fulfill({ status: 401, json: { error: "Unauthorized" } });
    }
  });

  await page.route(/\/api\/geo/, (route) => route.fulfill({ json: MOCK_GEO }));

  await page.route(/\/api\/managers\/similar/, (route) =>
    route.fulfill({ json: { data: similarManagers } })
  );

  await page.route(/\/api\/managers$/, (route) => {
    if (route.request().method() === "POST") {
      route.fulfill({ status: submitResponse.status ?? 201, json: submitResponse.json });
    } else {
      route.continue();
    }
  });

  // Mock the manager profile page after redirect
  await page.route(/\/api\/managers\/new-manager-1/, (route) =>
    route.fulfill({ json: { ...MOCK_MANAGER, id: "new-manager-1" } })
  );

  if (loggedIn) {
    await page.addInitScript((u) => {
      localStorage.setItem("authUser", JSON.stringify(u));
    }, user);
  }
}

/**
 * Sets up API mocks for the FindYourManager page (/find).
 */
export async function mockFindManagerPage(
  page: Page,
  opts: {
    loggedIn?: boolean;
    hasContributed?: boolean;
    searchResults?: any[];
    emptySearch?: boolean;
  } = {}
) {
  const { loggedIn = false, hasContributed = true, searchResults = MOCK_MANAGERS_LIST, emptySearch = false } = opts;

  await page.route("**/api/auth/me", (route) => {
    if (loggedIn) {
      route.fulfill({ json: MOCK_USER });
    } else {
      route.fulfill({ status: 401, json: { error: "Unauthorized" } });
    }
  });

  await page.route(/\/api\/geo/, (route) => route.fulfill({ json: MOCK_GEO }));

  // The completed four-field search: a POST, because it writes. See mockDirectoryPage.
  await page.route(/\/api\/managers\/search$/, (route) => {
    if (emptySearch) {
      route.fulfill({ json: { data: [], total: 0, hasMore: false } });
    } else {
      route.fulfill({ json: { data: searchResults, total: searchResults.length, hasMore: false } });
    }
  });

  // Non-logged-in fallback: GET /api/managers?search=...
  await page.route(/\/api\/managers\?/, (route) => {
    if (emptySearch) {
      route.fulfill({ json: { data: [], total: 0 } });
    } else {
      route.fulfill({ json: { data: searchResults, total: searchResults.length } });
    }
  });

  // Logged-in path: POST /api/managers/find-or-create
  await page.route("**/api/managers/find-or-create", (route) => {
    if (emptySearch) {
      route.fulfill({ json: { data: [], created: false, hasContributed } });
    } else {
      route.fulfill({ json: { data: searchResults, created: false, hasContributed } });
    }
  });

  if (loggedIn) {
    await page.addInitScript((u) => {
      localStorage.setItem("authUser", JSON.stringify(u));
    }, MOCK_USER);
  }
}

/**
 * Mocks the Cloudflare Turnstile widget so it auto-completes in tests.
 * Call this before page.goto() for any test that needs Turnstile to pass.
 */
export async function mockTurnstile(page: Page) {
  // Block the real Cloudflare script so it doesn't overwrite our mock
  await page.route(/challenges\.cloudflare\.com/, (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: "" })
  );
  // Define window.turnstile before any page scripts run
  await page.addInitScript(() => {
    (window as any).turnstile = {
      render: (_container: unknown, opts: any) => {
        setTimeout(() => opts?.callback?.("mock-turnstile-token"), 50);
        return "mock-widget-id";
      },
      reset: () => {},
      remove: () => {},
      getResponse: () => "mock-turnstile-token",
      isExpired: () => false,
    };
  });
}

// ─── Reusable action helpers ──────────────────────────────────────────────────

/**
 * Clicks all 5-star buttons on the ratings step (one per category, 10 total).
 */
export async function rateAllFiveStars(page: Page) {
  /*
    MATCHED ON "5 stars", NOT ON THE WHOLE LABEL.

    The review forms used to draw their own star control, whose buttons were named "Rate 5
    stars". They now use the shared RatingRow, and its control names each button after the
    question it answers: "Communication Style: 5 stars". The old exact match therefore found
    nothing, clicked nothing, and returned without complaint - so every spec that submits a
    review walked to the end with no ratings and timed out on a permanently disabled Submit.

    That is the same silent-no-op failure the step helpers below carry a warning about, which is
    why this now ASSERTS that it found rows to click. A fixture that quietly does nothing costs
    more to diagnose than one that fails.
  */
  const fiveStarButtons = page.getByRole("button", { name: /5 stars$/ });
  const count = await fiveStarButtons.count();
  if (count === 0) {
    throw new Error(
      "rateAllFiveStars found no star controls. The form may not be on the ratings step, or the "
      + "control's accessible name has changed again.");
  }
  for (let i = 0; i < count; i++) {
    await fiveStarButtons.nth(i).click();
  }
}

/**
 * Checks the first-hand-experience attestation on step 3. Required before any review can be
 * submitted, in both the add-manager flow and the rate-a-manager flow.
 */
export async function attestFirstHandExperience(page: Page) {
  await page.locator('input[name="attestation"]').check();
}

/**
 * Opens the new review form - uses .first() because there are two "Write a Review"
 * buttons on the page (header action button + bottom CTA).
 */
/**
 * Takes the menu of roles that pressing Write a Review opens, so the form actually opens.
 *
 * <p>Exported because several specs press that button themselves and then expect the form. The
 * product now puts a step in between, and they have to take it the way a person does.
 *
 * <p>Does nothing when no menu appeared, which is the profile with no recorded role: there the
 * button opens the form directly, because there is nothing to choose between.
 */
export async function chooseRoleFromMenu(
  page: Page,
  opts: { role?: string | RegExp } = {},
) {
  /*
    THE MENU OF ROLES COMES FIRST, when there are roles to list.

    Pressing Write a Review opens the form only for a manager with no recorded role. With roles, it
    opens a MENU of them - "Engineering Manager, Acme Corp · January 2023 - current" and
    "A role that isn't listed" - and choosing one opens the form on that role. That is the point of
    the redesign: a role we already hold is stated rather than asked about, so the form is entered
    through the role instead of asking which one afterwards.

    Chosen by TITLE rather than by position, because a menu row's name is composed of the title,
    the employer and the period, and a positional pick would silently follow whatever the mock
    happens to list first. Falls back to the unlisted row, which is the right answer for a manager
    whose roles are all already rated.

    Skipped entirely when no menu appeared, which is the no-recorded-role profile.
  */
  const unlisted = page.getByRole("button", { name: /a role that isn't listed/i });
  if (await unlisted.count()) {
    const wanted = page
      .getByRole("button", { name: opts.role ?? new RegExp(`^${MOCK_MANAGER.title}`, "i") })
      .first();
    await ((await wanted.count()) ? wanted : unlisted.first()).click();
  }
}

export async function clickWriteAReview(
  page: Page,
  opts: { role?: string | RegExp } = {},
) {
  await page
    .getByRole("button", { name: /write a review/i })
    .first()
    .click();

  await chooseRoleFromMenu(page, opts);

  /*
    Answer the location IF THIS FORM STILL ASKS, which now depends on the answer before it.

    The review form asks where the work happened only when no recorded role is chosen. Pick a role
    we already hold and the place comes off that role - the record knows, so the form does not ask,
    and asking twice would invite two answers to one question. The control then does not exist, and
    a walk that insisted on it hung for thirty seconds on a form that was behaving correctly.

    Measured: 98 of 144 failures in the WerkPages suite were this one line waiting for
    `edit location details` on a form that had nothing to edit.

    Still unconditional about the SUGGESTION ROUTE, so a spec that goes on to add a role cannot
    forget to mock it.

    Specs that are specifically ABOUT the location requirement drive the field themselves and do
    not use this opener.
  */
  await answerLocationIfAsked(page, "review");
}

// ─── Review form step navigation ──────────────────────────────────────────────

/*
  The review form is TWO steps, in this order:

    1. "Manager information"  - which role this review is about, where the work happened, and
                                WHEN the reader worked with the manager
    2. "Rate your experience" - the ten star categories, the identity card, and the
                                first-hand-experience attestation

  It was three. The work timeline had a screen to itself, carrying no name, no employer and no
  job title, so it asked "when did you work with them" about nobody. It now sits on the card that
  names the role, which is where the question belongs.

  THE HELPERS BELOW STILL READ AS THREE STEPS TO THEIR CALLERS, deliberately: ten specs walk this
  form on their way somewhere else, and the sequence advanceToDatesStep -> fillDatesAndAdvance
  still describes what a person does - reach the question, answer it, go on. What changed is that
  the first of those no longer clicks anything.

  The stars used to be on step 1. They were moved to the last step deliberately, so that nobody is
  asked for ten ratings before being shown what the form is for.

  The specs went on encoding the old order, and it took out most of the suite: rateAllFiveStars()
  ran while the form was still on step 1, found no star buttons, clicked nothing and returned
  without complaint. The form then walked to the end with reviewAllRated false, so Submit was
  permanently disabled and every test that submits a review timed out clicking it - including
  specs about auth and coverage that only pass through the form on their way somewhere else.

  That is why the order lives in these helpers and nowhere else. A silent no-op helper is worse
  than a broken one; if the steps move again, they move here, once.
*/

/** Clicks Next and waits until the requested step is actually the one on screen. */
async function clickNextTo(page: Page, step: 1 | 2) {
  await page.getByRole("button", { name: /^next$/i }).click();
  await expect(page.getByText(new RegExp(`step ${step} of 2`, "i"))).toBeVisible();
}

/**
 * Advances step 1 (manager information) → step 2 (work timeline).
 *
 * Step 1 is prefilled from the manager being reviewed, so there is nothing to type in the ordinary
 * case; Next is gated only on a duplicate or invalid role title.
 */
export async function advanceToDatesStep(page: Page) {
  /*
    NOTHING TO CLICK ANY MORE: the dates are on this step.

    It used to advance to a screen of its own. Kept as a call rather than deleted from ten specs
    because the sequence still reads the way the form is used, and ASSERTING rather than returning
    silently: a helper that quietly does nothing is how the suite once walked to the end of this
    form with no ratings entered and every submit timing out. If the steps move again, this fails
    here, once, instead of somewhere unrelated.
  */
  await expect(page.getByText(/step 1 of 2/i)).toBeVisible();
  /*
    CHOOSE THE ROLE FIRST, because the dates belong to it.

    Step 1 now asks which role the opinion is about, and the period sits inside the chosen role's
    card - which is where the question belongs, since "when did you work with them" is meaningless
    until it is about a particular job. So there are no date fields on screen until a role is
    picked, and a walk that reached straight for "From month" waited thirty seconds for a form
    that was behaving correctly.

    Skipped when something has already answered it: the menu on the profile opens the form on the
    role that was pressed, and clicking a second time would unpick it.
  */
  const role = page.getByRole("radio", { name: /^Select role:/ }).first();
  if (await role.count()) await role.click();
  await expect(page.getByLabel("From month")).toBeVisible();
}

export type ReviewDates = {
  fromMonth?: string;
  fromYear?: string;
  /** Omit for a current role - the "I currently work here" box is checked instead. */
  until?: { month: string; year: string };
};

/**
 * Fills step 2 (work timeline) with a valid range and advances to step 3 (ratings).
 * Defaults to a current role starting January 2023.
 */
export async function fillDatesAndAdvance(page: Page, opts: ReviewDates = {}) {
  const { fromMonth = "01", fromYear = "2023", until } = opts;
  await page.getByLabel("From month").selectOption(fromMonth);
  await page.getByLabel("From year").selectOption(fromYear);
  if (until) {
    await page.getByLabel("Until month").selectOption(until.month);
    await page.getByLabel("Until year").selectOption(until.year);
  } else {
    await page.getByRole("checkbox", { name: /current/i }).check();
  }
  await clickNextTo(page, 2);
}

/**
 * Walks an already-open review form from step 1 to step 3 and fills everything Submit is gated on:
 * all ten ratings, and the attestation. Leaves the form on step 3 with Submit enabled.
 */
export async function completeReviewToSubmit(page: Page, opts: ReviewDates = {}) {
  await advanceToDatesStep(page);
  await fillDatesAndAdvance(page, opts);
  await rateAllFiveStars(page);
  await attestFirstHandExperience(page);
}

/** Opens the review form from the manager profile and fills it to a submittable state. */
export async function openAndCompleteReview(page: Page, opts: ReviewDates = {}) {
  await clickWriteAReview(page);
  await completeReviewToSubmit(page, opts);
}

// ─── Header controls across viewports ─────────────────────────────────────────

/*
  The header puts its controls in two places.

  The desktop bar is `hidden md:flex` and the menu toggle is `md:hidden`, so on a phone the auth
  buttons and the account menu live inside the drawer behind "Open menu" - one tap further in,
  the ordinary responsive pattern.

  Tests that reached straight for the desktop control passed on the two desktop projects and
  failed on Mobile Chrome, which is where most of that project's red came from. It was never a
  broken mobile site: the homepage renders its heading, its sign-in buttons and its directory
  link at phone width perfectly well.

  Use these rather than naming the control directly, so a spec runs on every project.
*/

/** The header control by that accessible name, wherever the current viewport puts it. */
export function headerControl(page: Page, name: string | RegExp) {
  return typeof name === "string"
    ? page.getByRole("button", { name, exact: true })
    : page.getByRole("button", { name });
}

/**
 * Clicks a header control, opening the mobile drawer first when that is where it is.
 *
 * Throws if the control cannot be reached either way - it never silently does nothing.
 */
export async function clickHeaderControl(page: Page, name: string | RegExp) {
  await page.getByRole("banner").first().waitFor({ state: "visible", timeout: 10_000 });
  const control = headerControl(page, name).first();
  if (await control.isVisible().catch(() => false)) {
    await control.click();
    return;
  }
  await page.getByRole("button", { name: "Open menu" }).click();
  await control.click();
}

/**
 * Opens the drawer when the viewport is the narrow one, so the header's controls are on screen.
 *
 * Call it after the page loads, then locate controls normally - that keeps them plain Locators,
 * which the assertions need (`.toHaveCount(0)` on a signed-out header, for one).
 *
 * A no-op on the desktop projects, where the controls were never hidden.
 */
export async function revealHeader(page: Page) {
  /*
    Wait for the header before asking whether it is collapsed.

    Without this the check runs before the page has hydrated, finds no toggle, and concludes there
    is nothing to open - then every later assertion looks for a control still behind a closed
    drawer. A helper that quietly decides it has nothing to do is the worst kind, so the wait is
    the point of this line, not a nicety.
  */
  await page.getByRole("banner").first().waitFor({ state: "visible", timeout: 10_000 });
  const toggle = page.getByRole("button", { name: "Open menu" });
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
}

/**
 * The header's "this person is signed in" marker.
 *
 * The wide viewport shows an account button named for the user; the drawer shows a "Logged in as
 * <name>" line above Account Settings and Sign Out. Scoped to the header so it cannot match the
 * name where it appears in page content.
 */
export function signedInMarker(page: Page, username: string) {
  /*
    filter({ visible: true }) rather than .first(): both copies are in the DOM at once, and on a
    phone the desktop one comes first and is hidden. Taking the first match therefore asserted
    against the copy this viewport does not show.
  */
  return page
    .getByRole("banner")
    .getByText(new RegExp(username, "i"))
    .filter({ visible: true })
    .first();
}

/**
 * Signs out through the header, wherever the control lives.
 *
 * On a wide viewport Sign Out is inside the account dropdown, so the account button is opened
 * first; in the drawer it is already on screen.
 */
export async function signOutFromHeader(page: Page, username: string) {
  await revealHeader(page);
  const account = page.getByRole("button", { name: new RegExp(username, "i") }).first();
  if (await account.isVisible().catch(() => false)) await account.click();
  await page.getByRole("button", { name: /sign out/i }).click();
}

/**
 * Brings the account menu's items on screen.
 *
 * On a wide viewport they are behind the account button; in the drawer they are already listed,
 * so revealing the header is enough.
 */
export async function openAccountMenu(page: Page, username: string) {
  await revealHeader(page);
  const account = page.getByRole("button", { name: new RegExp(username, "i") }).first();
  if (await account.isVisible().catch(() => false)) await account.click();
}

/**
 * Opens the directory's filter sidebar when the viewport keeps it behind the "Filters" button.
 *
 * The sidebar is `hidden lg:block`, so below that width the name search and the rating filter are
 * one tap in. A no-op on the wide projects, where the sidebar is always on screen.
 */
export async function openDirectoryFilters(page: Page) {
  const toggle = page.getByRole("button", { name: "Filters", exact: true });
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
}


/**
 * The place every form test picks when the location itself is not what is under test.
 *
 * A `geo` row, because a coarse place is a complete answer on its own - most tests want "a valid
 * location was chosen", not "a specific building was chosen".
 */
export const DEFAULT_LOCATION_SUGGESTION = {
  kind: "geo",
  label: "Waterloo, Ontario, Canada",
  country: "Canada",
  state: "Ontario",
  city: "Waterloo",
  precision: "city",
};

/**
 * Answers the location question the way a person would: type, then pick from the list.
 *
 * <p>Every contribution form asks it through the same control, so every test answers it the same
 * way. It exists because the field stopped being prefilled - the form used to arrive holding the
 * visitor's IP-derived geography, which meant tests never had to answer it and, more importantly,
 * neither did real people. See manager-location.spec.ts for why that was wrong.
 *
 * <p>Typed text is never parsed into a location, so the click is the part that matters.
 */
export async function pickLocation(page: Page, label: RegExp = /edit location details/i) {
  const edit = page.getByRole("button", { name: label });
  if (await edit.count()) await edit.first().click();
  await page.getByLabel(/^Location \*/).fill("Waterloo");
  await page.getByRole("option", { name: /Waterloo, Ontario, Canada/ }).first().click();
}

/** The one corpus suggestion every location walk picks, mocked so no spec can forget to. */
export async function routeLocationSuggestions(page: Page) {
  await page.route("**/api/company-locations/suggest**", (r: any) =>
    r.fulfill({ json: [{
      kind: "corpus", label: "Toronto, Ontario, Canada", precision: "city",
      country: "Canada", state: "Ontario", city: "Toronto",
    }] }));
}

/**
 * Answers the location question when the form asks it, and does nothing when it does not.
 *
 * <p>Whether the review form asks depends on the answer before it: choosing a role we already hold
 * takes the place off that role, so there is no question and no control. Adding a role asks,
 * because there is no record to read.
 *
 * <p><b>Waits for the form to be open before deciding.</b> Probing for a control while step 1 is
 * still rendering reads "absent" from a form that does ask, which would be a silent no-op - and a
 * silently skipped answer is how this suite once walked to Submit with a required field empty.
 *
 * <p>Deliberately NOT used by specs that are about the location requirement itself: those must
 * fail when the control is missing rather than shrug.
 */
export async function answerLocationIfAsked(page: Page, idPrefix = "rating") {
  await routeLocationSuggestions(page);
  await expect(page.getByText(/step 1 of 2/i)).toBeVisible();
  if (await page.getByRole("button", { name: /edit location details/i }).count() === 0) return;
  await answerLocation(page, idPrefix);
}

/**
 * Answers the location question on a contribution form.
 *
 * <p>Both the workplace rating and the manager review now REQUIRE a location: the field always
 * carried a required asterisk, and it was never enforced because the field arrived prefilled from
 * the reader's IP address. That prefill was removed - an IP says where the browser is tonight, not
 * where the work happened - so every form walk has to answer the question like a person would.
 *
 * <p>One helper rather than the same six lines in a dozen specs, and it mocks its own suggestion
 * endpoint so a caller cannot forget to.
 */
export async function answerLocation(page: Page, idPrefix = "rating") {
  await routeLocationSuggestions(page);
  await page.getByRole("button", { name: /edit location details/i }).first().click();
  await page.getByPlaceholder("City, province, or the workplace itself").first().fill("Toronto");
  await page.getByText("Toronto, Ontario, Canada").first().click();
  await page.getByTestId(`${idPrefix}-location-value`).first().waitFor({ state: "visible" });
}

/**
 * Dismisses the job-title suggestion list, the way somebody keeping what they typed does before
 * reaching for a control beneath it.
 *
 * <p>The list is portalled and anchored to the input, so while it is open it covers the field's
 * own "Done editing" control: measured at four suggestions, the list spans y=345..536 while Done
 * sits at y=353, under the first suggestion row. A click aimed at Done therefore lands on a
 * suggestion and selects it. That is what made duplicate-review.spec.ts fail intermittently on
 * firefox - it passed whenever the 120ms debounce and the fetch resolved AFTER the click, and
 * failed whenever they resolved before it.
 *
 * <p>So a test that types a title and then reaches for Done has to do what a person does: deal
 * with the list first. The product behaviour is deliberate - pick a suggestion, take the
 * "Not listed? Add ..." row, or click away, and the list closes.
 *
 * <p>Escape rather than a click elsewhere: it leaves the review form open, where a click on the
 * backdrop would close it, and it does not re-focus the input, which would reopen the list it just
 * closed. Retried, because a response still in flight can open the list again after one press.
 */
export async function dismissTitleSuggestions(page: Page) {
  const list = page.locator("#role-suggestions");
  await expect(async () => {
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
  }).toPass({ timeout: 5_000 });
}
