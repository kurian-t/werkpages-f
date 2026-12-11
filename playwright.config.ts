import { defineConfig, devices } from "@playwright/test";
import { loadEnv } from "vite";

/*
  THE SUITE READS THE SAME ENV FILES THE BUNDLE WAS BUILT FROM.

  Feature flags reach the client through `import.meta.env`, which means they are baked in at BUILD
  time from `.env`/`.env.local`. A spec that has to know whether a flag is on - the role-aware
  contribution journey is the one that does - can only read `process.env`, and node does not load
  those files on its own. So the gate said "off", the bundle said "on", and the specs for the
  feature we are actively developing were skipped on every local run while looking green.

  `loadEnv` is Vite's own loader, so the precedence here is exactly the build's: `.env`, then
  `.env.local`, then the mode-specific pair. Anything already in the environment wins, which keeps
  `VITE_ROLE_AWARE_SUBMISSION=false npx playwright test` working for the legacy half.
*/
const fileEnv = loadEnv(process.env.NODE_ENV === "development" ? "development" : "production",
                        process.cwd(), "");
for (const [key, value] of Object.entries(fileEnv)) {
  if (key.startsWith("VITE_") && process.env[key] === undefined) process.env[key] = value;
}

/** The specs that drive the journey the redesign replaces. They need a bundle with the flag off. */
const LEGACY_FORM_SPECS = [
  "**/add-boss.spec.ts",
  "**/add-boss-outcomes.spec.ts",
  "**/capture-token.spec.ts",
  "**/manager-location.spec.ts",
  "**/coverage-boost-5.spec.ts",
  "**/coverage-boost-6.spec.ts",
  "**/legacy-add-manager-journey.spec.ts",
  /*
    WRITTEN FOR THE LEGACY FLOW AND LEFT OFF THIS LIST, which is why every test in it failed.

    review-form.spec.ts drives the two-step review: a location question, then the period, then the
    stars. With VITE_ROLE_AWARE_SUBMISSION on, the modal opens on the ROLE PICKER instead, so the
    location control it waits for is never on screen and the whole file times out.

    It had been failing in the bulk suite for long enough to read as background noise, and one of
    its tests is "Next disabled until a from-date is given" - the exact gate somebody then reported
    as untested. A test that cannot run is worse than no test: it occupies the space where
    somebody would have written one.
  */
  "**/review-form.spec.ts",
  "**/manager-form-convergence.spec.ts",
  "**/role-typeahead-unprompted.spec.ts",
  "**/rate-company-change.spec.ts",
  "**/edit-review-hidden-dates.spec.ts",
  "**/boss-profile-summary-and-sort.spec.ts",
  "**/submit-delete.spec.ts",
  "**/location-manual-entry.spec.ts",
  "**/duplicate-review.spec.ts",
  "**/company-identity.spec.ts",
  "**/boss-profile-company-mismatch.spec.ts",
  "**/review-submit-outcomes.spec.ts",
  "**/review-role-menu.spec.ts",
  "**/boss-profile-view.spec.ts",
  "**/boss-profile-parity.spec.ts",
  "**/review-submit-guards-and-nudge.spec.ts",
  "**/edit-review-outcomes.spec.ts",
  "**/contribution-loop.spec.ts",
  "**/career-editor.spec.ts",
];

/*
  THE LIVE SIGN-IN SPEC RUNS ON ITS OWN, DELIBERATELY, AND NOT IN THE BULK SUITE.

  It asks the real backend for a real Auth0 redirect, which is the whole point of it: a dead
  backend once produced a fully passing suite and a sign-in page where every button returned 500.

  But `/api/auth/start` is RATE LIMITED, and a full suite run drains that limiter all by itself.
  Inside the bulk run the spec therefore fails with 429 - 21 of them did - for a reason that has
  nothing to do with sign-in. A test that fails for an environmental reason is a test somebody
  skips or deletes within a month, which would cost exactly the coverage this spec exists to add.

  So it is its own project, excluded from the default run and invoked on purpose before a push:

      SIGNIN_LIVE=1 npx playwright test --project=signin-live
      pnpm test:signin                                    # the same thing, spelled once

  tools/preflight/check-signin.sh does the same checks without Playwright, and is the quicker
  thing to reach for. The mocked signin.spec.ts stays in the bulk suite, because it needs no
  backend and catches a button wired to the wrong connection.
*/
const LIVE_BACKEND_SPECS = ["**/signin-live.spec.ts"];

/*
  LOCAL ONLY, AND NOT BY OMISSION.

  The title picker spec asserts against the real backend and the real job_titles catalogue, which
  is the only way to prove either is reachable: a mocked suggestion list always has something in
  it, which is exactly how the picker stayed broken while its spec passed.

  Leaving it untagged would keep it out of routine CI but NOT out of the manually dispatched full
  suite, which runs everything the tag leaves out. So, like signin-live, its project is defined
  only when its variable is set and no workflow sets it.
*/
const TITLE_PICKER_SPECS = ["**/title-picker-live.spec.ts"];
/*
  THE TRAJECTORY, AGAINST A RUNNING BACKEND. Same reasoning as TITLE_PICKER_SPECS:
  it reads a real manager out of a real database, so it is local only and its project
  is declared only when asked for.
*/
const TRAJECTORY_SPECS = ["**/career-trajectory-live.spec.ts"];

/** Project names carry this prefix so a spec can tell which bundle is serving it. */
export const LEGACY_FORM_PROJECT_PREFIX = "legacy-form-";
const LEGACY_FORM_URL = "http://localhost:4175";

/*
  ─────────────────────────────────────────────────────────────────────────────
  TWO EXECUTION MODES, ONE SUITE.

  The suite is NOT trimmed to fit CI. Every test stays in the repository and the full local run
  discovers all of them; routine CI selects a subset by TAG, so what CI skips is visible in the
  command rather than buried in a deleted file.

      full local      npx playwright test                    (every project, every test)
      routine CI      npx playwright test --grep @ci         (tagged subset, chromium)
      on demand       the full-suite workflow, dispatched manually

  WHY A TAG AND NOT A FILE LIST. A hardcoded list of spec paths goes stale the day somebody adds a
  file, and it goes stale SILENTLY - the new test simply never runs in CI and the totals look
  healthy. A tag travels with the test it describes, so a new security-sensitive test is opted in
  by the person writing it, at the moment they know it matters.

  WHAT EARNS @ci. Authentication and authorization, account erasure and anonymisation, data
  integrity, and the regression tests for defects that reached production. Browser permutations,
  coverage-raising specs and anything needing a live backend or the geography corpus stay out of
  routine CI and in the full suite.

  CI_GREP exists so the workflow can widen the selection without a config change.
  ─────────────────────────────────────────────────────────────────────────────
*/
const CI_GREP = process.env.CI_GREP ? new RegExp(process.env.CI_GREP) : undefined;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [["html", { open: "never" }]],
  // Applied only when CI_GREP is set, so a local run is unaffected and nothing is hidden by
  // default. `--grep` on the command line overrides this.
  ...(CI_GREP ? { grep: CI_GREP } : {}),
  globalTeardown: process.env.PLAYWRIGHT_COVERAGE === "true"
    ? "./tests/coverage-teardown.ts"
    : undefined,
  use: {
    // Override with PLAYWRIGHT_BASE_URL env var to test against a different server,
    // e.g. PLAYWRIGHT_BASE_URL=http://localhost:8081 to test against the dev server.
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:4174",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    /*
      NO VIDEO IN CI, and therefore no ffmpeg download there.

      `playwright install ffmpeg` hung on a GitHub runner on 2026-11-14: the download reached
      100% of 2.3 MiB and the process then never exited, so the step burned its whole cap. The
      same command exits in 1.3s locally, so it is something about the runner and not worth
      finding at twenty minutes a run.

      Video was only ever recorded on a retry. `trace` is still on-first-retry and is strictly
      more useful for diagnosing a CI failure anyway: it carries DOM snapshots, network and
      console, and the report lets you step through them. Screenshots on failure are unchanged.
      Locally, where the binary is already cached and the install works, video stays on.
    */
    video: process.env.CI ? "off" : "on-first-retry",
    launchOptions: {
      slowMo: process.env.SLOWMO ? parseInt(process.env.SLOWMO) : 0,
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: process.env.CI ? "chrome" : undefined },
      testIgnore: [...LEGACY_FORM_SPECS, ...LIVE_BACKEND_SPECS, ...TITLE_PICKER_SPECS,
                   ...TRAJECTORY_SPECS],
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
      testIgnore: [...LEGACY_FORM_SPECS, ...LIVE_BACKEND_SPECS, ...TITLE_PICKER_SPECS,
                   ...TRAJECTORY_SPECS],
    },
    {
      name: "Mobile Chrome",
      use: { ...devices["Pixel 5"] },
      testIgnore: [...LEGACY_FORM_SPECS, ...LIVE_BACKEND_SPECS, ...TITLE_PICKER_SPECS,
                   ...TRAJECTORY_SPECS],
    },
    /*
      THE JOURNEY WE ARE REPLACING, still tested, against a bundle built without the flag.

      These specs drive the legacy add-manager journey: step one leading straight to the work
      timeline, the early ghost capture and its token, and the POST /api/managers submission that
      runs the fuzzy attachment. None of that is what the role-aware bundle does, so against it
      they fail - 29 of them did - and none of those failures is a defect in either journey.

      The alternative was to skip them while the flag is on, which costs the whole of the legacy
      form's coverage on every local run, on the journey that is still what production serves.
      A second bundle costs one extra build and keeps both.

      Same three devices as the default projects, deliberately: moving the legacy journey to one
      browser would be a quiet coverage cut, not a test-infrastructure change.
    */
    ...(["chromium", "firefox", "Mobile Chrome"] as const).map(device => ({
      name: `${LEGACY_FORM_PROJECT_PREFIX}${device}`,
      use: {
        ...devices[device === "Mobile Chrome" ? "Pixel 5"
                 : device === "firefox" ? "Desktop Firefox" : "Desktop Chrome"],
        ...(device === "chromium" && process.env.CI ? { channel: "chrome" as const } : {}),
        baseURL: LEGACY_FORM_URL,
      },
      testMatch: LEGACY_FORM_SPECS,
    })),
    /*
      SIGN-IN AGAINST THE REAL BACKEND. One browser, because every assertion in it is made with
      APIRequestContext against our own redirect rather than through a rendered page, so a second
      engine would re-prove the same HTTP response.

      DEFINED ONLY WHEN ASKED FOR. Playwright runs every project a config declares, so
      `testIgnore` on the other projects is not enough to keep this out of a default run - the
      project itself has to not exist. Hence the env gate, which is what `pnpm test:signin` sets.
    */
    /*
      THE TITLE PICKER, AGAINST A RUNNING BACKEND. Defined only when asked for, for the reason
      TITLE_PICKER_SPECS records: a declared project runs in every default run, so keeping this
      out of CI means not declaring it. Sequential, because all seven tests drive one form on one
      page and racing them only produces flake.
    */
    ...(process.env.TITLE_PICKER_LIVE === "1" ? [{
      name: "title-picker-live",
      use: { ...devices["Desktop Chrome"] },
      testMatch: TITLE_PICKER_SPECS,
      fullyParallel: false,
      retries: 0,
    }] : []),
    ...(process.env.CAREER_TRAJECTORY_LIVE === "1" ? [{
      name: "career-trajectory-live",
      use: { ...devices["Desktop Chrome"] },
      testMatch: TRAJECTORY_SPECS,
      fullyParallel: false,
      retries: 0,
    }] : []),
    ...(process.env.SIGNIN_LIVE === "1" ? [{
      name: "signin-live",
      use: { ...devices["Desktop Chrome"], channel: process.env.CI ? "chrome" : undefined },
      testMatch: LIVE_BACKEND_SPECS,
      /*
        SEQUENTIAL, AND PATIENT.

        `/api/auth/start` allows 10 requests a minute per IP. These eight checks fit that only if
        they go one at a time, and the spec sits out a whole 60 second window if it meets a 429 -
        so the per-test budget has to be longer than the window it may wait for.
      */
      fullyParallel: false,
      timeout: 150_000,
    }] : []),
  ],
  // Serves the production build via `vite preview` before running tests.
  // Requires `pnpm build:client` to have run first.
  // Set PLAYWRIGHT_BASE_URL to skip this and use your own server instead.
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : [
        {
          // 4174, not 4173 — RateMyManagers previews on 4173, and reuseExistingServer means a
          // suite started while that one is up would silently test the wrong app and still pass.
          command: "pnpm exec vite preview --port 4174",
          url: "http://localhost:4174",
          reuseExistingServer: true,
          timeout: 30_000,
        },
        {
          /*
            THE LEGACY BUNDLE, built here rather than expected to exist.

            It is built by this command because nobody will remember a second build step, and a
            missing dist/legacy-spa would otherwise surface as a preview server that will not
            start. The flag is forced off in this command's own environment, which is what makes
            this bundle the legacy journey whatever `.env.local` says.
          */
          command: "pnpm exec vite build --outDir dist/legacy-spa"
                 + " && pnpm exec vite preview --outDir dist/legacy-spa --port 4175",
          env: { VITE_ROLE_AWARE_SUBMISSION: "false" },
          url: LEGACY_FORM_URL,
          reuseExistingServer: false,
          timeout: 180_000,
        },
      ],
});
