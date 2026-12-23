import API_BASE from "@/lib/api";
import { GrowthChart } from "@/components/admin/GrowthChart";
import { AnalyticsReadiness } from "@/components/admin/AnalyticsReadiness";
import {
  useDiscoveryWork, CandidateDetail, SearchList, RoleTrajectory,
} from "@/components/admin/DiscoveryQueue";
import { DuplicateMatches } from "@/components/admin/DuplicateMatches";
import { MergeArrangement, type MergeRole, type ArrangedRole } from "@/components/admin/MergeArrangement";
import { AiProcessingToggle } from "@/components/admin/AiProcessingToggle";
import { JobTitleAliases } from "@/components/admin/JobTitleAliases";
import { RoleAutocomplete } from "@/components/RoleAutocomplete";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CompanyLogoImg } from "@/components/ManagerCard";
import { Layout } from "@/components/Layout";
import { useAuth } from "@/hooks/useAuth";
import { Shield, CheckCircle, XCircle, Ban, RotateCcw, Plus, X, Clock, GitMerge, Pencil, MessageSquare, Star, Building2, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import { ChangeSetReview } from "@/components/ChangeSetReview";
import { CompanyField } from "@/components/CompanyField";
import { LocationField } from "@/components/LocationField";
import {
  ProposedEmploymentsQueue, ConflictsQueue, HeldRatingsQueue, useModerationSummary,
} from "@/components/ModerationQueues";
import { waitingFor } from "@/lib/moderation";
import { LocationValue, EMPTY_LOCATION, formatLocation } from "@/lib/location";
import type { ModerationReason } from "@/lib/moderationReasons";

/**
 * Why a pending manager is being taken down, and what that costs whoever submitted it.
 *
 * Only "junk" debits the submitter. A duplicate of a manager already in the directory, or a row
 * an admin corrected by hand, is not their fault - and since duplicates come from the people who
 * contribute most, penalising those quietly pushed the best accounts into the restricted band.
 *
 * Keys are typed against the shared vocabulary rather than written as strings, so one of them
 * going stale against the backend is a compile error instead of a silent penalty.
 */
const MANAGER_REJECT_CATEGORIES: { key: ModerationReason; label: string; blurb: string }[] = [
  { key: "junk",       label: "Junk / fake submission", blurb: "Rejects it and lowers the submitter's confidence" },
  { key: "duplicate",  label: "Duplicate",              blurb: "No penalty for the submitter" },
  { key: "correction", label: "Data correction",        blurb: "No penalty for the submitter" },
  { key: "other",      label: "Other",                  blurb: "No penalty for the submitter" },
];

/**
 * A pending manager's location, as the edit control holds it.
 *
 * <p>Deliberately NOT visibleManagerLocation, which reduces an unconfirmed location to its country
 * for public display. An admin deciding whether to publish a row has to see what the row actually
 * holds, including a city inherited from a searcher's IP that they may well want to clear.
 */
function adminLocationOf(m: any): LocationValue {
  return {
    country: m.country ?? "", state: m.state ?? "", city: m.city ?? "",
    precision: m.locationName ? "exact" : m.city ? "city" : m.state ? "state" : m.country ? "country" : null,
    companyLocationId: m.companyLocationId ?? null,
    corpusPlace: null,
    label: m.locationName ?? "",
  };
}
import { useCompanySelection } from "@/hooks/useCompanySelection";
import axios from "axios";
import { rankCompanyMatches } from "@/lib/companyMatch";

/**
 * WHAT THE AUTOMATED PASS MADE OF A MANAGER, wherever that manager is shown.
 *
 * <p>One component rather than a copy per tab. The pending queue and the live profiles ask the
 * same question about the same record - what did it conclude, how sure was it, what did it
 * look at - and two copies would answer it differently within a month.
 *
 * <p>IT IS ADVICE AND IT SAYS SO. Nothing here changed the row, and the wording never calls any
 * of it verification: nothing reachable by that pass can establish that a person exists or holds
 * the job claimed, because the sites that could are excluded by their own terms.
 *
 * <p>Shown on a LIVE profile too, and that is the point of keeping the record: the audit is
 * append-only, so this is the verdict as it stood when it was made, readable long after the
 * manager was approved.
 */
function AutoReviewNote({ m }: { m: any }) {
  if (!m?.autoReviewVerdict) return null;
  return (
      <div
        data-testid="auto-review-note"
        className="mb-4 rounded-lg border border-border bg-muted/30 p-3"
      >
        <div className="mb-1.5 flex items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            m.autoReviewVerdict === "approve"
              ? "bg-emerald-100 text-emerald-800"
              : ["gated", "junk"].includes(m.autoReviewVerdict)
                ? "bg-red-100 text-red-800"
                : "bg-amber-100 text-amber-800"
          }`}>
            {{
              approve:   "AI: looks fine",
              hold:      "AI: unsure",
              duplicate: "AI: may be a duplicate",
              junk:      "AI: looks like junk",
              gated:     "AI: refused to judge",
              error:     "AI: could not judge",
            }[m.autoReviewVerdict as string] ?? "AI reviewed"}
          </span>
          {m.autoReviewConfidence && (
            <span className="text-[11px] text-muted-foreground">
              {m.autoReviewConfidence} confidence
            </span>
          )}
        </div>

        {m.autoReviewGate && (
          <p className="text-xs text-foreground">
            Stopped by a rule before it was judged:{" "}
            <code className="text-[11px]">{m.autoReviewGate}</code>
          </p>
        )}
        {m.autoReviewReason && (
          <p className="text-xs text-foreground">{m.autoReviewReason}</p>
        )}

        {/*
          WHAT IT WOULD CHANGE, never what it changed. A proposed correction is
          the reason this row is here rather than published: the pass approves
          only what it would leave alone, so a suggestion always means a person
          decides. Shown with the current value beside it so the judgement can be
          made without opening anything.
        */}
        {m.autoReviewCorrections
          && Object.keys(m.autoReviewCorrections).length > 0 && (
          <div data-testid="auto-review-corrections" className="mt-2">
            <p className="text-[11px] font-semibold text-muted-foreground">
              It would change
            </p>
            <ul className="mt-0.5 space-y-0.5">
              {Object.entries(m.autoReviewCorrections).map(
                ([field, change]: [string, any]) => (
                <li key={field} className="text-xs text-foreground">
                  <span className="text-muted-foreground">{field}:</span>{" "}
                  <span className="line-through text-muted-foreground">{change?.from}</span>
                  {" \u2192 "}
                  <strong>{change?.to}</strong>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Not applied. Use Edit above to accept any of it.
            </p>
          </div>
        )}

        {/*
          MARKED, NOT REJECTED, and the card says so. Rejecting debits the
          submitter's confidence, which holds their next submission, so a machine
          must not do it: the press is yours and Reject is already below.
        */}
        {m.autoReviewVerdict === "junk" && (
          <p className="mt-1 text-[11px] font-medium text-red-700">
            Nothing was done about this. Reject it below if you agree.
          </p>
        )}

        {/*
          WHAT IT LOOKED AT, and the pages themselves.

          A correction nobody can check the sources for is a correction nobody
          should accept, so the evidence sits beside the suggestion rather than
          in a log. The pages are the ones the search tool actually returned,
          collected from the response, so a page the model never saw cannot
          appear here.

          "Found nothing" is shown as plainly as a hit. Most managers appear
          nowhere public and the sites that would list them are excluded by
          their own terms, so an empty search says nothing about the submission
          and must not read as though it did.
        */}
        {m.autoReviewEvidence && (
          <div data-testid="auto-review-evidence" className="mt-2">
            {m.autoReviewEvidence.corroboration && (
              <p className="text-xs text-foreground">
                <span className="text-muted-foreground">Looked it up: </span>
                {m.autoReviewEvidence.corroboration}
              </p>
            )}
            {Array.isArray(m.autoReviewEvidence.pages)
              && m.autoReviewEvidence.pages.length > 0 && (
              /*
                FOLDED AWAY BY DEFAULT.

                Every page the search returned is kept, because a correction whose sources cannot
                be checked is one nobody should accept. But a search for an ordinary person
                returns a dozen or more pages about other people, and printing all of them put
                eighteen irrelevant titles on the card - more text than everything else on the
                screen put together, telling a moderator nothing. The verdict and the model's own
                one-line account of what it found are what they read; the full list is for the
                times they want to check, and <details> keeps it one click away rather than gone.
              */
              <details className="mt-1">
                <summary className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">
                  {m.autoReviewEvidence.pages.length} page
                  {m.autoReviewEvidence.pages.length === 1 ? "" : "s"} searched
                </summary>
                <ul className="mt-1 space-y-0.5">
                  {m.autoReviewEvidence.pages.map((p: any, i: number) => (
                    <li key={i} className="truncate text-[11px]">
                      {p?.url ? (
                        <a href={p.url} target="_blank" rel="noopener noreferrer"
                           className="text-primary hover:underline">
                          {p.title || p.url}
                        </a>
                      ) : (
                        <span className="text-muted-foreground">
                          search failed: {p?.error}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {Array.isArray(m.autoReviewEvidence.pages)
              && m.autoReviewEvidence.pages.length === 0 && (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Nothing public found. That is normal and says nothing against the
                submission.
              </p>
            )}
          </div>
        )}

        {m.autoReviewModel && (
          <p className="mt-1.5 text-[10px] text-muted-foreground">
            {m.autoReviewModel}. A plausibility check, not verification.
          </p>
        )}
      </div>
  );
}

export default function Admin() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  /*
    Whether automatic manager creation is currently paused site-wide.

    Anonymous searches auto-create publicly visible managers, capped by two rolling ceilings. When
    either holds, searches silently fall back to the pending queue - no user is shown an error,
    which is deliberate but means a pause is otherwise invisible. This banner is the only place it
    surfaces, and the counts are also how the real baseline gets learned: the ceilings were sized
    against total daily volume rather than measured against the anonymous-ghost slice.
  */
  const [ghostStatus, setGhostStatus] = useState<{
    lastHour: number; lastDay: number; maxPerHour: number; maxPerDay: number;
    paused: boolean; trippedBy: string | null;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<"pending-managers" | "live-profiles" | "captured-drafts" | "approvals" | "bans" | "merge" | "companies" | "pending-companies" | "ai-suggestions" | "proposed-employments" | "role-conflicts" | "held-ratings" | "reports" | "job-titles" | "growth" | "analytics-readiness">("pending-managers");
  /*
    ONE QUEUE, TWO KINDS OF ROW, AND NOBODY IN IT TWICE.

    There were two lists on this tab, stacked, and the discovery one sat on top looking nothing
    like the submissions below it. Both were wrong. "They are pending managers requiring review so
    why does it look so different" is exactly right: which internal table a row came out of is
    this file's problem, not the operator's.

    The awaiting and resolved lists are gone, not moved. There is no act available on either, and
    a queue is a list of decisions.
  */
  const discovery = useDiscoveryWork();
  /** Which searches an operator has ticked as being about somebody else, per candidate. */
  const [splitChosen, setSplitChosen] = useState<Record<number, number[]>>({});
  /** Which rating's breakdown is open. One at a time: a card of eleven-row tables is unreadable. */
  const [openReview, setOpenReview] = useState<string | null>(null);
  const { summary: moderationSummary, reload: reloadModerationSummary } = useModerationSummary();
  const [aiSuggestions, setAiSuggestions] = useState<any[]>([]);
  const [aiSuggestionsTotal, setAiSuggestionsTotal] = useState(0);
  const [aiSuggestionsLoading, setAiSuggestionsLoading] = useState(false);
  const [stats, setStats] = useState<{ realManagers: number; realReviews: number; weightedOpinions: number; seededManagers: number; scrapedManagers: number; companyReviews: number } | null>(null);
  const [countryStats, setCountryStats] = useState<{ managers: { country: string; count: number }[]; reviews: { country: string; count: number }[] } | null>(null);

  // Pending managers state
  const [pendingManagers, setPendingManagers] = useState<any[]>([]);
  const [pendingManagersLoading, setPendingManagersLoading] = useState(true);

  /*
    THE SAME PERSON MUST NOT OCCUPY TWO ROWS. Asked in these words: "whatever manager is there
    should not exist twice now in our pending queue going forward, right? Just once."

    It did. One search on 2026-12-02 produced candidate 1 AND pending manager 123, both Alan
    Ziemianin at hob nob, because the legacy search path and the observation path each write their
    own row and neither knows about the other. While they were two lists that was merely confusing;
    in one list it would be the same name twice, which is indefensible.

    The server decides the match, in SQL, over the whole page at once - see
    ManagerCandidateRepository.alreadyAManager. A candidate that matches a submission is that
    submission's PROVENANCE, not a second decision: it folds into its card. A candidate that
    matches somebody already live is not work at all and is counted, not listed.
  */
  const candidateForManager = useMemo(() => {
    const byManager = new Map<number, any>();
    for (const c of discovery.candidates) {
      if (c.matchedPendingManagerId != null) byManager.set(Number(c.matchedPendingManagerId), c);
    }
    return byManager;
  }, [discovery.candidates]);

  /*
    ONE LIST, OLDEST FIRST, which is the order the submissions queue already used. A candidate's
    createdAt is when the first search for that person arrived, so the two kinds sort against each
    other honestly: the thing that has been waiting longest is at the top whichever it is.
  */
  const queueItems = useMemo(() => {
    const items: Array<{ kind: "submission"; at: number; manager: any }
                      | { kind: "candidate"; at: number; candidate: any }> = [];
    for (const m of pendingManagers) {
      items.push({ kind: "submission", at: new Date(m.createdAt).getTime() || 0, manager: m });
    }
    for (const c of discovery.candidates as any[]) {
      /*
        ONLY a match against a PENDING submission removes a row, because that submission is the
        same decision and is already in this list. A match against a LIVE profile does NOT: the
        row stays and says "this may already exist", in the words this queue has always used.
        Hiding it would hide the one case worth seeing.
      */
      if (c.matchedPendingManagerId != null) continue;
      items.push({ kind: "candidate", at: new Date(c.createdAt).getTime() || 0, candidate: c });
    }
    return items.sort((a, b) => a.at - b.at);
  }, [pendingManagers, discovery.candidates]);

  /*
    THE HOUSE SPELLING OF EVERY TITLE ON THIS PAGE, ASKED ONCE.

    Approving a row publishes its title into the used tier that the title picker ranks first, so
    this queue is where one person's spelling becomes everybody's vocabulary. "Software Engineer
    Manager" reached eleven profiles that way while "Software Engineering Manager" sat on three,
    and the picker then offered both spellings of one job.

    One request for the whole page, never one per card. The per-row shape is what made production
    answer "Too many requests" to an admin page load on 2026-12-06, which is why the ratings and
    the lookalikes travel with the queue instead of being fetched beside it.

    Candidates are included. A reconstructed title has nobody standing behind it at all, so it is
    the one most worth checking against what the product already says.
  */
  const [titleSuggestions, setTitleSuggestions] = useState<Record<string, {
    title: string; usageCount: number; curated: boolean; score: number;
  }>>({});

  const queueTitles = useMemo(() => {
    const seen = new Set<string>();
    for (const item of queueItems) {
      const raw = item.kind === "candidate"
        ? (item.candidate as any).fields?.title?.value
        : (item.manager as any).title;
      if (typeof raw === "string" && raw.trim()) seen.add(raw);
    }
    return Array.from(seen).sort();
  }, [queueItems]);

  /*
    Keyed on the titles themselves rather than on the array, so re-rendering the queue for an
    unrelated reason does not ask again for the same page of titles.
  */
  const queueTitlesKey = queueTitles.join("\u0000");

  /*
    ASKED AFTER BOTH SOURCES HAVE LANDED, WHICH IS WHAT MAKES "ONCE" TRUE.

    The queue is fed by two independent requests - the pending submissions and the searched-for
    candidates - and the titles on the page are the union of the two. Asking as soon as either one
    arrived asked twice whenever they arrived in separate renders: once for the submissions, then
    again for the superset. Chromium batched the two responses closely enough to hide it and
    Firefox did not, so the admin page quietly made two of this request on one engine and one on
    the other.

    Waiting costs nothing an operator can see, because the suggestions belong to cards that are not
    on screen until both halves have rendered anyway - and it removes the flash of a suggestion
    list that changes a moment after it appears.

    discovery.loading is false before its fetch starts as well as after it finishes, so "started
    and no longer loading" is the signal rather than "not loading". Its load() runs on mount
    unconditionally, including on a backend with discovery switched off, so this settles on every
    visit rather than only on a configured one.
  */
  const [discoveryStarted, setDiscoveryStarted] = useState(false);
  useEffect(() => { if (discovery.loading) setDiscoveryStarted(true); }, [discovery.loading]);
  const discoverySettled = discoveryStarted && !discovery.loading;

  useEffect(() => {
    if (pendingManagersLoading || !discoverySettled) return;
    if (queueTitles.length === 0) { setTitleSuggestions({}); return; }
    let cancelled = false;
    axios.post(`${API_BASE}/api/admin/roles/nearest`, { titles: queueTitles })
      .then(res => { if (!cancelled) setTitleSuggestions(res.data ?? {}); })
      /*
        Silent on failure. Having no suggestion is the ordinary case for most titles, so an error
        toast here would report a fault where the usual answer is "nothing to say".
      */
      .catch(() => { if (!cancelled) setTitleSuggestions({}); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueTitlesKey, pendingManagersLoading, discoverySettled]);

  /*
    Contribution forms somebody filled in but never submitted. Only the forms with no domain row to
    create appear here - the manager forms capture into pending_approval rows, which have their own
    queue above, and listing them twice would mean reviewing one submission in two places.
  */
  const [capturedDrafts, setCapturedDrafts] = useState<any[]>([]);
  const [capturedDraftsLoading, setCapturedDraftsLoading] = useState(false);

  // Live profiles (ghost managers) state
  const [ghostManagers, setGhostManagers] = useState<any[]>([]);
  /*
    Titles people have used that the curated catalogue does not hold.

    The picker offers "Not listed? Add <what you typed>" for an unknown title, and that row
    keeps the wording and tells nobody: job_titles could only change by writing a migration.
    This tab is the review that was missing.
  */
  const [unlistedTitles, setUnlistedTitles] = useState<any[]>([]);
  const [unlistedTitlesLoading, setUnlistedTitlesLoading] = useState(false);
  const [promotingTitle, setPromotingTitle] = useState<string | null>(null);
  const [ghostManagersLoading, setGhostManagersLoading] = useState(false);

  /*
    CORRECTIONS AN ADMIN MAKES TO AN EDIT REQUEST BEFORE APPROVING IT.

    Keyed by edit id and sent as the approve body. Only the fields actually touched are held, so
    an untouched field is ABSENT from the request and the backend leaves the contributor's own
    answer alone. Posting a whole form back would overwrite their submission with this form's
    defaults, which is the opposite of correcting one field.

    This is what makes the queue workable. Approve and Reject could not express "right that they
    moved, wrong about the company", so the only way out was to reject a real contribution and
    redo it by hand, losing its attribution.
  */
  const [editFix, setEditFix] = useState<Record<string, Record<string, any>>>({});
  const [editFixOpen, setEditFixOpen] = useState<string | null>(null);

  const setFix = (editId: string, field: string, value: any) =>
    setEditFix((prev) => ({ ...prev, [editId]: { ...(prev[editId] ?? {}), [field]: value } }));

  // Pending edits state
  const [pendingEdits, setPendingEdits] = useState<any[]>([]);
  /*
    The company a moderator chose for one position of a change set, keyed by edit id then by the
    change row's id. Per position, because a contribution can carry two positions that each name a
    company with no record yet, and one answer cannot serve both without filing an employment under
    the wrong employer.
  */
  const [changeSetCompanies, setChangeSetCompanies] =
    useState<Record<string, Record<number, { companyId: number | null; name: string }>>>({});
  const [editsLoading, setEditsLoading] = useState(true);

  // Banned users state
  const [bannedUsers, setBannedUsers] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [bansLoading, setBansLoading] = useState(true);

  // Ban form state
  const [selectedUserId, setSelectedUserId] = useState("");
  const [banReason, setBanReason] = useState("");
  const [isBanning, setIsBanning] = useState(false);

  /*
    MERGING FROM THE QUEUE, WITHOUT LEAVING IT.

    Deciding a pending manager that already exists meant switching to the merge tab, searching for
    the live profile by hand, merging, and navigating back to find your place again. The queue now
    carries its own candidates, so the whole decision happens on the card.

    Its own state rather than the merge tab's: that tab holds a search, a chosen survivor and a
    preview, none of which apply here, and sharing them would make two screens fight over one
    selection. This holds only the pair awaiting confirmation.
  */
  const [inlineMerge, setInlineMerge] =
    useState<{ pendingId: number; pendingName: string; keepId: number; keepName: string } | null>(null);

  /*
    THE ARRANGEMENT, which every merge now goes through.

    Asked for directly: "Make this configuration appear after i click merge". So pressing Merge no
    longer merges - it asks the server what the merge will do, then asks the admin where the roles
    go, and only then merges. Both entry points funnel through here, because a merge from the queue
    card and a merge from the merge tab produce the same roles and deserve the same question.

    `pending` holds what to merge; `roles` is the server's answer. They are separate because the
    dialog opens immediately, with a spinner, rather than after a round trip that looks like a
    dead button.
  */
  const [arrangeFor, setArrangeFor] =
    useState<{ keepId: number; keepName: string; mergeId: number; mergeName: string } | null>(null);
  const [arrangeRoles, setArrangeRoles] = useState<MergeRole[]>([]);
  const [arrangeLoading, setArrangeLoading] = useState(false);
  const [arrangeError, setArrangeError] = useState<string | null>(null);
  const [arrangeBusy, setArrangeBusy] = useState(false);

  /** Opens the arrangement for a pair and fetches what the merge would produce. */
  const openArrangement = async (
    keepId: number, keepName: string, mergeId: number, mergeName: string,
  ) => {
    setArrangeFor({ keepId, keepName, mergeId, mergeName });
    setArrangeRoles([]);
    setArrangeError(null);
    setArrangeLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/api/admin/managers/${keepId}/merge/${mergeId}/preview`);
      setArrangeRoles(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: any) {
      /*
        The preview runs the real merge and rolls it back, so a refusal here is the refusal the
        merge itself would give - an employer that cannot be resolved, a row already merged away.
        Showing it now is the honest moment, and the Merge button stays disabled behind it.
      */
      setArrangeError(err?.response?.data?.error
        ?? "Could not work out what this merge would do.");
    } finally {
      setArrangeLoading(false);
    }
  };

  /** Runs the merge with the arrangement the admin confirmed. */
  const confirmArrangement = async (arranged: ArrangedRole[]) => {
    if (!arrangeFor) return;
    const { keepId, keepName, mergeId, mergeName } = arrangeFor;
    setArrangeBusy(true);
    try {
      const res = await axios.post(
        `${API_BASE}/api/admin/managers/${keepId}/merge/${mergeId}`, { roles: arranged });
      const moved  = res.data?.movedReviews ?? 0;
      const parked = res.data?.parkedReviews ?? 0;
      toast.success(`Merged "${mergeName}" into "${keepName}".`, {
        description: parked > 0
          ? `${moved} review${moved === 1 ? "" : "s"} moved, ${arranged.length} role${arranged.length === 1 ? "" : "s"} placed. ${parked} rating${parked === 1 ? "" : "s"} could not move: the same person had already rated that role here, so it was set aside rather than deleted.`
          : `${moved} review${moved === 1 ? "" : "s"} moved, ${arranged.length} role${arranged.length === 1 ? "" : "s"} placed.`,
        duration: parked > 0 ? 12_000 : undefined,
      });
      setArrangeFor(null);
      setArrangeRoles([]);
      setInlineMerge(null);
      setKeepManager(null);
      setMergeManager(null);
      setMergeResults([]);
      setMergeSearch("");
      setPendingManagers((prev) => prev.filter((m) => String(m.id) !== String(mergeId)));
      refreshSiteStats();
      queryClient.invalidateQueries({ queryKey: ["company-profile-slug"] });
      queryClient.invalidateQueries({ queryKey: ["company-listing"] });
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? "Merge failed.");
    } finally {
      setArrangeBusy(false);
    }
  };

  // Merge state
  const [mergeSearch, setMergeSearch] = useState("");
  const [mergeResults, setMergeResults] = useState<any[]>([]);
  const [mergeSearching, setMergeSearching] = useState(false);
  const [keepManager, setKeepManager] = useState<any>(null);
  const [mergeManager, setMergeManager] = useState<any>(null);

  // Company merge state
  const [coMergeSearch, setCoMergeSearch] = useState("");
  const [coMergeResults, setCoMergeResults] = useState<any[]>([]);
  const [coMergeSearching, setCoMergeSearching] = useState(false);
  const [coKeep, setCoKeep] = useState<any>(null);
  const [coMerge, setCoMerge] = useState<any>(null);
  const [coMerging, setCoMerging] = useState(false);

  // What the pending merge would do, fetched from the server before anything is written.
  const [mergePreview, setMergePreview] = useState<{
    managers: number; careerEntries: number; interviews: number; aliases: number;
    pendingEdits: number; interviewConflicts: number; duplicateManagers: number; blocked: boolean;
  } | null>(null);
  const [mergePreviewLoading, setMergePreviewLoading] = useState(false);
  const [mergePreviewError, setMergePreviewError] = useState<string | null>(null);

  // Corporate structure: the child and the company that owns it.
  const [parentChild, setParentChild] = useState<any>(null);
  const [parentOwner, setParentOwner] = useState<any>(null);
  const [parentChildSearch, setParentChildSearch] = useState("");
  const [parentOwnerSearch, setParentOwnerSearch] = useState("");
  const [parentChildResults, setParentChildResults] = useState<any[]>([]);
  const [parentOwnerResults, setParentOwnerResults] = useState<any[]>([]);
  const [parentSaving, setParentSaving] = useState(false);

  // Pending manager inline edit state
  /*
    A STRING KEY, not a manager id, because the review queue now holds two kinds of row and their
    ids come from different tables: manager 13 and candidate 13 are different things, and a numeric
    key would have opened both editors at once.
  */
  const [editingManagerId, setEditingManagerId] = useState<string | null>(null);
  /*
    Where the manager works, on the admin edit.

    The queue showed no location at all, so an admin approving a submission into the public
    directory could not see where it said the person worked, let alone correct it. That matters
    most for the auto-created rows, whose location came from a searcher's IP rather than from
    anybody's answer.
  */
  const [editingLocation, setEditingLocation] = useState<LocationValue>(EMPTY_LOCATION);
  const [editingLocationOpen, setEditingLocationOpen] = useState(false);
  const [editingName, setEditingName] = useState("");
  const [editingTitle, setEditingTitle] = useState("");
  // Both admin tabs edit one manager at a time, so one selection serves both.
  const editingCompany = useCompanySelection();
  /*
    The company's stored logo, and the NAME it belongs to.

    Both halves are needed. The edit form used to seed only the company's name, so re-opening it
    had nothing to render but an initial - and a logo an administrator had just changed was
    invisible in the one screen where they would look for it. The name matters because the moment
    somebody types a different company the stored logo is no longer about what is on screen;
    CompanyField drops it on exactly that comparison, which is what stops Google's mark appearing
    beside the word "Facebook".
  */
  const [editingCompanyLogo, setEditingCompanyLogo] =
    useState<{ url?: string; forName: string } | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  /*
    Reviews load with the queue, not on request, and not one request per row.

    There was a "See reviews" toggle here, which put the thing being judged one click behind the
    buttons that judge it: approving or rejecting a manager IS a decision about their reviews, and
    asking an admin to go and fetch them first invites deciding without them.

    Then they were loaded eagerly but SEPARATELY - one GET /api/managers/<id>/reviews per row,
    cached per manager so that at least it was not a request every render. One per row is still
    far too many: the queue lists up to 50 rows, so opening this page cost up to 59 requests
    against a limit of 200 per minute per address, and a third refresh exhausted it. On 2026-12-06
    RateMyManagers production answered every request on this page with "Too many requests", the
    queue included, and this panel carried the identical fan-out.

    GET /api/admin/pending-managers now carries each row's ratings itself, batched server-side in
    one query for the whole page. So they are still here before any admin decides anything, and
    the page costs one request instead of fifty-one. Do not reintroduce a per-row fetch.
  */


  // Confirm dialog state
  const [confirmAction, setConfirmAction] = useState<{
    type: "approve-manager" | "reject-manager" | "reject-candidate" | "approve" | "reject" | "ban" | "unban" | "merge" | "merge-company" | "ai-merge";
    id?: string;
    label?: string;
    /*
      The reason and the note are passed in rather than read from a closure, because the closure
      is built when the button is pressed and the moderator picks the reason afterwards. The
      merge path ignores both arguments.
    */
    onConfirm?: (category?: ModerationReason, reason?: string) => Promise<void>;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  // Never defaulted: a moderator who has decided to reject has also decided whether it was the
  // submitter's fault, and the confirm button stays disabled until they say which.
  const [rejectCategory, setRejectCategory] = useState<ModerationReason | "">("");

  // Redirect non-admins
  if (!user || user.role !== "admin") {
    return (
      <Layout>
        <section className="py-16 text-center">
          <Shield size={48} className="mx-auto mb-4 text-red-500" />
          <h1 className="text-2xl font-bold text-foreground mb-2">Access Denied</h1>
          <p className="text-muted-foreground mb-6">You do not have permission to access the admin panel.</p>
          <button onClick={() => navigate("/")} className="rounded-lg border border-border px-6 py-2 text-sm font-medium text-foreground hover:bg-accent/10 transition-colors">
            Return to Home
          </button>
        </section>
      </Layout>
    );
  }

  const fetchPendingManagers = async () => {
    try {
      const res = await axios.get(`${API_BASE}/api/admin/pending-managers`);
      setPendingManagers(Array.isArray(res.data.data) ? res.data.data : []);
    } catch {
      toast.error("Failed to load pending managers.");
    } finally {
      setPendingManagersLoading(false);
    }
  };

  const fetchPendingEdits = async () => {
    try {
      const res = await axios.get(`${API_BASE}/api/admin/pending-edits`);
      setPendingEdits(Array.isArray(res.data.data) ? res.data.data : []);
    } catch {
      toast.error("Failed to load pending edits.");
    } finally {
      setEditsLoading(false);
    }
  };

  const fetchBanData = async () => {
    try {
      const [bannedRes, usersRes] = await Promise.all([
        axios.get(`${API_BASE}/api/admin/banned-users`),
        axios.get(`${API_BASE}/api/admin/users`, { params: { limit: 200 } }),
      ]);
      setBannedUsers(Array.isArray(bannedRes.data.data) ? bannedRes.data.data : []);
      setAllUsers(Array.isArray(usersRes.data.data) ? usersRes.data.data : []);
    } catch {
      toast.error("Failed to load user data.");
    } finally {
      setBansLoading(false);
    }
  };

  const fetchGhostManagers = async () => {
    setGhostManagersLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/api/admin/ghost-managers`);
      setGhostManagers(Array.isArray(res.data.data) ? res.data.data : []);
    } catch {
      toast.error("Failed to load live profiles.");
    } finally {
      setGhostManagersLoading(false);
    }
  };

  const fetchUnlistedTitles = async () => {
    setUnlistedTitlesLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/api/admin/job-titles/unlisted`);
      setUnlistedTitles(Array.isArray(res.data.data) ? res.data.data : []);
    } catch {
      toast.error("Failed to load job titles.");
    } finally {
      setUnlistedTitlesLoading(false);
    }
  };

  /*
    Opening the inline editor on a queue card.

    Shared by the pencil and by the title suggestion's "Use this", which differ only in whether the
    title is replaced on the way in. A SUGGESTION IS NEVER SAVED BEHIND THE ADMIN'S BACK: it opens
    the same form the pencil opens, with the same Save, so accepting one is an edit the admin makes
    rather than something the queue did while they were reading.
  */
  const beginEditingManager = (manager: any, isCandidate: boolean, titleOverride?: string) => {
    setEditingManagerId(isCandidate ? `candidate-${manager.id}` : String(manager.id));
    setEditingName(manager.name);
    setEditingTitle(titleOverride ?? manager.title);
    editingCompany.set(manager.company, manager.companyId ?? undefined, manager.logoUrl ?? undefined);
    setEditingCompanyLogo({ url: manager.logoUrl ?? undefined, forName: manager.company });
    setEditingLocation(adminLocationOf(manager));
    setEditingLocationOpen(false);
  };

  const handlePromoteTitle = async (title: string) => {
    setPromotingTitle(title);
    try {
      const res = await axios.post(`${API_BASE}/api/admin/job-titles/promote`, { title });
      // added=false is not a failure: another admin reached the same obvious title first, or a
      // different spelling of it already normalises into the catalogue.
      toast.success(res.data?.added
        ? `"${title}" added to the title list`
        : `"${title}" was already in the title list`);
      setUnlistedTitles(prev => prev.filter(t => t.title !== title));
    } catch {
      toast.error("Could not add that title.");
    } finally {
      setPromotingTitle(null);
    }
  };

  const handleMarkGhostReviewed = async (managerId: string | number) => {
    try {
      await axios.post(`${API_BASE}/api/admin/ghost-managers/${managerId}/mark-reviewed`);
      setGhostManagers((prev) => prev.filter((m) => String(m.id) !== String(managerId)));
      toast.success("Manager marked as reviewed.");
    } catch {
      toast.error("Failed to mark manager as reviewed.");
    }
  };

  useEffect(() => { fetchPendingManagers(); }, []);

  useEffect(() => {
    // Polled rather than fetched once: an admin leaves this tab open, and a pause that began
    // after they loaded the page is exactly the one worth seeing.
    const load = () => axios
      .get(`${API_BASE}/api/admin/ghost-creation-status`, { withCredentials: true })
      .then(res => setGhostStatus(res.data))
      .catch(() => {});   // never let a status probe break the panel
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { fetchPendingEdits(); }, []);
  /*
    Companies invented by a workplace rating.

    A rating for an employer the directory does not hold creates it rather than refusing - the one
    moment somebody is willing to contribute is the worst moment to say no - but it is held at
    pending_approval and shows up here instead of going live.
  */
  const [pendingCompanies, setPendingCompanies] = useState<any[]>([]);
  const fetchPendingCompanies = async () => {
    try {
      const res = await axios.get(`${API_BASE}/api/admin/companies/pending`, { withCredentials: true });
      setPendingCompanies(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch {
      toast.error("Failed to load companies awaiting review");
    }
  };
  const decideCompany = async (id: number, approve: boolean) => {
    try {
      await axios.post(`${API_BASE}/api/admin/companies/${id}/decision`,
        { approve }, { withCredentials: true });
      setPendingCompanies(prev => prev.filter(c => c.id !== id));
      toast.success(approve ? "Company added to the directory" : "Company rejected");
    } catch {
      toast.error("Could not save that decision");
    }
  };
  /*
    REPORTS FILED FROM THE REPORT BUTTON.

    They were written to the database from the day the button shipped and read by nothing but the
    duplicate check, so no admin had ever seen one. This tab is the read side; V114 added the
    resolution state that lets it drain.
  */
  const REPORT_REASON_LABELS: Record<string, string> = {
    incorrect_person:      "Wrong person",
    never_worked_here:     "Never worked there",
    duplicate_profile:     "Duplicate profile",
    incorrect_information: "Incorrect information",
    other:                 "Other",
  };
  const [reports, setReports] = useState<any[]>([]);
  const [reportStatus, setReportStatus] = useState<"open" | "resolved" | "dismissed">("open");
  const [reportOpenTotal, setReportOpenTotal] = useState(0);
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const fetchReports = async (status: "open" | "resolved" | "dismissed") => {
    try {
      const res = await axios.get(`${API_BASE}/api/admin/reports`,
        { params: { status }, withCredentials: true });
      setReports(Array.isArray(res.data?.data) ? res.data.data : []);
      // The badge counts OPEN reports whichever list is on screen, so switching to the resolved
      // view cannot make a waiting queue look empty.
      if (status === "open") setReportOpenTotal(res.data?.total ?? 0);
    } catch {
      toast.error("Failed to load reports");
    }
  };
  const decideReport = async (id: string, action: "resolved" | "dismissed") => {
    try {
      await axios.post(`${API_BASE}/api/admin/reports/${id}/resolve`,
        { action, note: reportNotes[id]?.trim() || null }, { withCredentials: true });
      setReports(prev => prev.filter(r => r.id !== id));
      setReportOpenTotal(prev => Math.max(prev - 1, 0));
      setReportNotes(prev => { const next = { ...prev }; delete next[id]; return next; });
      toast.success(action === "resolved" ? "Report marked resolved" : "Report dismissed");
    } catch (err: any) {
      // 409 means somebody else decided it first, which is information rather than a failure.
      if (err?.response?.status === 409) {
        toast.info("Another admin already decided that report");
        fetchReports(reportStatus);
      } else {
        toast.error("Could not save that decision");
      }
    }
  };
  useEffect(() => { if (activeTab === "pending-companies") fetchPendingCompanies(); }, [activeTab]);
  useEffect(() => { if (activeTab === "reports") fetchReports(reportStatus); }, [activeTab, reportStatus]);
  /*
    THE BADGE ON ARRIVAL, not on first visit.

    A queue nobody opens is the same as no queue: the reports sit unread and invisible either way,
    and these ones had been invisible since the Report button shipped. The count is what makes the
    work findable, so it is fetched once on mount with limit=1 - the total is all this needs.

    A failure is swallowed on purpose. The tab itself still loads and still works; only the badge
    is missing, and a toast about it on every admin page load would be noise.
  */
  useEffect(() => {
    axios.get(`${API_BASE}/api/admin/reports`,
      { params: { status: "open", limit: 1 }, withCredentials: true })
      .then(res => setReportOpenTotal(res.data?.total ?? 0))
      .catch(() => {});
  }, []);

  const fetchCapturedDrafts = async () => {
    setCapturedDraftsLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/api/admin/captured-drafts`);
      setCapturedDrafts(Array.isArray(res.data.data) ? res.data.data : []);
    } catch {
      toast.error("Failed to load captured drafts.");
    } finally {
      setCapturedDraftsLoading(false);
    }
  };

  const markDraftReviewed = async (id: number) => {
    try {
      await axios.post(`${API_BASE}/api/admin/captured-drafts/${id}/reviewed`);
      setCapturedDrafts(prev => prev.filter(d => d.id !== id));
      toast.success("Marked as reviewed.");
    } catch {
      toast.error("Could not mark that draft as reviewed.");
    }
  };

  /*
    Publishing one.

    The server's message is shown verbatim on a refusal, because it is the only thing that says
    WHY: either the draft is missing an answer, named in the words its author would have seen, or
    somebody else already dealt with it. A generic "could not publish" would leave a button that
    does not work and no way to find out what is wrong with the draft.
  */
  const publishDraft = async (id: number) => {
    try {
      const res = await axios.post(`${API_BASE}/api/admin/captured-drafts/${id}/publish`);
      setCapturedDrafts(prev => prev.filter(d => d.id !== id));
      // A captured form just became a real, public rating.
      refreshSiteStats();
      toast.success(res.data?.kind === "interview"
        ? "Published as an anonymous interview experience."
        : "Published as an anonymous workplace rating.");
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Could not publish that draft.");
    }
  };

  useEffect(() => { if (activeTab === "captured-drafts") fetchCapturedDrafts(); }, [activeTab]);
  useEffect(() => { if (activeTab === "live-profiles") fetchGhostManagers(); }, [activeTab]);
  useEffect(() => { if (activeTab === "bans") fetchBanData(); }, [activeTab]);
  useEffect(() => { if (activeTab === "job-titles") fetchUnlistedTitles(); }, [activeTab]);
  useEffect(() => {
    if (activeTab !== "ai-suggestions") return;
    setAiSuggestionsLoading(true);
    axios.get(`${API_BASE}/api/admin/merge-suggestions`)
      .then(r => { setAiSuggestions(r.data.data ?? []); setAiSuggestionsTotal(r.data.total ?? 0); })
      .catch(() => {})
      .finally(() => setAiSuggestionsLoading(false));
  }, [activeTab]);
  /*
    READ ON DEMAND, NOT ONCE ON MOUNT.

    REPORTED: "I approved a draft manager addition and rating, but the opinions shared counter did
    not go up and I don't think user submitted went up either."

    Both numbers were right in the database. This was a useEffect with an empty dependency array,
    so it ran exactly once, when the panel mounted, and nothing re-read it afterwards. Approving
    dropped the row from the pending list and raised a toast, and every tile kept the figure it had
    been rendered with until somebody reloaded the page by hand.

    That BOTH counters were wrong together is what names the cause. User Submitted counts managers
    and Opinions Shared counts reviews joined to them: two different queries, which a data fault
    would have to break identically. One request that is never sent again breaks every tile at
    once.

    So the read is a function, and every admin action that changes what the tiles count calls it.
  */
  const refreshSiteStats = useCallback(() => {
    axios.get(`${API_BASE}/api/stats`).then(r => {
      if (r.data && typeof r.data === "object" && "realManagers" in r.data) setStats(r.data);
    }).catch(() => {});
    axios.get(`${API_BASE}/api/admin/country-stats`).then(r => {
      if (r.data?.managers && r.data?.reviews) setCountryStats(r.data);
    }).catch(() => {});
  }, []);
  useEffect(() => { refreshSiteStats(); }, [refreshSiteStats]);

  /*
    What approving this manager would do to its slug, asked before approving.

    Pending managers hold a slug in the reserved "-pending" namespace so they cannot occupy the
    name a published manager would use - a half-typed draft taking "sourabh-setia" is why a real
    manager ended up on "sourabh-setia-lumenwerx". Approval moves the row onto the clean name.

    When somebody published already holds that name it is a decision, not a collision: the same
    person entered twice, or two people who share a name. So we ask first and show who holds it,
    rather than letting the database pick.
  */
  const [slugConflict, setSlugConflict] = useState<{
    managerId: string;
    cleanSlug: string;
    suggestedSlug?: string;
    heldBy?: { id: number; name: string; company: string; title?: string | null;
               slug?: string; reviewsCount?: number };
    /** The job on the row being approved, so the dialog can show both roles side by side. */
    submission?: { name?: string; title?: string | null; company?: string | null };
    /** True when the names merely LOOK alike rather than competing for the same slug. */
    nameClash?: boolean;
  } | null>(null);

  const approveWithSlug = async (managerId: string, slug?: string) => {
    try {
      await axios.post(`${API_BASE}/api/admin/pending-managers/${managerId}/approve`,
        slug ? { slug } : {});
      setPendingManagers((prev) => prev.filter((m) => String(m.id) !== String(managerId)));
      // A manager just became live, and so did every rating submitted with it.
      refreshSiteStats();
      toast.success(slug ? `Manager approved as /${slug}` : "Manager approved and is now live.");
    } catch {
      toast.error("Failed to approve manager.");
    }
    setSlugConflict(null);
    setConfirmAction(null);
    setRejectReason(""); setRejectCategory("");
  };

  const handleApproveManager = async (managerId: string) => {
    let preview: any = null;
    try {
      const res = await axios.get(
        `${API_BASE}/api/admin/pending-managers/${managerId}/slug-preview`);
      preview = res.data;
    } catch {
      // The preview is advisory. If it fails, approve as before rather than blocking the queue.
    }

    // Either signal is worth stopping for: the slug is taken, OR somebody who looks like the same
    // person is already live. The second is the one the slug check cannot see - "Emma D" against
    // a live "Emma Davis" does not collide, and approving it forks the person in two.
    const looksLike = Array.isArray(preview?.looksLike) ? preview.looksLike : [];
    if (preview && (preview.available === false || looksLike.length > 0)) {
      setConfirmAction(null);
      const pendingRow = pendingManagers.find((m) => String(m.id) === String(managerId));
      setSlugConflict({
        managerId,
        cleanSlug: preview.cleanSlug,
        suggestedSlug: preview.suggestedSlug,
        heldBy: preview.heldBy ?? looksLike[0],
        nameClash: preview.available !== false,
        /* What this submission says the job is. The dialog asks "same person?", and the roles are
           the evidence for that answer, so both have to be on it. */
        submission: pendingRow
          ? { name: pendingRow.name, title: pendingRow.title, company: pendingRow.company }
          : undefined,
      });
      return;
    }
    await approveWithSlug(managerId);
  };

  const handleRejectManager = async (managerId: string) => {
    try {
      const { data } = await axios.post(`${API_BASE}/api/admin/pending-managers/${managerId}/reject`, {
        reason: rejectReason.trim() || undefined,
        category: rejectCategory || undefined,
      });
      setPendingManagers((prev) => prev.filter((m) => String(m.id) !== String(managerId)));
      /*
        Rejecting a ghost takes a live row out of the counted set, so the tiles move here too.
        A rejected PENDING row was never counted and this is simply a no-op for it, which is
        cheaper than working out which case it was.
      */
      refreshSiteStats();
      /*
        Read back from the server rather than worked out from the category. "Junk" on a
        search-created ghost penalises nobody, because the person typed into a search box and was
        never notified - so inferring it here would tell the moderator they had docked somebody
        when they had not.
      */
      toast.success("Manager rejected.", {
        description: data?.confidencePenalty
          ? "The submitter's confidence was lowered."
          : "The submitter's confidence was not affected.",
      });
    } catch {
      toast.error("Failed to reject manager.");
    }
    setConfirmAction(null);
    setRejectReason(""); setRejectCategory("");
  };

  const handleEditManager = async (managerId: number) => {
    // A location-only correction is a real edit, so it must not be refused as "nothing to save".
    if (!editingName.trim() && !editingTitle.trim() && !editingCompany.name.trim()
        && !editingLocation.precision) return;
    setEditSaving(true);
    try {
      await axios.put(`${API_BASE}/api/admin/managers/${managerId}`, {
        name: editingName.trim() || undefined,
        title: editingTitle.trim() || undefined,
        ...(await editingCompany.payload()),
        /*
          The whole location, and "" rather than omitted for a part that was cleared: the backend
          leaves a null column alone, so an admin removing a wrong city has to be able to say so.
          A negative companyLocationId means "no longer at a specific building".
        */
        ...(editingLocation.precision ? {
          country: editingLocation.country || "",
          state:   editingLocation.state   || "",
          city:    editingLocation.city    || "",
          companyLocationId: editingLocation.companyLocationId ?? -1,
        } : {}),
      });
      /*
        Re-read the list rather than rebuilding the row from the response.

        This used to patch local state with `res.data.name ?? m.name` for each field, so any field
        the response did not carry silently kept its old value - the save succeeded, the toast said
        so, and the row still showed what it showed before. Reconstructing a row from a write's
        response means every field is one missing key away from looking broken.

        This page holds its data in useState rather than react-query, so nothing else invalidates
        it. One request after an edit is cheap and always right.
      */
      await fetchPendingManagers();
      queryClient.invalidateQueries({ queryKey: ["company-profile-slug"] });
      queryClient.invalidateQueries({ queryKey: ["company-listing"] });
      toast.success("Manager updated.");
      setEditingManagerId(null);
    } catch {
      toast.error("Failed to update manager.");
    } finally {
      setEditSaving(false);
    }
  };

  /**
   * The same pencil, the same form, on a candidate.
   *
   * Asked for after the queues were merged: "I can also NO LONGER EDIT THIS", and "in the
   * consolidated view I should still be able to edit the title, company, first and last name and
   * country just like I do today". The editor is the one above, unchanged; only where the save
   * goes differs, because a candidate is not a manager row and has no manager endpoint.
   *
   * The city is deliberately not sent. A candidate carries country and state only, which is what
   * a search observation bears, and inventing a third field here would put a value on the card
   * that no search ever contained.
   */
  const handleEditCandidate = async (candidateId: number, revision: number) => {
    if (!editingName.trim() && !editingTitle.trim() && !editingCompany.name.trim()
        && !editingLocation.precision) return;
    setEditSaving(true);
    try {
      await axios.post(`${API_BASE}/api/admin/discovery/candidates/${candidateId}/correct`, {
        revision,
        name:    editingName.trim()    || undefined,
        title:   editingTitle.trim()   || undefined,
        company: editingCompany.name.trim() || undefined,
        ...(editingLocation.precision ? {
          country: editingLocation.country || "",
          state:   editingLocation.state   || "",
        } : {}),
      });
      await discovery.reload();
      toast.success("Updated.");
      setEditingManagerId(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? err?.response?.data?.message
                  ?? "Failed to update.");
    } finally {
      setEditSaving(false);
    }
  };

  const handleApprove = async (editId: string) => {
    try {
      // Corrections only when there are some. An empty body would be indistinguishable from
      // "approve exactly what was asked for", which is what no body already means.
      const fix = { ...(editFix[editId] ?? {}) } as Record<string, unknown>;
      // Resolved companies travel keyed by position, which is how approveCareerEdit reads them.
      const chosen = changeSetCompanies[editId];
      if (chosen) {
        const positions: Record<string, { companyId: number }> = {};
        Object.entries(chosen).forEach(([positionId, choice]) => {
          if (choice.companyId != null) positions[positionId] = { companyId: choice.companyId };
        });
        if (Object.keys(positions).length > 0) fix.positions = positions;
      }
      await axios.post(
        `${API_BASE}/api/admin/pending-edits/${editId}/approve`,
        Object.keys(fix).length > 0 ? fix : undefined,
      );
      setPendingEdits((prev) => prev.filter((e) => e.id !== editId));
      setEditFix((prev) => { const next = { ...prev }; delete next[editId]; return next; });
      setEditFixOpen(null);
      toast.success("Edit approved and applied.");
    } catch (err: any) {
      /*
        THE SERVER'S REASON, not a generic failure. The refusal when a request names no company
        is actionable - choose one and approve again - and a bare "Failed to approve edit" threw
        that away, so the queue looked broken rather than waiting on one decision.
      */
      toast.error(err?.response?.data?.message ?? "Failed to approve edit.");
    }
    setConfirmAction(null);
  };

  const handleReject = async (editId: string) => {
    try {
      await axios.post(`${API_BASE}/api/admin/pending-edits/${editId}/reject`);
      setPendingEdits((prev) => prev.filter((e) => e.id !== editId));
      toast.success("Edit rejected.");
    } catch {
      toast.error("Failed to reject edit.");
    }
    setConfirmAction(null);
  };

  const handleBanUser = async () => {
    if (!selectedUserId || !banReason.trim()) return;
    setIsBanning(true);
    try {
      await axios.post(`${API_BASE}/api/admin/users/${selectedUserId}/ban`, { reason: banReason.trim() });
      toast.success("User banned.");
      setSelectedUserId("");
      setBanReason("");
      fetchBanData();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Failed to ban user.");
    } finally {
      setIsBanning(false);
      setConfirmAction(null);
    }
  };

  const handleUnbanUser = async (userId: string) => {
    try {
      await axios.delete(`${API_BASE}/api/admin/users/${userId}/ban`);
      setBannedUsers((prev) => prev.filter((b) => b.userId !== userId));
      setAllUsers((prev) => prev.map((u) => u.id === userId ? { ...u, isBanned: false } : u));
      toast.success("User unbanned.");
    } catch {
      toast.error("Failed to unban user.");
    }
    setConfirmAction(null);
  };

  /**
   * Merge a pending manager into the live profile it duplicates, from the queue.
   *
   * <p>The SURVIVOR is the live row and the pending row is absorbed, never the other way round:
   * the live one carries the ratings, the slug people reach it by, and whatever history it has.
   *
   * <p>Nothing is thrown away. The merge moves the absorbed row's ratings onto the survivor and
   * marks it rejected with `merged_into` set, which matters because a pending manager somebody
   * ADDED carries their rating, held until approval. Rejecting such a row outright would destroy
   * a real contribution; merging keeps it and attaches it to the right person.
   */
  /**
   * The queue card's merge, which now opens the arrangement instead of merging.
   *
   * <p>Kept as the same press on the same button: the confirm strip on the row is still what says
   * "yes, these are one person", and the arrangement is the step after it, where the roles are
   * placed. Two questions, in the order they are actually decided.
   */
  const handleInlineMerge = async () => {
    if (!inlineMerge) return;
    await openArrangement(inlineMerge.keepId, inlineMerge.keepName,
                          inlineMerge.pendingId, inlineMerge.pendingName);
  };

  const handleMergeSearch = async (query: string) => {
    setMergeSearch(query);
    if (query.trim().length < 2) { setMergeResults([]); return; }
    setMergeSearching(true);
    try {
      const res = await axios.get(`${API_BASE}/api/managers/similar`, { params: { name: query.trim() } });
      setMergeResults(res.data?.data ?? []);
    } catch {
      setMergeResults([]);
    } finally {
      setMergeSearching(false);
    }
  };

  /**
   * The merge tab's merge, which now opens the arrangement instead of merging.
   *
   * <p>What happened to the RATINGS is still reported, by confirmArrangement, and still matters: a
   * rating cannot always come across, because one person cannot hold two ratings of the same role
   * on one manager. When both profiles carry their rating of the same job only one can live on the
   * survivor; the other is set aside, soft-deleted on the merged-away row rather than destroyed,
   * and an admin who is not told that has just watched a rating vanish.
   */
  const handleMerge = async () => {
    if (!keepManager || !mergeManager) return;
    setConfirmAction(null);
    await openArrangement(keepManager.id, keepManager.name, mergeManager.id, mergeManager.name);
  };

  const handleCoMergeSearch = async (query: string) => {
    setCoMergeSearch(query);
    if (query.trim().length < 2) { setCoMergeResults([]); return; }
    setCoMergeSearching(true);
    try {
      const res = await axios.get(`${API_BASE}/api/admin/companies`);
      const all: any[] = res.data?.data ?? [];
      const q = query.trim().toLowerCase();
      /*
        Ranked, not merely filtered. A plain `includes` plus the first eight of an alphabetical
        list answered "TD" with Academy Sports + Outdoors and three companies ending in Ltd,
        because each contains the letters "td", and put the company actually called TD below the
        cut where no further typing could reach it. See client/lib/companyMatch.ts.
      */
      setCoMergeResults(rankCompanyMatches(all, q, 8));
    } catch {
      setCoMergeResults([]);
    } finally {
      setCoMergeSearching(false);
    }
  };

  const handleParentSearch = async (query: string, which: "child" | "owner") => {
    if (which === "child") { setParentChildSearch(query); setParentChild(null); }
    else                   { setParentOwnerSearch(query); setParentOwner(null); }
    if (query.trim().length < 2) {
      which === "child" ? setParentChildResults([]) : setParentOwnerResults([]);
      return;
    }
    try {
      const res = await axios.get(`${API_BASE}/api/admin/companies`);
      const all: any[] = res.data?.data ?? [];
      const q = query.trim().toLowerCase();
      // The same ranking the merge picker above uses, for the same reason.
      const hits = rankCompanyMatches(all, q, 6);
      which === "child" ? setParentChildResults(hits) : setParentOwnerResults(hits);
    } catch {
      which === "child" ? setParentChildResults([]) : setParentOwnerResults([]);
    }
  };

  const handleSetCompanyParent = async () => {
    if (!parentChild || !parentOwner) return;
    setParentSaving(true);
    try {
      await axios.put(`${API_BASE}/api/admin/companies/${parentChild.id}/parent`, { parentId: parentOwner.id });
      toast.success(`"${parentChild.name}" is now part of "${parentOwner.name}".`);
      queryClient.invalidateQueries({ queryKey: ["company-profile-slug"] });
    } catch (err: any) {
      // The server rejects loops in the ownership chain; show its reason rather than a generic
      // failure, because "that would create a loop" is something the admin can act on.
      toast.error(err?.response?.data?.message ?? err?.response?.data?.error ?? "Could not link the companies.");
    } finally {
      setParentSaving(false);
    }
  };

  const handleRemoveCompanyParent = async () => {
    if (!parentChild) return;
    setParentSaving(true);
    try {
      await axios.delete(`${API_BASE}/api/admin/companies/${parentChild.id}/parent`);
      toast.success(`"${parentChild.name}" is no longer part of another company.`);
      queryClient.invalidateQueries({ queryKey: ["company-profile-slug"] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? "Could not detach the company.");
    } finally {
      setParentSaving(false);
    }
  };

  const handleMergeCompanies = async () => {
    if (!coKeep || !coMerge) return;
    setCoMerging(true);
    try {
      await axios.post(`${API_BASE}/api/admin/companies/${coKeep.id}/merge/${coMerge.id}`);
      toast.success(`Merged "${coMerge.name}" into "${coKeep.name}".`);
      setCoKeep(null);
      setCoMerge(null);
      setCoMergeSearch("");
      setCoMergeResults([]);
      queryClient.invalidateQueries({ queryKey: ["company-profile-slug"] });
      queryClient.invalidateQueries({ queryKey: ["company-listing"] });
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Merge failed.");
    } finally {
      setCoMerging(false);
      setConfirmAction(null);
    }
  };

  const availableUsersForBan = allUsers.filter((u) => !u.isBanned);

  return (
    <Layout>
      <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-accent/5 py-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">

          {/* Header */}
          <div className="mb-8 flex items-center gap-3">
            <Shield size={32} className="text-blue-600" />
            <div>
              <h1 className="text-3xl font-bold text-foreground">Admin Panel</h1>
              <p className="text-muted-foreground">Review pending managers, edit requests, and user bans</p>
            </div>
          </div>

          {ghostStatus && (ghostStatus.paused || ghostStatus.lastDay > 0) && (
            <div className={`mb-6 rounded-xl border p-4 ${
              ghostStatus.paused
                ? "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/30"
                : "border-border bg-card"
            }`}>
              <div className="flex items-start gap-3">
                <Shield size={18} className={ghostStatus.paused ? "mt-0.5 text-red-600" : "mt-0.5 text-muted-foreground"} />
                <div className="min-w-0">
                  <p className={`text-sm font-semibold ${ghostStatus.paused ? "text-red-700 dark:text-red-400" : "text-foreground"}`}>
                    {ghostStatus.paused
                      ? `Automatic manager creation is PAUSED (${ghostStatus.trippedBy} ceiling reached)`
                      : "Automatic manager creation is active"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {ghostStatus.lastHour} in the last hour (limit {ghostStatus.maxPerHour}) ·{" "}
                    {ghostStatus.lastDay} in the last 24h (limit {ghostStatus.maxPerDay})
                  </p>
                  {ghostStatus.paused && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Searches are still recorded — they are going to the pending queue below instead
                      of publishing. Nobody is seeing an error. This clears itself as older
                      creations age out of the window.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Site stats */}
          <div className="mb-6 grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-xl border border-border bg-card p-4 text-center">
              <p className="text-2xl font-semibold" data-testid="stat-user-submitted">{stats?.realManagers?.toLocaleString() ?? "-"}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Added by People</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 text-center">
              <p className="text-2xl font-semibold" data-testid="stat-opinions-shared">{stats?.realReviews?.toLocaleString() ?? "-"}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Opinions Shared</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 text-center">
              <p className="text-2xl font-semibold">{stats?.weightedOpinions?.toLocaleString() ?? "-"}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Weighted Opinions</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 text-center">
              <p className="text-2xl font-semibold">{stats?.scrapedManagers?.toLocaleString() ?? "-"}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Scraped Profiles</p>
            </div>
            {/*
              Workplace ratings, in the slot the seeded-profile countdown used to hold.

              The amber "Ready to retire" treatment went with it: that warning was specific to the
              seed pool running low, and it means nothing about a rating count. seededManagers is
              still returned by the API for anything else that reads it.
            */}
            <div className="rounded-xl border border-border bg-card p-4 text-center">
              <p className="text-2xl font-semibold">{stats?.companyReviews?.toLocaleString() ?? "-"}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Company Reviews</p>
            </div>
          </div>

          {/* Country breakdowns */}
          {countryStats && (
            <div className="mb-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-sm font-semibold mb-3">Managers by Country</p>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground border-b border-border">
                      <th className="pb-1.5 font-medium">Country</th>
                      <th className="pb-1.5 font-medium text-right">Managers</th>
                    </tr>
                  </thead>
                  <tbody>
                    {countryStats.managers.map(row => (
                      <tr key={row.country} className="border-b border-border/50 last:border-0">
                        <td className="py-1.5">{row.country}</td>
                        <td className="py-1.5 text-right font-medium">{row.count.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-sm font-semibold mb-3">Ratings by Country</p>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground border-b border-border">
                      <th className="pb-1.5 font-medium">Country</th>
                      <th className="pb-1.5 font-medium text-right">Ratings</th>
                    </tr>
                  </thead>
                  <tbody>
                    {countryStats.reviews.map(row => (
                      <tr key={row.country} className="border-b border-border/50 last:border-0">
                        <td className="py-1.5">{row.country}</td>
                        <td className="py-1.5 text-right font-medium">{row.count.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className="mb-6 flex gap-2 border-b border-border overflow-x-auto">
            <button
              onClick={() => setActiveTab("pending-managers")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "pending-managers"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Pending Managers
              {pendingManagers.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {pendingManagers.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("live-profiles")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "live-profiles"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Live Profiles
              {ghostManagers.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-emerald-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {ghostManagers.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("captured-drafts")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "captured-drafts"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Unfinished Forms
              {capturedDrafts.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-sky-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {capturedDrafts.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("pending-companies")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "pending-companies"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              New Companies
              {pendingCompanies.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {pendingCompanies.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("reports")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "reports"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Reports
              {reportOpenTotal > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {reportOpenTotal}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("approvals")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "approvals"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Edit Requests
              {pendingEdits.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {pendingEdits.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("bans")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "bans"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Banned Users
              {bannedUsers.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                  {bannedUsers.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("merge")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "merge"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Merge Duplicates
            </button>
            <button
              onClick={() => setActiveTab("companies")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "companies"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Companies
            </button>
            <button
              onClick={() => setActiveTab("job-titles")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "job-titles"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Job Titles
              {unlistedTitles.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-blue-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {unlistedTitles.length}
                </span>
              )}
            </button>
            {/*
              DISCOVERY, beside the AI tab rather than inside Pending Managers.

              It is a different question. Pending Managers is "what did somebody submit"; this is
              "who have visitors been looking for, and which of those does a person actually have
              to decide about". Mixing them is the thing the three lists in here exist to undo.
            */}
            <button
              onClick={() => setActiveTab("ai-suggestions")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "ai-suggestions"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              AI Suggestions
              {aiSuggestionsTotal > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-blue-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {aiSuggestionsTotal}
                </span>
              )}
            </button>
            {/*
              Rev 268 phase 4C: the queues the role-aware contribution flow creates.

              In the existing tab bar rather than a separate admin app, because a moderator should
              not have to know which screen a held rating belongs to. The counts come from the
              server on every load: a cached queue count is how two moderators end up working the
              same row.
            */}
            <button
              onClick={() => setActiveTab("proposed-employments")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "proposed-employments"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Proposed Jobs
              {!!moderationSummary?.pendingEmployments && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {moderationSummary.pendingEmployments}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("role-conflicts")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "role-conflicts"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Conflicts
              {!!moderationSummary?.openConflicts && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {moderationSummary.openConflicts}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("held-ratings")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "held-ratings"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Held Ratings
              {!!moderationSummary?.heldRatings && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {moderationSummary.heldRatings}
                </span>
              )}
            </button>
            {/*
              GROWTH IS A TAB, NOT A HEADER BLOCK.

              The tiles and the country tables above are always rendered, so everything added there
              is fetched on every admin visit whether or not anybody looks at it. This panel asks
              four queries and is read occasionally, so it loads when it is opened, like every
              other tab on this page.
            */}
            <button
              onClick={() => setActiveTab("growth")}
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "growth"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Growth
            </button>
            {/*
              ANALYTICS READINESS IS A TAB FOR THE SAME REASON GROWTH IS.

              It asks several aggregate queries over the whole rating corpus, and it is read
              occasionally rather than on every admin visit. Loading it with the page would spend
              that work on everybody who came here to approve one manager.
            */}
            <button
              onClick={() => setActiveTab("analytics-readiness")}
              data-testid="tab-analytics-readiness"
              className={`whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === "analytics-readiness"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Analytics Readiness
            </button>
          </div>

          {/* ── Growth Tab ── */}
          {activeTab === "growth" && <GrowthChart />}

          {/* ── Analytics Readiness Tab ── */}
          {activeTab === "analytics-readiness" && <AnalyticsReadiness />}

          {/* ── Proposed Jobs Tab (Rev 268 phase 4C) ── */}
          {activeTab === "proposed-employments" && (
            <div>
              <div className="mb-4">
                <h2 className="text-lg font-semibold">Proposed employment</h2>
                {!!moderationSummary?.oldestEmploymentAt && (
                  <p className="text-sm text-muted-foreground">
                    Oldest has waited {waitingFor(moderationSummary.oldestEmploymentAt)}.
                  </p>
                )}
              </div>
              <ProposedEmploymentsQueue onChanged={reloadModerationSummary} />
            </div>
          )}

          {/* ── Conflicts Tab (Rev 268 phase 4C) ── */}
          {activeTab === "role-conflicts" && (
            <div>
              <div className="mb-4">
                <h2 className="text-lg font-semibold">Employment conflicts</h2>
                {!!moderationSummary && (
                  <p className="text-sm text-muted-foreground">
                    {moderationSummary.openBlockingConflicts} of {moderationSummary.openConflicts} hold
                    a rating back
                    {moderationSummary.oldestConflictAt
                      ? `. Oldest has waited ${waitingFor(moderationSummary.oldestConflictAt)}.`
                      : "."}
                  </p>
                )}
              </div>
              <ConflictsQueue onChanged={reloadModerationSummary} />
            </div>
          )}

          {/* ── Held Ratings Tab (Rev 268 phase 4C) ── */}
          {activeTab === "held-ratings" && (
            <div>
              <div className="mb-4">
                <h2 className="text-lg font-semibold">Held ratings</h2>
                {!!moderationSummary?.oldestHeldRatingAt && (
                  <p className="text-sm text-muted-foreground">
                    Oldest has waited {waitingFor(moderationSummary.oldestHeldRatingAt)}.
                  </p>
                )}
              </div>
              <HeldRatingsQueue onChanged={reloadModerationSummary} />
            </div>
          )}

          {/* ── Pending Managers Tab ── */}
          {activeTab === "pending-managers" && (
            <div className="space-y-4">
              {/*
                ONE QUEUE. Submitted profiles and people reconstructed from searches, interleaved,
                in one list, in one card style, because they are one decision: does this person get
                a profile.

                The discovery panel used to sit above this list with its own three tabs, its own
                tiles and its own look. That was the complaint, and it was a fair one.
              */}
              <section data-testid="admin-queue-pending" className="space-y-4">
                <h2 className="text-base font-semibold text-foreground">
                  Needs your review
                </h2>
                {/*
                  NO COUNTERS ABOVE THE LIST. There was a strip reading "From searches, needing
                  you: 3 / 11 still being worked out / escalation 0", and the objection to it was
                  exact: the first number is the length of the list directly beneath it, the
                  second counts a queue removed for having no action on it, and the third is a
                  developer's measure of the pipeline rather than anything an operator decides
                  about. The toggle stays: pausing the AI is a thing you do.
                */}
                {discovery.configured && <AiProcessingToggle />}
              {pendingManagersLoading ? (
                <p className="text-muted-foreground text-sm">Loading...</p>
              ) : queueItems.length === 0 ? (
                <div className="rounded-2xl border border-border bg-background p-8 text-center">
                  <CheckCircle size={32} className="mx-auto mb-3 text-accent" />
                  {/*
                    THE ORIGINAL WORDING, restored. The list now holds consolidated candidates as
                    well as submissions, so this sentence is narrower than what it describes, and
                    something like "nothing is waiting on you" would be truer. Copy is not changed
                    without being asked for, so this stays as it was and the inaccuracy is
                    reported rather than fixed in passing.
                  */}
                  <p className="text-muted-foreground">No pending manager submissions at this time.</p>
                </div>
              ) : (
                queueItems.map((item) => {
                  /*
                    ONE CARD, BOTH KINDS. Asked for in capitals, twice: "these should appear as the
                    SAME STYLE as the already EXISTING PENDING MANAGERS", and then "KEEP THIS PART
                    THE SAME BUT AS A CONSOLIDATED VIEW: I SHOULD STILL BE ABLE TO EDIT AND IT
                    SHOULD STILL LOOK THE SAME".

                    A lookalike card was written first and was wrong for exactly the reason section
                    46 of the operating rules gives: a second implementation of a control that asks
                    the same question drifts from the first and loses whatever the first had - here
                    the pencil, the new-title chip, the location line and the whole edit form.

                    So a candidate is adapted into the shape this card already consumes, and the
                    card is rendered once. Only the things that genuinely differ branch: where it
                    came from, whether ratings can exist for it yet, and what the buttons do.
                  */
                  const isCandidate = item.kind === "candidate";
                  const raw = isCandidate ? item.candidate : item.manager;
                  const manager: any = isCandidate ? {
                    id: raw.id,
                    name:    raw.fields?.name?.value ?? "",
                    title:   raw.fields?.title?.value ?? "",
                    company: raw.fields?.company?.value ?? "",
                    country: raw.fields?.country?.value ?? null,
                    state:   raw.fields?.state?.value ?? null,
                    city: null,
                    createdAt: raw.createdAt,
                    submittedBy: null,
                    reviews: [],
                    duplicateCandidates: raw.duplicateCandidates ?? [],
                    isAutoCreated: false,
                  } : raw;
                  const editKey = isCandidate ? `candidate-${raw.id}` : String(raw.id);
                  return (
                  <div key={editKey} data-testid={isCandidate ? "queue-card-candidate" : "queue-card-submission"} className="rounded-2xl border border-border bg-background p-6 shadow-sm">
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div className="min-w-0 flex-1">
                        {editingManagerId === editKey ? (
                          <div className="space-y-2">
                            <input
                              value={editingName}
                              onChange={e => setEditingName(e.target.value)}
                              placeholder="Manager name"
                              className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            <RoleAutocomplete
                              value={editingTitle}
                              onChange={(v) => setEditingTitle(v)}
                              placeholder="Job title"
                              maxLength={100}
                              className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            {/*
                              The same control every contribution form uses, not an admin-only
                              lookalike - the identical reason the LocationField below says so.

                              This was a bare CompanyAutocomplete, so the one place an
                              administrator corrects a company was the only place in the product
                              that showed no logo: no card, no mark, just a text box. CompanyField
                              exists precisely because this shape had been hand-rolled on five
                              forms and each had to be fixed separately; this was the sixth.

                              The stored logo travels with the NAME it belongs to, never with the
                              live text: passing the current value as logoUrlFor would defeat
                              CompanyField's own staleness check, which is what once put Google's
                              mark beside the word "Facebook". Once a suggestion is picked here,
                              CompanyField's own memory of that pick takes over.
                            */}
                            <CompanyField
                              {...editingCompany.bind}
                              logoUrl={editingCompanyLogo?.url}
                              logoUrlFor={editingCompanyLogo?.forName}
                              label={null}
                              required={false}
                              placeholder="Company"
                              inputClassName="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            {/* The same control every contribution form uses, not an admin-only lookalike. */}
                            <LocationField
                              value={editingLocation}
                              onChange={setEditingLocation}
                              companyId={editingCompany.id}
                              companyName={editingCompany.name}
                              editing={editingLocationOpen}
                              onEditStart={() => setEditingLocationOpen(true)}
                              onEditDone={() => setEditingLocationOpen(false)}
                              id={`admin-location-${manager.id}`}
                            />
                            <div className="flex gap-2 pt-1">
                              <button
                                onClick={() => (isCandidate
                                  ? handleEditCandidate(raw.id, raw.revision)
                                  : handleEditManager(manager.id))}
                                disabled={editSaving || (!editingName.trim() && !editingTitle.trim() && !editingCompany.name.trim() && !editingLocation.precision)}
                                className="rounded-lg bg-[#2e0562] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2e0562]/90 disabled:opacity-50"
                              >
                                {editSaving ? "Saving…" : "Save"}
                              </button>
                              <button
                                onClick={() => setEditingManagerId(null)}
                                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent/10"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="flex items-center gap-2">
                              {/*
                                The employer's mark, through the one shared chain. The projection
                                behind this queue now selects the company's own logo_url and
                                prefers it over the manager row's snapshot, which is what fixed
                                the guessed-logo bug on public profiles; this is the admin side of
                                the same fact, so a moderator sees the mark the public will see.
                                Purely additive to the row: the queue's order is the server's.
                              */}
                              <CompanyLogoImg
                                company={manager.company}
                                logoUrl={(manager as any).companyLogoUrl ?? (manager as any).logoUrl ?? undefined}
                                from={manager}
                                sizeClass="h-7 w-7"
                                eager
                              />
                              <h3 className="text-lg font-bold text-foreground">{manager.name}</h3>
                              <button
                                onClick={() => beginEditingManager(manager, isCandidate)}
                                aria-label="Edit manager"
                                className="rounded p-0.5 text-muted-foreground hover:text-foreground hover:bg-accent/20 transition-colors"
                              >
                                <Pencil size={14} />
                              </button>
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {manager.title} at {manager.company}
                            </p>
                            {/*
                              ON ITS OWN LINE, not inside the sentence above.

                              It sat after {manager.company} and read "Driver / Operator at City of
                              CalgaryNew title · add to list" - and where a submission has no
                              company, "Salesman at New title · add to list", as though the
                              employer were called that. A control is not a noun in a sentence.
                            */}
                            {/*
                              THE SPELLING THIS PRODUCT ALREADY USES, offered BEFORE the button
                              that adds a new one.

                              "New title · add to list" below is how "Manger" became a curated
                              entry: it was the only thing a card offered for a title the
                              catalogue did not hold, so an admin looking at a misspelling was
                              invited to bless it. Naming the nearest known title first turns the
                              common case - a variant of a job the product already has - into one
                              click onto the existing spelling.

                              The score decides nothing on its own and is not shown. "Chief
                              Executive" scores 0.72 against "Executive Chef", so this is a
                              prompt to look, never a verdict.
                            */}
                            {(() => {
                              const suggestion = titleSuggestions[manager.title];
                              if (!suggestion || !manager.title) return null;
                              return (
                                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1"
                                     data-testid="title-suggestion">
                                  <span className="text-xs text-muted-foreground">
                                    Closest title already in use:{" "}
                                    <span className="font-medium text-foreground"
                                          data-testid="title-suggestion-value">
                                      {suggestion.title}
                                    </span>
                                    {suggestion.usageCount > 0 && (
                                      <> · on {suggestion.usageCount} {suggestion.usageCount === 1 ? "record" : "records"}</>
                                    )}
                                    {suggestion.curated && <> · from the title list</>}
                                  </span>
                                  <button
                                    type="button"
                                    data-testid="title-suggestion-apply"
                                    onClick={() => beginEditingManager(manager, isCandidate, suggestion.title)}
                                    className="inline-flex w-fit whitespace-nowrap rounded-full border border-border px-2 py-0.5 text-xs font-medium text-foreground hover:bg-accent/20 transition-colors"
                                  >
                                    Use this
                                  </button>
                                </div>
                              );
                            })()}
                            {(manager as any).titleUnlisted && manager.title && (
                              <button
                                type="button"
                                data-testid="promote-title"
                                onClick={() => handlePromoteTitle(manager.title)}
                                disabled={promotingTitle === manager.title}
                                title="This title is not in the suggestion list. Add it?"
                                className="mt-1 inline-flex w-fit whitespace-nowrap rounded-full border border-blue-300 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                              >
                                {promotingTitle === manager.title ? "Adding..." : "New title · add to list"}
                              </button>
                            )}
                            {/*
                              Shown before the approve button, not hidden behind the edit form.

                              An auto-created row carries the geography of whoever searched, which
                              is frequently a different person in a different city, and approving
                              it publishes that as fact. An admin cannot weigh that if the queue
                              never mentions it, so the provenance is named too.
                            */}
                            {(() => {
                              const shown = formatLocation(adminLocationOf(manager));
                              const inferred = manager.locationSource === "legacy_visitor_inferred";
                              if (!shown && !manager.locationStreet) {
                                return <p className="text-sm text-muted-foreground/70 mt-1">No location set</p>;
                              }
                              return (
                                <p className="text-sm text-muted-foreground mt-1">
                                  {manager.locationStreet ? `${manager.locationStreet}, ` : ""}{shown}
                                  {inferred && (
                                    <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                      from a visitor's IP, not typed
                                    </span>
                                  )}
                                </p>
                              );
                            })()}
                            {isCandidate ? (
                              /*
                                WHERE IT CAME FROM, in the position a submission names its
                                author, because that is the question both lines answer. Two
                                earlier wordings were rejected and both deserved it: "5 sittings"
                                uses a word nobody applies to a search, and "nobody submitted
                                this" leads with an absence instead of saying what the row is.
                              */
                              <p className="text-sm text-muted-foreground mt-1"
                                 data-testid="candidate-provenance">
                                Consolidated from{" "}
                                <span className="font-medium text-foreground">
                                  {raw.distinctSessions} search
                                  {raw.distinctSessions === 1 ? "" : "es"}
                                </span>
                              </p>
                            ) : (
                              <p className="text-sm text-muted-foreground mt-1">Submitted by: @{manager.submittedBy}</p>
                            )}
                            <p className="text-xs text-muted-foreground mt-1">
                              {new Date(manager.createdAt).toLocaleDateString()} at {new Date(manager.createdAt).toLocaleTimeString()}
                            </p>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        {/*
                          WHAT THIS ROW IS, NOT THAT IT IS WAITING.

                          The "Pending" pill said the one thing the whole list already says: every
                          card in it is waiting on a decision. Removing it costs nothing and leaves
                          room for the distinction that does matter, which is where the row came
                          from. Checked against the data before being written this way:
                          is_auto_created is (search_created_by_user_id IS NOT NULL OR submitted_by
                          IS NULL), so a submission is auto-created or deliberate and never both,
                          and a candidate is neither.

                          Rated is its own pill rather than implied by "deliberate". Adding a
                          manager normally leaves a rating, held until approval, but not always -
                          there are deliberate submissions in this queue carrying none - so
                          folding the two together would assert something false about those rows.
                        */}
                        {isCandidate ? (
                          <span className="flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
                            <Clock size={12} />
                            Consolidated
                          </span>
                        ) : manager.isAutoCreated ? (
                          <span className="rounded-full border border-blue-300 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                            auto-created
                          </span>
                        ) : (
                          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                            Deliberate
                          </span>
                        )}
                        {(manager.reviews?.length ?? 0) > 0 && (
                          <span className="flex items-center gap-1 rounded-full border border-fuchsia-300 bg-fuchsia-50 px-2 py-1 text-xs font-medium text-fuchsia-700"
                                data-testid="queue-pill-rated">
                            <Star size={12} />
                            Rated
                          </span>
                        )}
                      </div>
                    </div>

                    {/*
                      Reviews, the same block, the same way, whichever kind of row this is:
                      "if the manager has a rating, it should appear on the consolidated card the
                      same way it does on a pending manager card today."

                      A submission always shows the block, including when it is empty, because
                      "nobody has rated this yet" is itself part of the decision. A candidate shows
                      it only when there is something in it: a candidate is not a manager row, so
                      ratings reach it only through a manager it has been matched to, and an empty
                      block on every one of those cards would be noise rather than information.
                    */}
                    {(!isCandidate || (manager.reviews?.length ?? 0) > 0) && (
                    <div className="mb-4">
                      <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                        <MessageSquare size={14} />
                        Reviews
                      </p>
                      <div className="space-y-3">
                        {(manager.reviews?.length ?? 0) === 0 ? (
                          <p className="text-xs text-muted-foreground">No reviews yet.</p>
                        ) : (
                          manager.reviews.map((review: any) => (
                            <div
                              key={review.id}
                              className={`rounded-lg border p-3 space-y-1 ${
                                review.disposition === "held"
                                  ? "border-amber-300 bg-amber-50/60"
                                  : "border-border bg-muted/30"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-foreground">{review.author}</span>
                                <div className="flex items-center gap-0.5">
                                  {[1,2,3,4,5].map(i => (
                                    <Star key={i} size={11} className={i <= Math.round(review.overallRating) ? "fill-amber-400 text-amber-400" : "text-border"} />
                                  ))}
                                  <span className="text-xs text-muted-foreground ml-1">{Number(review.overallRating).toFixed(1)}</span>
                                </div>
                              </div>
                              <p className="text-xs text-muted-foreground">{review.managerTitle} at {review.managerCompany}</p>
                              {/*
                                THE WHOLE RATING, ON REQUEST. Asked for directly: "I should be
                                able to drop them down and see the entire rating breakdown in the
                                list of ratings."

                                The scores were always in this payload - buildReviewJson sends
                                every category - and the queue drew one number out of them and
                                threw the rest away, which is the number least able to explain
                                itself. Deciding about a manager is deciding about these.
                              */}
                              {review.ratings && Object.keys(review.ratings).length > 0 && (
                                <>
                                  <button
                                    type="button"
                                    data-testid="review-breakdown-toggle"
                                    onClick={() => setOpenReview(
                                      openReview === review.id ? null : review.id)}
                                    className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                  >
                                    {openReview === review.id ? (
                                      <><ChevronUp size={12} /> Hide the breakdown</>
                                    ) : (
                                      <><ChevronDown size={12} /> Show the breakdown</>
                                    )}
                                  </button>
                                  {openReview === review.id && (
                                    <ul className="mt-1 space-y-1 border-t border-border pt-2"
                                        data-testid="review-breakdown">
                                      {Object.entries(review.ratings).map(([category, score]) => (
                                        <li key={category} className="flex items-center gap-2">
                                          <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                                            {category}
                                          </span>
                                          <div className="flex flex-shrink-0 items-center gap-0.5">
                                            {[1,2,3,4,5].map(i => (
                                              <Star
                                                key={i}
                                                size={10}
                                                className={i <= Math.round(Number(score ?? 0))
                                                  ? "fill-amber-400 text-amber-400"
                                                  : "text-border"}
                                              />
                                            ))}
                                            <span className="ml-1 text-xs font-medium text-foreground">
                                              {score == null ? "-" : Number(score).toFixed(1)}
                                            </span>
                                          </div>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </>
                              )}
                              {/* No free-form text: a rating is scores. See BossProfile. */}
                              {review.disposition === "held" && (
                                <p className="text-xs font-semibold text-amber-800">
                                  Held pending verification
                                </p>
                              )}
                              {/* Same label as the held-ratings queue, for the same reason: an
                                  example counts toward nothing, so approving one moves no number. */}
                              {review.isExample === true && (
                                <p data-testid="pending-review-example"
                                   className="text-xs font-semibold text-slate-600">
                                  Example rating · counts toward nothing
                                </p>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                    )}

                    <AutoReviewNote m={manager} />

                    {/*
                      THIS MAY ALREADY EXIST, SAID ON THE ROW IT IS ABOUT.

                      The decision and the evidence for it are now on the same screen: who the
                      live profile is, how far its name is from this one, how many ratings it
                      carries, a link that opens it without losing your place in the queue, and
                      the merge itself.

                      IT OFFERS, IT NEVER DECIDES. A candidate is a reason to look, not a verdict,
                      and the Approve button below is untouched: a genuinely different person with
                      the same name at the same employer is approved in one press, as before.
                    */}
                    <DuplicateMatches
                      matches={(manager as any).duplicateCandidates ?? []}
                      renderActions={(c) => (
                        <button
                          type="button"
                          data-testid="duplicate-candidate-merge"
                          onClick={() => setInlineMerge({
                            pendingId: manager.id,
                            pendingName: manager.name,
                            keepId: c.id,
                            keepName: c.name,
                          })}
                          className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-accent/10"
                        >
                          <GitMerge size={12} aria-hidden="true" />
                          Merge into this
                        </button>
                      )}
                      renderExtra={(c) => (
                        /*
                          CONFIRMED HERE, not in a modal over the page. A merge is hard to undo, so
                          it is confirmed; it is confirmed on the row so that the thing being
                          confirmed is still on screen while you read it.
                        */
                        inlineMerge
                          && inlineMerge.pendingId === manager.id
                          && inlineMerge.keepId === c.id ? (
                          <div
                            data-testid="duplicate-candidate-confirm"
                            className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 dark:bg-amber-950/20"
                          >
                            <p className="text-xs text-amber-900 dark:text-amber-300">
                              Move this submission's ratings and its role onto{" "}
                              <strong>{c.name}</strong> and close it as a duplicate. You arrange
                              the roles on the next step. The submission is kept and marked merged,
                              not deleted.
                            </p>
                            <div className="mt-2 flex gap-2">
                              <button
                                type="button"
                                onClick={() => void handleInlineMerge()}
                                disabled={arrangeLoading || arrangeBusy}
                                data-testid="duplicate-candidate-merge-confirm"
                                className="rounded-md bg-[#2e0562] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#2e0562]/90 disabled:opacity-50"
                              >
                                {arrangeLoading ? "Checking..." : "Merge"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setInlineMerge(null)}
                                disabled={arrangeLoading || arrangeBusy}
                                className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent/10 disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : null
                      )}
                    />

                    {/*
                      THE TRAJECTORY, at the top of the card under the consolidated values, which
                      is where it was asked to be. Only roles marked real are published, and
                      publication writes them into career history in the same transaction as the
                      manager - so the card and the result are the same thing, which is the whole
                      of "I don't want surprises once I approve".
                    */}
                    {isCandidate && (raw.roles?.length ?? 0) > 0 && (
                      <RoleTrajectory
                        roles={raw.roles}
                        busy={discovery.busy}
                        onEdit={(roleId, change) =>
                          void discovery.editRole(raw.id, roleId, change)}
                        onReorder={(roleIds) => void discovery.reorderRoles(raw.id, roleIds)}
                      />
                    )}

                    {/*
                      THE SEARCHES THAT MADE THIS, as cards inside this card.

                      For a candidate they are what it is built from. For a submission they appear
                      when searches independently built the same person: that candidate is not a
                      second row in the queue, it is this row's provenance, and this is where the
                      question "why does this exist" is actually asked.
                    */}
                    {(() => {
                      const from = isCandidate
                        ? raw
                        : candidateForManager.get(Number(manager.id));
                      const searches = from?.observations ?? [];
                      if (!from || searches.length === 0) return null;
                      return (
                        <div className="mb-4 space-y-3" data-testid="queue-card-searches">
                          <SearchList
                            observations={searches}
                            chosen={splitChosen[from.id] ?? []}
                            onChoose={(next) =>
                              setSplitChosen({ ...splitChosen, [from.id]: next })}
                          />
                          <button
                            type="button"
                            data-testid="candidate-detail-toggle"
                            onClick={() => (discovery.open?.id === from.id
                              ? discovery.closeCandidate()
                              : void discovery.openCandidate(from.id))}
                            className="text-sm font-medium text-primary hover:underline"
                          >
                            {discovery.open?.id === from.id
                              ? "Hide what was found and decided"
                              : "What was found, and every decision"}
                          </button>
                          {discovery.open?.id === from.id && (
                            <CandidateDetail
                              candidate={discovery.open}
                              busy={discovery.busy}
                              onClose={discovery.closeCandidate}
                              ask={discovery.ask}
                              showPrimaryActions={false}
                              onAct={(path, body, done) =>
                                discovery.act(from.id, path, body, done)}
                            />
                          )}
                        </div>
                      );
                    })()}

                    {/*
                      THE SAME ROW OF BUTTONS, IN THE SAME PLACE, SAYING THE TRUE THING.

                      Approving a submission releases a manager row that already exists; publishing
                      a candidate creates one. They are not the same act and must not share a word,
                      but they are the same decision in the same position, so the row is identical
                      in shape.
                    */}
                    {/*
                      WRAPPING, because a candidate's row holds four buttons and a phone is 390px
                      wide. They overflowed, and the last one - "Already on the site" - had its
                      centre outside the visible area, so it was visible and enabled and could
                      never be clicked. Found on Mobile Chrome, where the click timed out after
                      passing every actionability check.
                    */}
                    <div className="flex flex-wrap gap-3">
                      {isCandidate ? (<>
                      <button
                        disabled={discovery.busy}
                        data-testid="discovery-publish"
                        onClick={() => void discovery.act(raw.id, "publish",
                          { revision: raw.revision, note: discovery.ask("Why publish this?") },
                          "Published.")}
                        className="flex items-center gap-2 rounded-lg bg-[#2e0562] px-4 py-2 text-sm font-medium text-white hover:bg-[#2e0562]/90 transition-colors disabled:opacity-50"
                      >
                        <CheckCircle size={16} />
                        Publish
                      </button>
                      {/*
                        REJECT, NOT DISMISS, AND WITH A REASON.

                        "Dismiss" named the act from our side, as though the thing being closed were
                        a notification rather than somebody's reconstructed colleague, and it asked
                        for the reason through a browser prompt() box that accepted anything and was
                        read by nobody. Rejecting a person's record is the same KIND of decision as
                        rejecting a submitted manager or a rating, so it is made the same way, from
                        the same four reasons, through the same control.

                        NOTHING IS DEBITED, and that is deliberate rather than missing. There is no
                        account attached to a candidate to charge: a candidate is built only from
                        searches, manager_search_requests stores no searcher identity on purpose
                        (V94), and rejectPendingManager already refuses to charge anybody for a
                        search they typed into a box. The reason is recorded so the decision trail
                        can later answer how much of this queue was junk.
                      */}
                      <button
                        disabled={discovery.busy}
                        data-testid="discovery-dismiss"
                        onClick={() => setConfirmAction({
                          type: "reject-candidate",
                          id: String(raw.id),
                          label: manager.name,
                          onConfirm: async (category, reason) => {
                            await discovery.act(raw.id, "dismiss",
                              { revision: raw.revision, note: reason ?? null, category },
                              "Rejected.");
                          },
                        })}
                        className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent/10 transition-colors disabled:opacity-50"
                      >
                        <XCircle size={16} />
                        Reject
                      </button>
                      <button
                        disabled={discovery.busy || (splitChosen[raw.id]?.length ?? 0) === 0}
                        data-testid="discovery-split"
                        onClick={() => void discovery.act(raw.id, "split",
                          { observationIds: splitChosen[raw.id] ?? [] },
                          "Split out, and this one is held.")}
                        title={(splitChosen[raw.id]?.length ?? 0) === 0
                          ? "Tick the searches that are about somebody else"
                          : undefined}
                        className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent/10 transition-colors disabled:opacity-50"
                      >
                        <GitMerge size={16} />
                        Split out {splitChosen[raw.id]?.length ?? 0}
                      </button>
                      {/*
                        CLOSING IT AGAINST A PROFILE BY ID, which is the only way to do it when
                        nothing was detected as a duplicate. The amber panel offers "This is them"
                        when the server found a match, but a match found by eye needs somewhere to
                        go too - and dropping this button left that case with no control at all.
                      */}
                      <button
                        disabled={discovery.busy}
                        data-testid="discovery-associate"
                        onClick={() => {
                          const id = discovery.ask("Which existing manager id is this?");
                          if (!id) return;
                          void discovery.act(raw.id, "associate",
                            { revision: raw.revision, managerId: Number(id) },
                            "Closed against that manager.");
                        }}
                        className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent/10 transition-colors disabled:opacity-50"
                      >
                        <GitMerge size={16} />
                        Already on the site
                      </button>
                      </>) : (<>
                      <button
                        onClick={() => setConfirmAction({ type: "approve-manager", id: String(manager.id), label: manager.name })}
                        className="flex items-center gap-2 rounded-lg bg-[#2e0562] px-4 py-2 text-sm font-medium text-white hover:bg-[#2e0562]/90 transition-colors"
                      >
                        <CheckCircle size={16} />
                        Approve
                      </button>
                      <button
                        onClick={() => setConfirmAction({ type: "reject-manager", id: String(manager.id), label: manager.name })}
                        className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent/10 transition-colors"
                      >
                        <XCircle size={16} />
                        Reject
                      </button>
                      </>)}
                    </div>
                  </div>
                  );
                })
              )}
              </section>
            </div>
          )}

          {/* ── Unfinished forms (captured drafts) ── */}
          {activeTab === "captured-drafts" && (
            <div className="space-y-4" data-testid="captured-drafts-panel">
              <p className="text-sm text-muted-foreground">
                Contribution forms somebody filled in but never submitted, usually because they
                were sent to sign in at the last step and did not come back. Nothing here is
                published or counted until you publish it. A complete one can be published as a
                real anonymous rating, which is what a dropped-off manager rating already becomes.
                Marking one as reviewed clears it from this queue without deleting it.
              </p>
              {capturedDraftsLoading ? (
                <p className="text-sm text-muted-foreground">Loading...</p>
              ) : capturedDrafts.length === 0 ? (
                <div className="rounded-2xl border border-border bg-background p-8 text-center">
                  <CheckCircle size={32} className="mx-auto mb-3 text-accent" />
                  <p className="text-muted-foreground">No unfinished forms to opinion.</p>
                </div>
              ) : (
                capturedDrafts.map((draft) => (
                  <div key={draft.id} className="rounded-2xl border border-border bg-background p-6 shadow-sm">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground">
                          {draft.kind === "company_rating" ? "Workplace rating"
                            : draft.kind === "interview" ? "Interview experience"
                            : "Manager opinion"}
                          {draft.companyName ? ` · ${draft.companyName}` : ""}
                          {draft.managerName ? ` · ${draft.managerName}` : ""}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {draft.author ? `${draft.author} · ` : "Not signed in · "}
                          {new Date(draft.createdAt).toLocaleString()}
                        </p>
                        {/* The answers verbatim. Every form carries different fields, so this shows
                            what was actually captured rather than guessing at a layout per kind. */}
                        <pre className="mt-3 max-h-64 overflow-auto rounded-lg border border-border bg-muted/30 p-3 text-xs text-foreground">
                          {JSON.stringify(draft.payload, null, 2)}
                        </pre>
                      </div>
                      <div className="flex flex-shrink-0 flex-col items-stretch gap-2">
                        {/* Enabled only when the server says the real validator would accept it,
                            so this cannot offer a publish that then fails. */}
                        <button
                          type="button"
                          disabled={!draft.publishable}
                          onClick={() => publishDraft(draft.id)}
                          title={draft.blockedReason || undefined}
                          data-testid={`publish-draft-${draft.id}`}
                          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Publish
                        </button>
                        <button
                          type="button"
                          onClick={() => markDraftReviewed(draft.id)}
                          className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary/90"
                        >
                          Mark reviewed
                        </button>
                        {!draft.publishable && draft.blockedReason && (
                          <p className="max-w-[12rem] text-right text-xs text-muted-foreground">
                            {draft.blockedReason}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ── Live Profiles (Ghost Managers) Tab ── */}
          {/*
            JOB TITLES NOBODY HAS CATALOGUED.

            The title picker offers "Not listed? Add <what you typed>" when it cannot find a
            title. That row keeps the contributor's wording and records nothing anywhere, so a
            title entered the site by being submitted and the curated vocabulary could only change
            by writing a migration. V116 reserved source = 'promoted' for this and nothing ever
            wrote it.

            Grouped by normalised key, because "Sr. Manager" and "Snr Manager" are one decision,
            and shown with counts, because a spelling fifty people use is a different proposition
            from one somebody typed once.
          */}

          {activeTab === "job-titles" && (
            <div className="space-y-8">
              {/*
                TWO HALVES, AND THE DIFFERENCE MATTERS.

                Below: titles in use that the list does not offer. Adding one curates that exact
                spelling and changes nothing that already exists.

                Above: titles the list does not RECOGNISE, where the question is whether the
                spelling means something already curated. That cannot be settled by a rule - the
                production sweep scored "Chief Executive" against "Executive Chef" at 0.72 - so the
                model proposes, an admin decides, and rewriting the records already stored is a
                third, previewed step.
              */}
              <JobTitleAliases />

              <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Titles people have used that the suggestion list does not offer. Adding one puts it
                in the list for everybody who types something similar from then on. It does not
                change any existing profile.
              </p>
              {unlistedTitlesLoading ? (
                <p className="text-muted-foreground text-sm">Loading...</p>
              ) : unlistedTitles.length === 0 ? (
                <div className="rounded-2xl border border-border bg-background p-8 text-center">
                  <CheckCircle size={32} className="mx-auto mb-3 text-accent" />
                  <p className="text-muted-foreground">Every title in use is already in the list.</p>
                </div>
              ) : (
                unlistedTitles.map((row) => (
                  <div
                    key={row.matchKey}
                    data-testid="unlisted-title-row"
                    className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-background p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{row.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {row.managerCount} {row.managerCount === 1 ? "manager" : "managers"}
                        {row.pendingCount > 0 && ` · ${row.pendingCount} awaiting review`}
                      </p>
                    </div>
                    <button
                      onClick={() => handlePromoteTitle(row.title)}
                      disabled={promotingTitle === row.title}
                      className="shrink-0 whitespace-nowrap rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                    >
                      {promotingTitle === row.title ? "Adding..." : "Add to title list"}
                    </button>
                  </div>
                ))
              )}
              </div>
            </div>
          )}

          {activeTab === "live-profiles" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                These profiles were auto-created when a user searched for a manager that didn't exist yet.
                They are already live and publicly visible. Review them for typos or profile issues, then mark as reviewed to clear them from this queue.
              </p>
              {ghostManagersLoading ? (
                <p className="text-muted-foreground text-sm">Loading...</p>
              ) : ghostManagers.length === 0 ? (
                <div className="rounded-2xl border border-border bg-background p-8 text-center">
                  <CheckCircle size={32} className="mx-auto mb-3 text-accent" />
                  <p className="text-muted-foreground">No live profiles to review.</p>
                </div>
              ) : (
                ghostManagers.map((manager) => (
                  <div key={manager.id} className="rounded-2xl border border-border bg-background p-6 shadow-sm">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        {editingManagerId === String(manager.id) ? (
                          <div className="space-y-2">
                            <input
                              value={editingName}
                              onChange={e => setEditingName(e.target.value)}
                              placeholder="Manager name"
                              className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            <RoleAutocomplete
                              value={editingTitle}
                              onChange={(v) => setEditingTitle(v)}
                              placeholder="Job title"
                              maxLength={100}
                              className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            {/*
                              The same control every contribution form uses, not an admin-only
                              lookalike - the identical reason the LocationField below says so.

                              This was a bare CompanyAutocomplete, so the one place an
                              administrator corrects a company was the only place in the product
                              that showed no logo: no card, no mark, just a text box. CompanyField
                              exists precisely because this shape had been hand-rolled on five
                              forms and each had to be fixed separately; this was the sixth.

                              The stored logo travels with the NAME it belongs to, never with the
                              live text: passing the current value as logoUrlFor would defeat
                              CompanyField's own staleness check, which is what once put Google's
                              mark beside the word "Facebook". Once a suggestion is picked here,
                              CompanyField's own memory of that pick takes over.
                            */}
                            <CompanyField
                              {...editingCompany.bind}
                              logoUrl={editingCompanyLogo?.url}
                              logoUrlFor={editingCompanyLogo?.forName}
                              label={null}
                              required={false}
                              placeholder="Company"
                              inputClassName="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            {/* The same control every contribution form uses, not an admin-only lookalike. */}
                            <LocationField
                              value={editingLocation}
                              onChange={setEditingLocation}
                              companyId={editingCompany.id}
                              companyName={editingCompany.name}
                              editing={editingLocationOpen}
                              onEditStart={() => setEditingLocationOpen(true)}
                              onEditDone={() => setEditingLocationOpen(false)}
                              id={`admin-location-${manager.id}`}
                            />
                            <div className="flex gap-2 pt-1">
                              <button
                                onClick={() => handleEditManager(manager.id)}
                                disabled={editSaving || (!editingName.trim() && !editingTitle.trim() && !editingCompany.name.trim() && !editingLocation.precision)}
                                className="rounded-lg bg-[#2e0562] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2e0562]/90 disabled:opacity-50"
                              >
                                {editSaving ? "Saving…" : "Save"}
                              </button>
                              <button
                                onClick={() => setEditingManagerId(null)}
                                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent/10"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="flex items-center gap-2">
                              {/*
                                The employer's mark, through the one shared chain. The projection
                                behind this queue now selects the company's own logo_url and
                                prefers it over the manager row's snapshot, which is what fixed
                                the guessed-logo bug on public profiles; this is the admin side of
                                the same fact, so a moderator sees the mark the public will see.
                                Purely additive to the row: the queue's order is the server's.
                              */}
                              <CompanyLogoImg
                                company={manager.company}
                                logoUrl={(manager as any).companyLogoUrl ?? (manager as any).logoUrl ?? undefined}
                                from={manager}
                                sizeClass="h-7 w-7"
                                eager
                              />
                              <h3 className="text-lg font-bold text-foreground">{manager.name}</h3>
                              <button
                                onClick={() => { setEditingManagerId(String(manager.id)); setEditingName(manager.name); setEditingTitle(manager.title); editingCompany.set(manager.company, (manager as any).companyId ?? undefined, (manager as any).logoUrl ?? undefined); setEditingCompanyLogo({ url: (manager as any).logoUrl ?? undefined, forName: manager.company }); setEditingLocation(adminLocationOf(manager)); setEditingLocationOpen(false); }}
                                aria-label="Edit manager"
                                className="rounded p-0.5 text-muted-foreground hover:text-foreground hover:bg-accent/20 transition-colors"
                              >
                                <Pencil size={14} />
                              </button>
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {manager.title} at {manager.company}
                            </p>
                            {/*
                              ANOTHER LIVE PROFILE THAT LOOKS LIKE THIS ONE.

                              findLiveLookalikes always matched published profiles on the far side,
                              but the only caller passed PENDING ids - so "does this live profile
                              duplicate another live profile" was asked nowhere, which is the
                              population duplicate detection is for. Two live profiles for one
                              person both collect ratings and split that person's average, and each
                              looks perfectly reasonable alone.

                              SMALLER THAN THE PENDING PANEL, and deliberately not the same
                              control. Absorbing a submission that was never public is one
                              decision; merging two published profiles, each with ratings and
                              URLs people may have shared, is another with different consequences.
                              So this offers the look and sends the decision to the Merge tab,
                              which is built for it and carries its own preview.
                            */}
                            {Array.isArray((manager as any).duplicateCandidates)
                              && (manager as any).duplicateCandidates.length > 0 && (
                              <div
                                data-testid="live-duplicate-candidates"
                                className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 dark:bg-amber-950/20"
                              >
                                <p className="mb-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                                  May duplicate another live profile
                                </p>
                                <div className="space-y-1.5">
                                  {(manager as any).duplicateCandidates.map((c: any) => (
                                    <div
                                      key={c.id}
                                      data-testid="live-duplicate-candidate"
                                      className="flex items-start justify-between gap-3 rounded-md border border-border bg-background p-2"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium text-foreground">{c.name}</p>
                                        <p className="truncate text-xs text-muted-foreground">
                                          {[c.title, c.company].filter(Boolean).join(" at ")}
                                        </p>
                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                          {c.reviewsCount} rating{c.reviewsCount === 1 ? "" : "s"}
                                          {" \u00b7 "}
                                          {c.nameDistance === 0
                                            ? "same spelling"
                                            : `${c.nameDistance} character${c.nameDistance === 1 ? "" : "s"} different`}
                                          {c.approvalStatus === "ghost" ? " \u00b7 auto-created" : ""}
                                        </p>
                                      </div>
                                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                                        {/* By id, not slug: /manager/:id is the legacy numeric
                                            route and redirects to the canonical URL itself. A slug
                                            here asks for a manager whose id is a word. */}
                                        <a
                                          href={`/manager/${c.id}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          data-testid="live-duplicate-open"
                                          className="rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-accent/10"
                                        >
                                          Open profile
                                        </a>
                                        <button
                                          type="button"
                                          data-testid="live-duplicate-merge"
                                          onClick={() => setActiveTab("merge")}
                                          className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-accent/10"
                                        >
                                          <GitMerge size={12} aria-hidden="true" />
                                          Merge tool
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            {/*
                              ON ITS OWN LINE, not inside the sentence above.

                              It sat after {manager.company} and read "Driver / Operator at City of
                              CalgaryNew title · add to list" - and where a submission has no
                              company, "Salesman at New title · add to list", as though the
                              employer were called that. A control is not a noun in a sentence.
                            */}
                            {(manager as any).titleUnlisted && manager.title && (
                              <button
                                type="button"
                                data-testid="promote-title"
                                onClick={() => handlePromoteTitle(manager.title)}
                                disabled={promotingTitle === manager.title}
                                title="This title is not in the suggestion list. Add it?"
                                className="mt-1 inline-flex w-fit whitespace-nowrap rounded-full border border-blue-300 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                              >
                                {promotingTitle === manager.title ? "Adding..." : "New title · add to list"}
                              </button>
                            )}
                            {/*
                              Shown before the approve button, not hidden behind the edit form.

                              An auto-created row carries the geography of whoever searched, which
                              is frequently a different person in a different city, and approving
                              it publishes that as fact. An admin cannot weigh that if the queue
                              never mentions it, so the provenance is named too.
                            */}
                            {(() => {
                              const shown = formatLocation(adminLocationOf(manager));
                              const inferred = manager.locationSource === "legacy_visitor_inferred";
                              if (!shown && !manager.locationStreet) {
                                return <p className="text-sm text-muted-foreground/70 mt-1">No location set</p>;
                              }
                              return (
                                <p className="text-sm text-muted-foreground mt-1">
                                  {manager.locationStreet ? `${manager.locationStreet}, ` : ""}{shown}
                                  {inferred && (
                                    <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                      from a visitor's IP, not typed
                                    </span>
                                  )}
                                </p>
                              );
                            })()}
                            <p className="text-xs text-muted-foreground mt-1">
                              {new Date(manager.createdAt).toLocaleDateString()} at {new Date(manager.createdAt).toLocaleTimeString()}
                            </p>
                            <div className="flex items-center gap-3 mt-1">
                              <span className="text-xs text-muted-foreground">{manager.reviewsCount ?? 0} review{manager.reviewsCount !== 1 ? "s" : ""}</span>
                              {manager.overallRating > 0 && (
                                <span className="text-xs text-muted-foreground">{Number(manager.overallRating).toFixed(1)} stars</span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
                          Live
                        </span>
                      </div>
                    </div>
                    {/* The verdict stays readable after publication: that is the whole
                        reason the audit is append-only. Same component as the queue. */}
                    <AutoReviewNote m={manager} />

                    <div className="flex gap-3 mt-4">
                      <Link
                        to={`/manager/${manager.id}`}
                        target="_blank"
                        className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent/10 transition-colors"
                      >
                        View Profile
                      </Link>
                      <button
                        onClick={() => handleMarkGhostReviewed(manager.id)}
                        className="flex items-center gap-2 rounded-lg bg-[#2e0562] px-4 py-2 text-sm font-medium text-white hover:bg-[#2e0562]/90 transition-colors"
                      >
                        <CheckCircle size={16} />
                        Mark as Reviewed
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ── Pending Edit Requests Tab ── */}
          {activeTab === "approvals" && (
            <div className="space-y-4">
              {editsLoading ? (
                <p className="text-muted-foreground text-sm">Loading...</p>
              ) : pendingEdits.length === 0 ? (
                <div className="rounded-2xl border border-border bg-background p-8 text-center">
                  <CheckCircle size={32} className="mx-auto mb-3 text-accent" />
                  <p className="text-muted-foreground">No pending edit requests at this time.</p>
                </div>
              ) : (
                pendingEdits.map((edit) => (
                  <div key={edit.id} className="rounded-2xl border border-border bg-background p-6 shadow-sm">
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div>
                        <Link to={`/manager/${edit.managerId}`} className="text-lg font-bold text-foreground hover:text-primary transition-colors">
                          {edit.managerName}
                        </Link>
                        <p className="text-sm text-muted-foreground">Requested by: @{edit.requestedBy}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {new Date(edit.createdAt).toLocaleDateString()} at {new Date(edit.createdAt).toLocaleTimeString()}
                        </p>
                      </div>
                      <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                        Pending
                      </span>
                    </div>

                    {/*
                      A career-editor contribution's legacy summary columns are all null - its
                      substance is the change set - so it is read from its own endpoint instead of
                      being summarised here into fields it does not use.
                    */}
                    {edit.changeFormat === "career_editor" ? (
                      <div className="mb-4">
                        <div className="mb-3 flex items-center gap-2">
                          <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
                            Career history
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {edit.positionCount} position{edit.positionCount === 1 ? "" : "s"}
                          </span>
                        </div>
                        <ChangeSetReview
                          editId={edit.id}
                          companyChoices={changeSetCompanies[edit.id] ?? {}}
                          onCompanyResolved={(positionId, companyId, name) =>
                            setChangeSetCompanies(prev => ({
                              ...prev,
                              [edit.id]: { ...(prev[edit.id] ?? {}), [positionId]: { companyId, name } },
                            }))}
                        />
                      </div>
                    ) : (
                    <div className="grid gap-4 sm:grid-cols-2 mb-4">
                      <div className="rounded-lg bg-muted/40 p-4">
                        <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Current</p>
                        <p className="text-sm"><span className="text-muted-foreground">Title:</span> <span className="font-medium text-foreground">{edit.currentTitle}</span></p>
                        <p className="text-sm mt-1"><span className="text-muted-foreground">Company:</span> <span className="font-medium text-foreground">{edit.currentCompany}</span></p>
                      </div>
                      <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                        <p className="text-xs font-semibold text-blue-700 uppercase mb-2">Proposed</p>
                        {edit.newTitle && (
                          <p className="text-sm"><span className="text-blue-600">Title:</span> <span className="font-medium text-blue-900">{edit.newTitle}</span></p>
                        )}
                        {edit.newCompany && (
                          <p className="text-sm mt-1"><span className="text-blue-600">Company:</span> <span className="font-medium text-blue-900">{edit.newCompany}</span></p>
                        )}
                        {edit.newCountry && (
                          <p className="text-sm mt-1"><span className="text-blue-600">Country:</span> <span className="font-medium text-blue-900">{edit.newCountry}</span></p>
                        )}
                        {edit.newStatus && (
                          <p className="text-sm mt-1"><span className="text-blue-600">Status:</span> <span className="font-medium text-blue-900">{edit.newStatus === "active" ? "Currently Active" : "Retired"}</span></p>
                        )}
                        {edit.newLinkedinUrl && (
                          <p className="text-sm mt-1"><span className="text-blue-600">LinkedIn:</span> <span className="font-medium text-blue-900">{edit.newLinkedinUrl}</span></p>
                        )}
                      </div>
                    </div>
                    )}

                    {/*
                      CORRECT BEFORE APPROVING.

                      The fields reuse the shared components the contribution forms use, per the
                      one-field-one-implementation rule: CompanyField asks the company question
                      everywhere, and it is what supplies the company ID. That ID is the point.
                      Approval refuses to resolve a typed company name, because matching text to
                      whichever row currently holds it is what produced duplicate companies - so
                      a request naming a company with no row yet could not be approved at all.
                      Choosing it here is a human resolving identity, which is exactly what the
                      refusal was asking for.

                      Prefilled with what the contributor proposed, so opening this and changing
                      one word does not silently blank the rest.
                    */}
                    {editFixOpen === edit.id && (
                      <div className="mb-4 rounded-lg border border-border bg-muted/30 p-4 space-y-3"
                           data-testid={`edit-correct-${edit.id}`}>
                        <p className="text-xs font-semibold text-muted-foreground uppercase">
                          Correct before approving
                        </p>
                        <CompanyField
                          value={editFix[edit.id]?.company ?? edit.newCompany ?? edit.currentCompany ?? ""}
                          onChange={(v) => setFix(edit.id, "company", v)}
                          onCompanyIdChange={(id) => setFix(edit.id, "companyId", id ?? null)}
                          onSuggestionPicked={(sug) => {
                            setFix(edit.id, "company", sug.name);
                            setFix(edit.id, "companyId", sug.id ?? null);
                            if (sug.logoUrl) setFix(edit.id, "companyLogoUrl", sug.logoUrl);
                          }}
                          logoUrl={edit.newCompanyLogoUrl ?? undefined}
                          logoUrlFor={edit.newCompany ?? undefined}
                          label="Company"
                          hint="Pick the company so approval knows which one is meant."
                        />
                        <div>
                          <label htmlFor={`fix-title-${edit.id}`}
                                 className="block text-sm font-medium text-foreground mb-1">
                            Title
                          </label>
                          <input
                            id={`fix-title-${edit.id}`}
                            type="text"
                            value={editFix[edit.id]?.title ?? edit.newTitle ?? edit.currentTitle ?? ""}
                            onChange={(e) => setFix(edit.id, "title", e.target.value)}
                            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor={`fix-linkedin-${edit.id}`}
                                 className="block text-sm font-medium text-foreground mb-1">
                            LinkedIn URL
                          </label>
                          <input
                            id={`fix-linkedin-${edit.id}`}
                            type="text"
                            value={editFix[edit.id]?.linkedinUrl ?? edit.newLinkedinUrl ?? ""}
                            onChange={(e) => setFix(edit.id, "linkedinUrl", e.target.value)}
                            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                          />
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          A field left as submitted is not sent, so the contributor's own answer stands.
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-3">
                      <button
                        onClick={() => setConfirmAction({ type: "approve", id: edit.id, label: edit.managerName })}
                        className="flex items-center gap-2 rounded-lg bg-[#2e0562] px-4 py-2 text-sm font-medium text-white hover:bg-[#2e0562]/90 transition-colors"
                      >
                        <CheckCircle size={16} />
                        {editFix[edit.id] && Object.keys(editFix[edit.id]).length > 0
                          ? "Approve with corrections"
                          : "Approve"}
                      </button>
                      <button
                        onClick={() => setEditFixOpen(editFixOpen === edit.id ? null : edit.id)}
                        className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent/10 transition-colors"
                        data-testid={`edit-correct-toggle-${edit.id}`}
                      >
                        <Pencil size={16} />
                        {editFixOpen === edit.id ? "Done editing" : "Edit"}
                      </button>
                      <button
                        onClick={() => setConfirmAction({ type: "reject", id: edit.id, label: edit.managerName })}
                        className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent/10 transition-colors"
                      >
                        <XCircle size={16} />
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ── Banned Users Tab ── */}
          {activeTab === "bans" && (
            <div className="space-y-4">
              {/* Ban form */}
              <div className="rounded-2xl border border-blue-200 bg-blue-50 p-6 shadow-sm">
                <div className="flex items-center gap-2 mb-1">
                  <Plus size={18} className="text-blue-700" />
                  <h3 className="text-base font-bold text-foreground">Ban a User</h3>
                </div>
                <p className="text-sm text-muted-foreground mb-4">Select a user and provide a reason for banning.</p>

                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">Select User</label>
                    <select
                      value={selectedUserId}
                      onChange={(e) => setSelectedUserId(e.target.value)}
                      className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    >
                      <option value="">Choose a user...</option>
                      {availableUsersForBan.map((u) => (
                        <option key={u.id} value={u.id}>@{u.username} - {u.firstName} {u.lastName}</option>
                      ))}
                    </select>
                    {!bansLoading && availableUsersForBan.length === 0 && (
                      <p className="text-xs text-muted-foreground mt-1">No users available to ban.</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">Reason</label>
                    <textarea
                      value={banReason}
                      onChange={(e) => setBanReason(e.target.value)}
                      placeholder="e.g. Spam, harassment, inappropriate content..."
                      rows={3}
                      className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <button
                    onClick={() => {
                      if (!selectedUserId || !banReason.trim()) return;
                      const u = allUsers.find((u) => u.id === selectedUserId);
                      setConfirmAction({ type: "ban", id: selectedUserId, label: u?.username });
                    }}
                    disabled={!selectedUserId || !banReason.trim() || isBanning}
                    className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Ban size={16} />
                    Ban User
                  </button>
                </div>
              </div>

              {/* Banned users list */}
              {bansLoading ? (
                <p className="text-muted-foreground text-sm">Loading...</p>
              ) : bannedUsers.length === 0 ? (
                <div className="rounded-2xl border border-border bg-background p-8 text-center">
                  <p className="text-muted-foreground">No banned users at this time.</p>
                </div>
              ) : (
                <>
                  <h3 className="text-base font-semibold text-foreground">Currently Banned</h3>
                  {bannedUsers.map((ban) => (
                    <div key={ban.id} className="rounded-2xl border border-red-200 bg-red-50 p-5 shadow-sm">
                      <div className="flex items-start justify-between gap-4 mb-3">
                        <div className="flex items-center gap-2">
                          <Ban size={18} className="text-red-600" />
                          <span className="font-semibold text-foreground">@{ban.username}</span>
                          <span className="rounded-full bg-red-100 border border-red-300 px-2 py-0.5 text-xs font-medium text-red-700">Banned</span>
                        </div>
                      </div>
                      <div className="rounded-lg bg-white p-3 mb-3">
                        <p className="text-xs text-muted-foreground">Reason</p>
                        <p className="text-sm font-medium text-foreground">{ban.reason}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-xs mb-4">
                        <div className="rounded-lg bg-white p-2">
                          <p className="text-muted-foreground uppercase font-semibold mb-1">Banned By</p>
                          <p className="text-foreground">@{ban.bannedBy}</p>
                        </div>
                        <div className="rounded-lg bg-white p-2">
                          <p className="text-muted-foreground uppercase font-semibold mb-1">Banned On</p>
                          <p className="text-foreground">{new Date(ban.bannedAt).toLocaleDateString()}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => setConfirmAction({ type: "unban", id: ban.userId, label: ban.username })}
                        className="flex items-center gap-2 rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100 transition-colors"
                      >
                        <RotateCcw size={14} />
                        Unban
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
          {/* ── Merge Duplicates Tab ── */}
          {activeTab === "merge" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-border bg-background p-6 shadow-sm">
                <div className="flex items-center gap-2 mb-1">
                  <GitMerge size={18} className="text-primary" />
                  <h3 className="text-base font-bold text-foreground">Merge Duplicate Managers</h3>
                </div>
                <p className="text-sm text-muted-foreground mb-4">
                  Search for a manager, then assign one as "Keep" and one as "Remove". All reviews from the removed manager will be moved to the kept one.
                </p>

                <div className="mb-4">
                  <label className="block text-sm font-medium text-foreground mb-1">Search managers</label>
                  <input
                    type="text"
                    value={mergeSearch}
                    onChange={(e) => handleMergeSearch(e.target.value)}
                    placeholder="Type a name..."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>

                {mergeSearching && <p className="text-sm text-muted-foreground">Searching...</p>}

                {mergeResults.length > 0 && (
                  <ul className="divide-y divide-border rounded-lg border border-border overflow-hidden mb-4">
                    {mergeResults.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3 bg-background hover:bg-accent/5">
                        <div className="min-w-0">
                          <Link to={`/manager/${m.id}`} target="_blank" className="font-medium text-foreground hover:text-primary text-sm">
                            {m.name}
                          </Link>
                          <p className="text-xs text-muted-foreground truncate">{m.title} at {m.company}</p>
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                          <button
                            onClick={() => setKeepManager(m)}
                            className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${keepManager?.id === m.id ? "bg-primary text-primary-foreground" : "border border-border hover:bg-accent/10 text-foreground"}`}
                          >
                            Keep
                          </button>
                          <button
                            onClick={() => setMergeManager(m)}
                            className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${mergeManager?.id === m.id ? "bg-red-600 text-white" : "border border-border hover:bg-accent/10 text-foreground"}`}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {(keepManager || mergeManager) && (
                  <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2 mb-4">
                    <p className="text-xs font-semibold text-muted-foreground uppercase">Selected</p>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">Keep</span>
                      <span className="text-foreground">{keepManager ? `${keepManager.name} - ${keepManager.company}` : <span className="text-muted-foreground">Not selected</span>}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="rounded-full bg-red-100 text-red-600 px-2 py-0.5 text-xs font-medium">Remove</span>
                      <span className="text-foreground">{mergeManager ? `${mergeManager.name} - ${mergeManager.company}` : <span className="text-muted-foreground">Not selected</span>}</span>
                    </div>
                  </div>
                )}

                <button
                  disabled={!keepManager || !mergeManager || keepManager.id === mergeManager.id
                            || arrangeLoading || arrangeBusy}
                  onClick={() => setConfirmAction({ type: "merge", id: keepManager.id, label: keepManager.name })}
                  className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <GitMerge size={16} />
                  Merge
                </button>
                {keepManager && mergeManager && keepManager.id === mergeManager.id && (
                  <p className="text-xs text-destructive mt-2">Keep and Remove cannot be the same manager.</p>
                )}
              </div>
            </div>
          )}

          {/* ── AI Suggestions Tab ── */}
          {activeTab === "ai-suggestions" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Claude evaluates manager pairs with similar names hourly and flags potential duplicates here. Review and merge or dismiss each suggestion.
              </p>
              {aiSuggestionsLoading ? (
                <p className="text-sm text-muted-foreground">Loading...</p>
              ) : aiSuggestions.length === 0 ? (
                <div className="rounded-2xl border border-border bg-background p-8 text-center">
                  <CheckCircle size={32} className="mx-auto mb-3 text-accent" />
                  <p className="text-sm font-medium text-foreground">No suggestions pending</p>
                  <p className="text-xs text-muted-foreground mt-1">Claude will populate this as it finds candidate pairs.</p>
                </div>
              ) : (
                aiSuggestions.map((s: any) => (
                  <div key={s.id} className="rounded-2xl border border-border bg-background p-5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        s.confidence === "SAME"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-700"
                      }`}>
                        {s.confidence === "SAME" ? "Same person" : "Likely same person"}
                      </span>
                      <button
                        onClick={() => {
                          axios.post(`${API_BASE}/api/admin/merge-suggestions/${s.id}/dismiss`)
                            .then(() => setAiSuggestions(prev => prev.filter(x => x.id !== s.id)))
                            .catch(() => toast.error("Failed to dismiss"));
                        }}
                        className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        Dismiss
                      </button>
                    </div>
                    <p className="text-xs text-muted-foreground italic">"{s.reason}"</p>
                    <div className="grid grid-cols-2 gap-4">
                      {[s.managerA, s.managerB].map((m: any, i: number) => (
                        <div key={i} className="rounded-lg border border-border p-3 text-sm">
                          <p className="font-semibold text-foreground">{m.name}</p>
                          <p className="text-muted-foreground text-xs">{m.title} · {m.company}</p>
                          <p className="text-muted-foreground text-xs">{m.country}</p>
                          <p className="text-muted-foreground text-xs mt-1">{m.reviews} review{m.reviews !== 1 ? "s" : ""}</p>
                          {/* The URL this manager is on today. Without it the merge silently
                              decides an address and you find out afterwards. */}
                          {m.slug && (
                            <p className="text-muted-foreground text-[11px] mt-1 font-mono break-all">/{m.slug}</p>
                          )}
                          <a href={`/manager/${m.id}`} target="_blank" rel="noreferrer"
                            className="text-xs text-primary underline mt-1 inline-block">
                            View profile
                          </a>
                        </div>
                      ))}
                    </div>
                    {/*
                      What the survivor's URL becomes.

                      The merge reclaims the plain name slug and parks the retired duplicate's, so
                      the outcome is settled before you click - it just was not shown. Called out
                      when it differs from what the surviving manager is on now, because that is
                      the case where a link changes and manager_url_history starts carrying the old
                      one.
                    */}
                    {s.resultingSlug && (
                      <p className="text-xs text-muted-foreground">
                        After merging, the surviving profile lives at{" "}
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono">/{s.resultingSlug}</code>
                        {s.managerA.slug && s.resultingSlug !== s.managerA.slug && (
                          <span> — changed from <code className="rounded bg-muted px-1 py-0.5 font-mono">/{s.managerA.slug}</code>; the old link keeps working.</span>
                        )}
                      </p>
                    )}
                    <button
                      onClick={() => setConfirmAction({
                        type: "ai-merge",
                        label: `Merge "${s.managerB.name}" into "${s.managerA.name}" — profile will live at /${s.resultingSlug ?? s.managerA.slug ?? ""}`,
                        onConfirm: async () => {
                          await axios.post(`${API_BASE}/api/admin/managers/${s.managerA.id}/merge/${s.managerB.id}`);
                          setAiSuggestions(prev => prev.filter((x: any) => x.id !== s.id));
                          toast.success("Managers merged successfully.");
                        }
                      })}
                      className="w-full rounded-lg bg-[#2e0562] px-4 py-2 text-sm font-medium text-white hover:bg-[#2e0562]/90 transition-colors"
                    >
                      Merge →
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ── Companies Tab ── */}
          {activeTab === "pending-companies" && (
            <div className="space-y-3">
              {pendingCompanies.length === 0 ? (
                <div className="rounded-xl border border-border bg-card p-8 text-center">
                  <p className="text-sm font-medium text-foreground">Nothing waiting</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Companies created by a workplace rating appear here before they go live.
                  </p>
                </div>
              ) : (
                pendingCompanies.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{c.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {/*
                          Everything attached, not just the workplace ratings. A pending company is
                          reachable, so the same person can also add a manager at it and an
                          interview experience for it - showing one slice understated exactly what
                          the decision is about.
                        */}
                        {[
                          `${c.ratingCount} ${c.ratingCount === 1 ? "rating" : "ratings"}`,
                          c.managerCount > 0
                            ? `${c.managerCount} ${c.managerCount === 1 ? "manager" : "managers"}`
                            : null,
                          c.interviewCount > 0
                            ? `${c.interviewCount} ${c.interviewCount === 1 ? "interview" : "interviews"}`
                            : null,
                        ].filter(Boolean).join(" · ")}
                        {" · added "}{new Date(c.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex flex-shrink-0 gap-2">
                      <button
                        onClick={() => decideCompany(c.id, false)}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60"
                      >
                        Reject
                      </button>
                      <button
                        onClick={() => decideCompany(c.id, true)}
                        className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                      >
                        Add to directory
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ── Reports filed against a profile ── */}
          {activeTab === "reports" && (
            <div className="space-y-3">
              {/*
                THE STATE SELECTOR IS NOT DECORATION. A decided report has to stay readable, or the
                only record of why a profile was left alone is in the memory of whichever admin
                made the call.
              */}
              {/*
                A GROUP WITH A NAME, and aria-pressed on each button.

                Which state is selected was conveyed by the background colour alone, which says
                nothing to a screen reader and nothing to anyone who cannot separate the two
                colours. aria-pressed carries the same fact in text.
              */}
              <div className="flex gap-2" role="group" aria-label="Filter reports by state">
                {(["open", "resolved", "dismissed"] as const).map((s) => (
                  <button
                    key={s}
                    aria-pressed={reportStatus === s}
                    onClick={() => setReportStatus(s)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                      reportStatus === s
                        ? "bg-primary text-primary-foreground"
                        : "border border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              {reports.length === 0 ? (
                <div className="rounded-xl border border-border bg-card p-8 text-center">
                  <p className="text-sm font-medium text-foreground">
                    {reportStatus === "open" ? "Nothing waiting" : `No ${reportStatus} reports`}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Reports filed from the Report button on a manager profile appear here.
                  </p>
                </div>
              ) : (
                reports.map((r) => (
                  <div key={r.id} className="rounded-xl border border-border bg-card p-4">
                    <div className="min-w-0">
                      <a
                        href={`/manager/${r.managerId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {r.managerName}
                      </a>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {REPORT_REASON_LABELS[r.reason] ?? r.reason}
                        {" · "}
                        {/*
                          The handle, or the fact that there is no account to look at. reports.user_id
                          is ON DELETE SET NULL, so a deleted account leaves its report standing with
                          nobody named against it, and the report is still worth reading.
                        */}
                        {r.reporterKnown ? (r.reporter ?? "unnamed account") : "no account attached"}
                        {" · "}{new Date(r.createdAt).toLocaleDateString()}
                      </p>
                      {r.comment && (
                        <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{r.comment}</p>
                      )}
                      {r.status !== "open" && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {r.status === "resolved" ? "Resolved" : "Dismissed"}
                          {r.resolvedBy ? ` by ${r.resolvedBy}` : ""}
                          {r.resolvedAt ? ` on ${new Date(r.resolvedAt).toLocaleDateString()}` : ""}
                          {r.resolutionNote ? ` · ${r.resolutionNote}` : ""}
                        </p>
                      )}
                    </div>

                    {r.status === "open" && (
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={reportNotes[r.id] ?? ""}
                          onChange={(e) => setReportNotes(prev => ({ ...prev, [r.id]: e.target.value }))}
                          placeholder="What did you conclude? (optional)"
                          maxLength={500}
                          className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                        <div className="flex flex-shrink-0 gap-2">
                          <button
                            onClick={() => decideReport(r.id, "dismissed")}
                            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60"
                          >
                            Dismiss
                          </button>
                          <button
                            onClick={() => decideReport(r.id, "resolved")}
                            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                          >
                            Mark resolved
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === "companies" && (
            <div className="space-y-6">
              {/* Company merge tool */}
              <div className="rounded-2xl border border-border bg-background p-6 shadow-sm">
                <div className="flex items-center gap-2 mb-1">
                  <GitMerge size={18} className="text-primary" />
                  <h3 className="text-base font-bold text-foreground">Merge Companies</h3>
                </div>
                <p className="text-sm text-muted-foreground mb-4">
                  For two records of the <strong>same</strong> company. Everything moves to the kept company and the
                  duplicate is retired, keeping its link working. If they are two different companies where one owns
                  the other, use Corporate structure below instead.
                </p>

                <div className="mb-4">
                  <label className="block text-sm font-medium text-foreground mb-1">Search companies</label>
                  <input
                    type="text"
                    value={coMergeSearch}
                    onChange={(e) => handleCoMergeSearch(e.target.value)}
                    placeholder="Type a company name..."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>

                {coMergeSearching && <p className="text-sm text-muted-foreground">Searching...</p>}

                {coMergeResults.length > 0 && (
                  <ul className="divide-y divide-border rounded-lg border border-border overflow-hidden mb-4">
                    {coMergeResults.map((c: any) => (
                      <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 bg-background hover:bg-accent/5">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-foreground text-sm">{c.name}</p>
                          <p className="text-xs text-muted-foreground">{c.managerCount ?? 0} manager{c.managerCount !== 1 ? "s" : ""}</p>
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                          <button
                            onClick={() => setCoKeep(c)}
                            className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${coKeep?.id === c.id ? "bg-primary text-primary-foreground" : "border border-border hover:bg-accent/10 text-foreground"}`}
                          >
                            Keep
                          </button>
                          <button
                            onClick={() => setCoMerge(c)}
                            className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${coMerge?.id === c.id ? "bg-red-600 text-white" : "border border-border hover:bg-accent/10 text-foreground"}`}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {(coKeep || coMerge) && (
                  <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2 mb-4">
                    <p className="text-xs font-semibold text-muted-foreground uppercase">Selected</p>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">Keep</span>
                      <span className="text-foreground">{coKeep ? coKeep.name : <span className="text-muted-foreground">Not selected</span>}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="rounded-full bg-red-100 text-red-600 px-2 py-0.5 text-xs font-medium">Remove</span>
                      <span className="text-foreground">{coMerge ? coMerge.name : <span className="text-muted-foreground">Not selected</span>}</span>
                    </div>
                  </div>
                )}

                <button
                  disabled={!coKeep || !coMerge || coKeep?.id === coMerge?.id || coMerging}
                  onClick={() => {
                    // Ask the server what this would do before the admin is asked to confirm it.
                    setConfirmAction({ type: "merge-company", id: String(coKeep.id), label: coKeep.name });
                    setMergePreview(null);
                    setMergePreviewError(null);
                    setMergePreviewLoading(true);
                    axios.get(`${API_BASE}/api/admin/companies/${coKeep.id}/merge/${coMerge.id}/preview`)
                      .then(res => setMergePreview(res.data))
                      .catch(err => setMergePreviewError(
                        err?.response?.data?.message ?? err?.response?.data?.error ?? "request failed"))
                      .finally(() => setMergePreviewLoading(false));
                  }}
                  className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <GitMerge size={16} />
                  {coMerging ? "Merging..." : "Merge Companies"}
                </button>
                {coKeep && coMerge && coKeep.id === coMerge.id && (
                  <p className="text-xs text-destructive mt-2">Keep and Remove cannot be the same company.</p>
                )}
              </div>

              {/*
                Corporate structure. Sits beside the merge tool because the two are constantly
                confused, and the copy on each says which is which: a merge is for one company
                recorded twice, this is for two companies where one owns the other. Getting it
                wrong the merge way destroys a distinction; getting it wrong this way is a click
                to undo.
              */}
              <div className="rounded-2xl border border-border bg-background p-6 shadow-sm">
                <div className="flex items-center gap-2 mb-1">
                  <Building2 size={18} className="text-primary" />
                  <h3 className="text-base font-bold text-foreground">Corporate structure</h3>
                </div>
                <p className="text-sm text-muted-foreground mb-4">
                  For two <strong>different</strong> companies where one owns the other, like Zehrs and Loblaw. Both
                  keep their own page, managers and ratings; the child simply says what it is part of.
                </p>

                <div className="grid gap-3 sm:grid-cols-2 mb-3">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">Company</label>
                    <input
                      value={parentChildSearch}
                      onChange={(e) => handleParentSearch(e.target.value, "child")}
                      placeholder="e.g. Zehrs Markets"
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    {parentChild && <p className="mt-1 text-xs text-primary">Selected: {parentChild.name}</p>}
                    {parentChildResults.length > 0 && !parentChild && (
                      <ul className="mt-1 rounded-lg border border-border divide-y divide-border">
                        {parentChildResults.map((c: any) => (
                          <li key={c.id}>
                            <button
                              onClick={() => { setParentChild(c); setParentChildResults([]); }}
                              className="w-full px-3 py-1.5 text-left text-xs text-foreground hover:bg-accent/10"
                            >
                              {c.name}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">is part of</label>
                    <input
                      value={parentOwnerSearch}
                      onChange={(e) => handleParentSearch(e.target.value, "owner")}
                      placeholder="e.g. Loblaw Companies"
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    {parentOwner && <p className="mt-1 text-xs text-primary">Selected: {parentOwner.name}</p>}
                    {parentOwnerResults.length > 0 && !parentOwner && (
                      <ul className="mt-1 rounded-lg border border-border divide-y divide-border">
                        {parentOwnerResults.map((c: any) => (
                          <li key={c.id}>
                            <button
                              onClick={() => { setParentOwner(c); setParentOwnerResults([]); }}
                              className="w-full px-3 py-1.5 text-left text-xs text-foreground hover:bg-accent/10"
                            >
                              {c.name}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    disabled={!parentChild || !parentOwner || parentChild.id === parentOwner.id || parentSaving}
                    onClick={handleSetCompanyParent}
                    className="rounded-lg bg-[#2e0562] px-4 py-2 text-sm font-medium text-white hover:bg-[#2e0562]/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {parentSaving ? "Saving..." : "Link companies"}
                  </button>
                  <button
                    disabled={!parentChild || parentSaving}
                    onClick={handleRemoveCompanyParent}
                    className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Detach from parent
                  </button>
                  {(parentChild || parentOwner) && (
                    <button
                      onClick={() => {
                        setParentChild(null); setParentOwner(null);
                        setParentChildSearch(""); setParentOwnerSearch("");
                        setParentChildResults([]); setParentOwnerResults([]);
                      }}
                      className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {parentChild && parentOwner && parentChild.id === parentOwner.id && (
                  <p className="text-xs text-destructive mt-2">A company cannot be part of itself.</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirm Dialog */}
      {/*
        The slug conflict, put to the admin instead of resolved by the database.

        Reached only when a published manager already holds the name this pending row would take.
        Two honest outcomes: it is the same person, so merge; or it is somebody else with the same
        name, so publish under a name that distinguishes them. The old behaviour - appending the
        company automatically - looked like a third option but was really just one of these two
        chosen at random.
      */}
      {/*
        THE ARRANGEMENT, after Merge is pressed and before anything is written. See
        MergeArrangement, and openArrangement for why both merge buttons come here.
      */}
      {arrangeFor && (
        <MergeArrangement
          keepName={arrangeFor.keepName}
          mergeName={arrangeFor.mergeName}
          roles={arrangeRoles}
          loading={arrangeLoading}
          error={arrangeError}
          busy={arrangeBusy}
          onCancel={() => { setArrangeFor(null); setArrangeRoles([]); setArrangeError(null); }}
          onConfirm={(arranged) => void confirmArrangement(arranged)}
        />
      )}

      {slugConflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-background p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-foreground">
              {slugConflict.nameClash
                ? "This may already be on the site"
                : <>The name <code className="rounded bg-muted px-1.5 py-0.5">/{slugConflict.cleanSlug}</code> is taken</>}
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              It belongs to{" "}
              <span className="font-medium text-foreground">{slugConflict.heldBy?.name}</span>
              {slugConflict.heldBy?.company ? ` at ${slugConflict.heldBy.company}` : ""}
              {typeof slugConflict.heldBy?.reviewsCount === "number"
                ? ` — ${slugConflict.heldBy.reviewsCount} ${slugConflict.heldBy.reviewsCount === 1 ? "review" : "reviews"}.`
                : "."}
            </p>
            {/*
              THE TWO ROLES, WHICH ARE THE EVIDENCE FOR THE QUESTION BEING ASKED.

              This dialog asked "is that the same person?" while naming only the employer of the
              published one, so the role an admin most needs to compare was on neither side of the
              comparison. Reported together with the merge losing the new role: a person changing
              jobs is exactly the case this dialog is for, and a job change is a change of ROLE.

              It also states the outcome, because "merge" gave no clue that the submitted role
              survives, which is what made it look as though taking it threw the new job away.
            */}
            {slugConflict.submission
              && [slugConflict.submission.title, slugConflict.submission.company]
                   .filter(Boolean).length > 0 && (
              <div data-testid="slug-conflict-roles"
                   className="mt-3 rounded-md border border-border bg-muted/40 p-3">
                <p className="text-xs font-semibold text-foreground">
                  The two roles
                </p>
                <ul className="mt-1 space-y-1">
                  <li data-testid="slug-conflict-role-submitted" className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {[slugConflict.submission.title, slugConflict.submission.company]
                        .filter(Boolean).join(" at ")}
                    </span>
                    {" · this submission"}
                  </li>
                  <li data-testid="slug-conflict-role-published" className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {[slugConflict.heldBy?.title, slugConflict.heldBy?.company]
                        .filter(Boolean).join(" at ") || "No role recorded"}
                    </span>
                    {" · already published"}
                  </li>
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">
                  Merging keeps both. You arrange them, and say which is current, on the next step.
                </p>
              </div>
            )}
            <p className="mt-3 text-sm text-muted-foreground">
              If that is the same person, merge them. If it is somebody else who happens to share a
              name, publish this one under a name that tells them apart.
            </p>

            <div className="mt-5 flex flex-col gap-2">
              <button
                onClick={() => {
                  /*
                    The existing merge tool owns this. It keeps `keepManager` and folds
                    `mergeManager` into it, so the published manager is the one kept and the
                    pending duplicate is the one absorbed - never the other way round, or the
                    reviews would follow the wrong row.
                  */
                  const pending = pendingManagers.find(
                    (m) => String(m.id) === String(slugConflict.managerId));
                  setKeepManager(slugConflict.heldBy);
                  setMergeManager(pending ?? { id: slugConflict.managerId });
                  setSlugConflict(null);
                  toast.info("Loaded into the merge tool — the published manager is kept.");
                }}
                className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Same person — merge into {slugConflict.heldBy?.name}
              </button>
              <button
                onClick={() => approveWithSlug(slugConflict.managerId, slugConflict.suggestedSlug)}
                className="w-full rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/60 transition-colors"
              >
                {slugConflict.nameClash
                  ? "Different person — publish anyway"
                  : `Different person — publish as /${slugConflict.suggestedSlug}`}
              </button>
              <button
                onClick={() => setSlugConflict(null)}
                className="w-full rounded-lg px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => { setConfirmAction(null); setRejectReason(""); setRejectCategory(""); }}
          onKeyDown={e => { if (e.key === "Escape") { setConfirmAction(null); setRejectReason(""); setRejectCategory(""); } }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-background shadow-xl p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="confirm-dialog-title" className="text-base font-semibold text-foreground">
                {confirmAction.type === "approve-manager" && "Approve Manager?"}
                {confirmAction.type === "reject-manager" && "Reject Manager?"}
                {confirmAction.type === "reject-candidate" && "Reject Candidate?"}
                {confirmAction.type === "approve" && "Approve Edit?"}
                {confirmAction.type === "reject" && "Reject Edit?"}
                {confirmAction.type === "ban" && "Ban User?"}
                {confirmAction.type === "unban" && "Unban User?"}
                {confirmAction.type === "merge" && "Merge Managers?"}
                {confirmAction.type === "merge-company" && "Merge Companies?"}
                {confirmAction.type === "ai-merge" && "Merge Managers?"}
              </h2>
              <button
                onClick={() => { setConfirmAction(null); setRejectReason(""); setRejectCategory(""); }}
                aria-label="Close"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted/60 transition-colors"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              {confirmAction.type === "approve-manager" && `${confirmAction.label} will be approved and made live on the platform.`}
              {confirmAction.type === "reject-manager" && `${confirmAction.label} will be rejected.`}
              {confirmAction.type === "reject-candidate" && `${confirmAction.label} will be rejected.`}
              {confirmAction.type === "approve" && `This will apply the proposed changes to ${confirmAction.label} and update their career history.`}
              {confirmAction.type === "reject" && `The proposed changes for ${confirmAction.label} will be discarded.`}
              {confirmAction.type === "ban" && `@${confirmAction.label} will be banned. Reason: ${banReason}`}
              {confirmAction.type === "unban" && `@${confirmAction.label} will be unbanned and able to use the platform again.`}
              {confirmAction.type === "merge" && mergeManager && `All reviews from "${mergeManager.name}" will be moved to "${keepManager?.name}" and the duplicate will be permanently deleted. This cannot be undone.`}
              {/* The preview below carries the detail. This line no longer claims the company is
                  deleted or that the merge is irreversible, because neither is true any more: the
                  source is retired, its URL keeps resolving, and the merge can be reverted. */}
              {confirmAction.type === "merge-company" && coMerge && `"${coMerge.name}" will be absorbed into "${coKeep?.name}".`}
              {confirmAction.type === "ai-merge" && `${confirmAction.label} - all reviews will be moved to the kept profile and the duplicate will be permanently deleted. This cannot be undone.`}
            </p>

            {/*
              What the merge would actually do, fetched from the server before anything is written.

              An admin was previously asked to confirm a destructive operation with nothing in front
              of them but two company names. This shows the size of it, and refuses outright when
              the data cannot be moved without a human deciding something first.
            */}
            {confirmAction.type === "merge-company" && (
              <div data-testid="merge-preview" className="mb-4 rounded-lg border border-border bg-muted/30 p-3">
                {mergePreviewLoading && (
                  <p className="text-xs text-muted-foreground">Checking what would move…</p>
                )}
                {!mergePreviewLoading && mergePreviewError && (
                  <p className="text-xs text-amber-700">
                    Could not check this merge ({mergePreviewError}). Proceed only if you are sure.
                  </p>
                )}
                {!mergePreviewLoading && mergePreview && (
                  <>
                    <p className="text-xs font-semibold text-foreground mb-2">What moves</p>
                    <ul className="space-y-0.5 text-xs text-muted-foreground">
                      <li>{mergePreview.managers} manager{mergePreview.managers === 1 ? "" : "s"}</li>
                      <li>{mergePreview.careerEntries} career histor{mergePreview.careerEntries === 1 ? "y" : "ies"}</li>
                      <li>{mergePreview.interviews} interview experience{mergePreview.interviews === 1 ? "" : "s"}</li>
                      <li>{mergePreview.aliases} alternate name{mergePreview.aliases === 1 ? "" : "s"}</li>
                      {mergePreview.pendingEdits > 0 && (
                        <li>{mergePreview.pendingEdits} pending edit request{mergePreview.pendingEdits === 1 ? "" : "s"}</li>
                      )}
                    </ul>

                    {mergePreview.duplicateManagers > 0 && (
                      <p className="mt-2 text-xs text-amber-700">
                        ⚠ {mergePreview.duplicateManagers} manager name{mergePreview.duplicateManagers === 1 ? "" : "s"} appear
                        {mergePreview.duplicateManagers === 1 ? "s" : ""} under both companies. Merging companies does not
                        merge managers, so review them afterwards.
                      </p>
                    )}

                    {mergePreview.blocked ? (
                      <p className="mt-2 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                        Cannot merge: {mergePreview.interviewConflicts} interview review
                        {mergePreview.interviewConflicts === 1 ? "" : "s"} would collide, because the same person
                        reviewed interviewing at both companies in the same year. Both are real contributions and
                        neither is discarded automatically. Resolve them first.
                      </p>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        "{coMerge?.name}" is retired rather than deleted, its link keeps working, and this can be undone.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {(confirmAction.type === "reject-manager" || confirmAction.type === "reject-candidate") && (
              <div className="mb-4">
                <label className="block text-sm font-medium text-foreground mb-1">
                  Why are you rejecting this? <span className="text-red-600">*</span>
                </label>
                <div className="space-y-1" data-testid="reject-category-picker">
                  {MANAGER_REJECT_CATEGORIES.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      data-testid={`reject-category-${c.key}`}
                      aria-pressed={rejectCategory === c.key}
                      onClick={() => setRejectCategory(c.key)}
                      className={`block w-full rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                        rejectCategory === c.key
                          ? "border-primary bg-primary/10"
                          : "border-border bg-background hover:bg-muted/60"
                      }`}
                    >
                      <span className="font-semibold text-foreground">{c.label}</span>
                      <span className="block text-[11px] text-muted-foreground">{c.blurb}</span>
                    </button>
                  ))}
                </div>
                <label className="mt-3 block text-sm font-medium text-foreground mb-1">Reason (optional)</label>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Provide a reason to notify the submitter..."
                  rows={2}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => { setConfirmAction(null); setRejectReason(""); setRejectCategory(""); }}
                className="flex-1 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/60 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (confirmAction.type === "approve-manager") handleApproveManager(confirmAction.id!);
                  else if (confirmAction.type === "reject-manager") handleRejectManager(confirmAction.id!);
                  else if (confirmAction.type === "reject-candidate" && confirmAction.onConfirm) {
                    confirmAction.onConfirm(rejectCategory || undefined, rejectReason.trim() || undefined)
                      .then(() => { setConfirmAction(null); setRejectReason(""); setRejectCategory(""); });
                  }
                  else if (confirmAction.type === "approve") handleApprove(confirmAction.id!);
                  else if (confirmAction.type === "reject") handleReject(confirmAction.id!);
                  else if (confirmAction.type === "ban") handleBanUser();
                  else if (confirmAction.type === "unban") handleUnbanUser(confirmAction.id!);
                  else if (confirmAction.type === "merge") handleMerge();
                  else if (confirmAction.type === "merge-company") handleMergeCompanies();
                  else if (confirmAction.type === "ai-merge" && confirmAction.onConfirm) { confirmAction.onConfirm().then(() => setConfirmAction(null)); }
                }}
                // A blocked merge cannot succeed, so the button does not offer to try. The server
                // refuses it too - this only saves the admin a pointless error.
                disabled={
                  (confirmAction.type === "merge-company" && (mergePreviewLoading || mergePreview?.blocked === true))
                  || ((confirmAction.type === "reject-manager" || confirmAction.type === "reject-candidate") && !rejectCategory)
                }
                className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                  confirmAction.type === "approve-manager" || confirmAction.type === "approve"
                    ? "bg-[#2e0562] hover:bg-[#2e0562]/90"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {confirmAction.type === "approve-manager" && "Approve"}
                {confirmAction.type === "reject-manager" && "Reject"}
                {confirmAction.type === "reject-candidate" && "Reject"}
                {confirmAction.type === "approve" && "Approve"}
                {confirmAction.type === "reject" && "Reject"}
                {confirmAction.type === "ban" && "Ban User"}
                {confirmAction.type === "unban" && "Unban"}
                {confirmAction.type === "merge" && "Merge"}
                {confirmAction.type === "merge-company" && "Merge Companies"}
                {confirmAction.type === "ai-merge" && "Merge"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
