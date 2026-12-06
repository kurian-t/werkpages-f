import { useSearchLocation } from "@/hooks/useSearchLocation";
import { LocationField } from "@/components/LocationField";
import { validateManagerName } from "@/lib/managerName";
import { useManagerSearchFlow } from "@/hooks/useManagerSearchFlow";
import ManagerSearchMore from "@/components/ManagerSearchMore";
import { useState, useEffect, useRef } from "react";
import { useCompanySelection } from "@/hooks/useCompanySelection";
import { useNavigate } from "react-router-dom";
import { toNameCase, toJobTitleCase } from "@/lib/utils";
import { beginSearchAttempt, recordObservation } from "@/lib/managerSearch";
import ManagerCard from "@/components/ManagerCard";
import LockedManagerCard from "@/components/LockedManagerCard";
import { CompanyAutocomplete } from "@/components/CompanyAutocomplete";
import { useAuth } from "@/hooks/useAuth";
import { fetchGeo } from "@/lib/geo";
import { RoleAutocomplete } from "@/components/RoleAutocomplete";

const INPUT_CLASS =
  "rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[#2e0562] shadow-sm placeholder:text-muted-foreground";



interface Props {
  prefilledCompany?: string;
}

export default function FindManagerForm({ prefilledCompany }: Props) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [firstName, setFirstName] = useState("");
  const [lastName,  setLastName]  = useState("");
  const [title,     setTitle]     = useState("");
  // One object owns the name, the identity and the rule that typing invalidates it.
  const company = useCompanySelection(prefilledCompany ?? "");


  const [results,        setResults]        = useState<any[] | null>(null);
  const [hasContributed, setHasContributed] = useState(false);
  const [loading,        setLoading]        = useState(false);
  const [error,          setError]          = useState<string | null>(null);
  const [searched,       setSearched]       = useState(false);

  // The shared gate - see managerSearchReady. Every surface asks the same question, so every
  // surface accepts the same answers.
  /*
    The shared workflow - gate, drop-off capture and submit - lives in useManagerSearchFlow and is
    the SAME code /directory and the company profile run. This page owns its layout and its result
    rendering, and nothing else about searching.
  */
  const searchLocation = useSearchLocation();
  const { ready: allFilled, runSearch, loadMore, extraResults,
          hasMore, mayBeIncomplete, loadingMore } = useManagerSearchFlow({
    firstName, lastName, title,
    companyName: company.name,
    companyPayload: company.payload,
    isLoggedIn: !!user,
    location: searchLocation.location,
  });

  // Ref lets doSearch always see the current user without being a dependency
  const userRef = useRef(user);
  useEffect(() => { userRef.current = user; }, [user]);

  /**
   * Builds the one shape {@link managerSearch} works in. The company is the only part that differs
   * between the three surfaces, so it arrives as a resolver rather than a value.
   */


  const doSearch = async (fn: string, ln: string, t: string, c: string) => {
    if (validateManagerName(fn, ln)) {
      setResults([]);
      setSearched(true);
      setLoading(false);
      return;
    }
    /*
      THE OBSERVATION IS RECORDED HERE, PAST THE NAME CHECK, AND NOT BEFORE IT.

      It was in handleSearch, ahead of this call, on the reasoning that an event should be kept
      even if the search itself fails. That is right about a search that FAILS and wrong about one
      the product refuses: validateManagerName rejects "Test Manager", "John Doe" and the rest of
      the fake-name set, and this path returns without touching the network at all.

      Recording one anyway broke that contract - `fake-name validation does not trigger any API
      call` in rating-visibility.spec.ts, which is there because a name the product will not accept
      has no business reaching the server. It also bought nothing: DiscoveryGate refuses the same
      names downstream, so the write would be a privacy footprint for a candidate that could never
      be published.

      Still BEFORE the request, so a search that reaches the network and then fails is recorded.
      That was the valid half of the original reasoning and it is kept.
    */
    beginSearchAttempt();
    recordObservation("search_submitted", {
      name: `${fn} ${ln}`.trim(),
      company: c,
      title: t,
      companyId: company.id ?? null,
      /*
        THE LOCATION, AND ONLY WHEN SOMEBODY ANSWERED IT.

        The form asks "in <country>" and this call left the answer out entirely, so the one field
        the pipeline has for telling two people of one name apart never arrived: recordObservation
        has always accepted country and state and posted them as null, and the observe schema has
        always had somewhere to put them.

        confirmedByPerson, NOT location.country. The field is pre-filled from the visitor's own
        address, so sending it unconditionally would record where the SEARCHER is as a fact about
        the manager - which is the thing the comment on the location row below forbids in as many
        words, and the reason this hook exposes the flag at all. Defaulted means unknown, and
        unknown must stay unknown.
      */
      country: searchLocation.confirmedByPerson ? searchLocation.location.country || null : null,
      state:   searchLocation.confirmedByPerson ? searchLocation.location.state   || null : null,
    });
    setLoading(true);
    setError(null);
    setResults(null);

    // Persist search params so we can restore them if the user rates and returns
    sessionStorage.setItem("rmm_find_search", JSON.stringify({ firstName: fn, lastName: ln, title: t, company: c }));

    try {
      const outcome = await runSearch({ firstName: fn, lastName: ln, title: t });
      setResults(outcome.results);
      setHasContributed(outcome.hasContributed);
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      const isServerError = !err?.response || err?.response?.status >= 500;
      setError(isServerError ? "Something went wrong. Please try again." : (msg ?? "Something went wrong. Please try again."));
      setResults([]);
    } finally {
      setLoading(false);
      setSearched(true);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allFilled) return;
    /*
      A SUBMITTED SEARCH is recorded as its own event rather than left to be inferred from the
      debounced capture. The capture fires on a pause in typing and says only that somebody was
      typing; this says they pressed search, which is somebody asserting "find me this person".

      The distinction is read by the publication gate - intent confidence - and by the subject
      split, because beginSearchAttempt starts a new search operation so a later click-through
      resolves THIS subject rather than every candidate in the sitting.

      The event itself is recorded inside doSearch, PAST the name check. See the comment there:
      a name the product refuses must not reach the server, and putting the call here sent one.
    */
    await doSearch(
      toNameCase(firstName),
      toNameCase(lastName),
      toJobTitleCase(title),
      company.name.trim(),
    );
  };

  // When the user rates a manager and navigates back to /find, auto-re-search
  // so tiles unlock without a manual refresh.
  useEffect(() => {
    if (sessionStorage.getItem("rmm_just_rated") !== "1") return;
    const raw = sessionStorage.getItem("rmm_find_search");
    if (!raw) return;
    try {
      const p = JSON.parse(raw) as { firstName: string; lastName: string; title: string; company: string };
      sessionStorage.removeItem("rmm_just_rated");
      setFirstName(p.firstName);
      setLastName(p.lastName);
      setTitle(p.title);
      company.set(p.company);
      doSearch(p.firstName, p.lastName, p.title, p.company);
    } catch { /* corrupted sessionStorage - ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasResults = searched && !loading && results !== null && results.length > 0;

  return (
    <div className="space-y-4">
      <form onSubmit={handleSearch}>
        <div className="rounded-2xl border border-border bg-card shadow-sm p-5 space-y-4">
          <p className="text-sm text-muted-foreground font-medium">I'm looking for…</p>

          {/* Name row */}
          <div className="flex flex-wrap items-center gap-2 text-base">
            <input
              value={firstName}
              onChange={e => { setFirstName(e.target.value); setError(null); }}
              placeholder="First name"
              autoFocus={!prefilledCompany}
              className={`${INPUT_CLASS} w-[calc(50%-0.25rem)] min-w-[120px] flex-1`}
            />
            <input
              value={lastName}
              onChange={e => { setLastName(e.target.value); setError(null); }}
              placeholder="Last name"
              className={`${INPUT_CLASS} w-[calc(50%-0.25rem)] min-w-[120px] flex-1`}
            />
          </div>

          {/* Sentence line */}
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="shrink-0">who is a</span>
            {/*
              The one title control, not a bare box.

              Manager search is one workflow with three entry points (manager-search-flow.md,
              rule 13), and this was the entry point where the title question had no list at all:
              the company beside it suggested and this did not. Wrapped the way the company field
              beside it is wrapped, because the dropdown anchors to its own container and a
              flex-sized input is not that container.
            */}
            <div className="flex-1 min-w-[140px]">
              <RoleAutocomplete
                value={title}
                onChange={v => { setTitle(v); setError(null); }}
                placeholder="job title"
                maxLength={100}
                ariaLabel="Job title"
                className={`${INPUT_CLASS} w-full`}
              />
            </div>
            <span className="shrink-0">at</span>
            {prefilledCompany ? (
              <span className="font-semibold text-foreground">{prefilledCompany}</span>
            ) : (
              <div className="flex-1 min-w-[140px]">
                <CompanyAutocomplete
                  {...company.bind}
                  onChange={val => { company.bind.onChange(val); setError(null); }}
                  placeholder="company"
                  className={`${INPUT_CLASS} w-full`}
                />
              </div>
            )}
          </div>

          {/*
            "in <country>", on its own line.

            Inline beside the company it was squeezed into a few characters of width, which is no
            way to show an autocomplete. The sentence continues onto this line instead.

            Pre-filled with the visitor's COUNTRY and nothing finer, and editable. A country is a
            default, not a claim about where the manager works, and a region or city is stored
            only when somebody actually picks one - a search that asks for no location must never
            stamp the SEARCHER's city onto the manager it creates.
          */}
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="shrink-0">in</span>
            <div className="flex-1 min-w-[200px]">
              <LocationField
                value={searchLocation.location}
                onChange={searchLocation.setLocation}
                companyName={company.name}
                editing={searchLocation.editing}
                onEditStart={searchLocation.startEditing}
                onEditDone={searchLocation.stopEditing}
                labelHidden
                id="find-search-location"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={!allFilled || loading}
            style={{ backgroundColor: !allFilled || loading ? 'rgba(46, 5, 98, 0.4)' : '#2e0562' }}
            className="w-full rounded-xl px-4 py-3.5 text-sm font-semibold text-white transition-colors shadow-md disabled:cursor-not-allowed"
          >
            {loading ? "Searching…" : "Search"}
          </button>
        </div>
      </form>

      {/* Results */}
      {searched && !loading && (
        <div>
          {error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-center">
              <p className="text-sm font-semibold text-destructive">Something went wrong</p>
              <p className="mt-1 text-xs text-muted-foreground">Please try again in a moment.</p>
            </div>
          ) : results && results.length > 0 ? (
            <div className="flex flex-col gap-3">
              {/* Later pages come from the shared flow and continue the same ranking. */}
              {[...results, ...extraResults].map((boss: any) =>
                hasContributed ? (
                  <ManagerCard key={boss.id} boss={boss} />
                ) : (
                  <LockedManagerCard
                    key={boss.id}
                    boss={boss}
                    isLoggedIn={!!user}
                    asLink={true}
                    blurRating={true}
                    blurTitle={true}
                    forceShowCompany={true}
                    // A vertical list, not the tile grid - full width, its own height, exactly as
                    // this surface has always rendered. See CLAUDE.md section 41.
                    layout="stack"
                  />
                )
              )}
              <ManagerSearchMore
                hasMore={hasMore}
                mayBeIncomplete={mayBeIncomplete}
                loading={loadingMore}
                onLoadMore={loadMore}
              />
              {hasContributed && (
                <button
                  onClick={() => navigate(`/directory?search=${encodeURIComponent(`${firstName} ${lastName}`)}`)}
                  className="mt-2 text-sm text-primary hover:underline text-center"
                >
                  See all results in directory →
                </button>
              )}
              {!hasContributed && (
                <div className="mt-2 rounded-xl border border-border bg-card p-4 text-center">
                  <p className="text-sm font-semibold text-foreground">Rate a manager to unlock ratings</p>
                  <p className="mt-1 text-xs text-muted-foreground">It's anonymous and takes 2 minutes.</p>
                  <button
                    onClick={() => navigate("/add")}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#2e0562] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#2e0562]/90 transition-colors shadow-sm"
                  >
                    ⭐ Rate a manager
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card p-6 text-center">
              <p className="text-sm font-semibold text-foreground">No manager found</p>
              {user ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Try checking the spelling or add them yourself.
                  </p>
                  <button
                    onClick={() => navigate("/add")}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm"
                  >
                    + Add manager
                  </button>
                </>
              ) : (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Sign in to add this manager and rate to unlock profiles.
                  </p>
                  <button
                    onClick={() => navigate("/signin", { state: { returnTo: window.location.pathname } })}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
