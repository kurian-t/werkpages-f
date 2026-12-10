import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import API_BASE from "@/lib/api";
import { CompanyLogoImg } from "@/components/ManagerCard";
import { ChevronDown, ChevronUp } from "lucide-react";

/**
 * The manager-discovery admin surface.
 *
 * <h2>Three lists, and the distinction between them is most of the point</h2>
 *
 * Today's admin page shows ONE list of pending managers, every row of which reads as work. Of the
 * 132 rows that were in it, about 76 were keystrokes and 37 were duplicates. A queue that mixes
 * "a person must judge this" with "the system has not finished yet" cannot tell an operator how
 * much work they actually have, which is the measurement this whole project exists to produce.
 *
 *   needs-you   a person must decide. The number that should trend to single figures
 *   awaiting    the pipeline is still on these. Inspectable, NOT a task
 *   resolved    history
 *
 * <h2>Every action carries the revision the operator was looking at</h2>
 *
 * Two admins on the same screen must not both act on a row one of them has already changed. The
 * server answers 409 and this says so and reloads, because the alternative is silently discarding
 * somebody's judgement.
 *
 * <h2>What the evidence rows are for</h2>
 *
 * `validates` is the only column that answers "may this publish". The raw outcome does not: a
 * `supports` row about a different person, or one whose page was never retrieved, reads
 * identically until the claim key and the passage are checked. So the badge is driven by
 * `validates` and the outcome is shown beside it rather than instead of it.
 */

type Queue = "needs-you" | "awaiting" | "resolved";

interface FieldValue {
  value?: string;
  source?: string;
  because?: string;
  previousValue?: string;
  variants?: number;
  conflict?: boolean;
}

export interface Candidate {
  id: number;
  revision: number;
  state: string;
  fields: Record<string, FieldValue>;
  confidences: Record<string, string>;
  distinctSessions: number;
  existingManagerId: number | null;
  managerId: number | null;
  combinedIntoCandidateId: number | null;
  splitFromCandidateId: number | null;
  lockedBy: string | null;
  lockedAction: string | null;
  expiresAt: string;
  createdAt: string;
  observations?: Observation[];
  evidence?: Evidence[];
  decisions?: Decision[];
  /*
    THE MANAGER ROW THAT IS ALREADY THIS SAME THING, decided on the server in one query per page.
    A candidate matching a pending submission is that submission's provenance and must not also be
    a row of its own; a candidate matching a live profile is not work at all. Both are null for the
    ordinary case, which is a person nobody has a row for yet.
  */
  matchedPendingManagerId?: number | null;
  matchedLiveManagerId?: number | null;
}

export interface Observation {
  id?: number;
  kind: string;
  fieldsBorne: string[];
  observedAt: string;
  payloadExpired: boolean;
}

interface Evidence {
  id: number;
  claimKind: string;
  outcome: string;
  url: string | null;
  excerpt: string | null;
  source: string;
  model: string | null;
  retrievedAt: string;
  passageVerified: boolean | null;
  verification: string | null;
  validates: boolean;
}

interface Decision {
  action: string;
  decidedBy: string;
  admin: string | null;
  policyVersion: number;
  reason: string;
  shadow: boolean;
  atRevision: number;
  decidedAt: string;
}

const FIELD_ORDER = ["name", "company", "title", "country", "state"];

/**
 * @param onQueueChange told which of the three lists is showing, so the page around this one can
 *   keep its own sections in step. Reported, twice and with feeling: the submitted-profiles queue
 *   rendered beneath this component whatever list was selected, so picking "Resolved" produced
 *   "Nothing here." followed immediately by twenty-two profiles awaiting review. Both are work,
 *   but only one of them is work the discovery pipeline escalated, and a list labelled history
 *   must not be followed by a wall of pending decisions.
 */
/**
 * THE DISCOVERY WORK, AS A HOOK, BECAUSE IT IS NO LONGER A LIST OF ITS OWN.
 *
 * Asked for in these words: "I told you these need to be integrated INTO the pending queue. Not
 * sitting on top of it as a separate LIST. Also these should appear as the SAME STYLE as the
 * already EXISTING PENDING MANAGERS. ITS THE SAME THING. THEY ARE PENDING MANAGERS REQUIRING
 * REVIEW SO WHY DOES IT LOOK SO DIFFERENT? We already have the tiles and drop downs etc, WE CAN
 * RE-USE WHAT WAS ALREADY BUILT FOR THIS PURPOSE AND CONSOLIDATE INTO ONE LIST."
 *
 * That is right, and the previous shape was wrong for a reason worth keeping written down: a
 * candidate and a pending submission are the same proposition to the person looking at the screen
 * ("somebody may need a profile, decide"), and they differed only in which internal table they
 * came out of. Which table a row came from is this code's problem, not the operator's.
 *
 * So this module no longer renders a queue. It supplies the data and the actions, and the one
 * queue in Admin renders both kinds of row through the same card.
 *
 * <h2>needs-you only</h2>
 *
 * The awaiting and resolved lists are gone from the surface, each for its own stated reason:
 *
 *   "I do not see ANY POINT in seeing an awaiting list when there is genuinely NO ACTION I CAN
 *    TAKE, what is the point?"
 *
 * None. A queue is a list of decisions; a list of things the pipeline has not finished with is a
 * number, and the number is already in the headline. And resolved is history: no button on it, and
 * the only question it answers ("why does this profile exist") is asked while looking at the
 * profile, which is where its provenance now appears. The endpoints are untouched and still
 * serve both, so nothing is lost to anything that reads them.
 */
export function useDiscoveryWork() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [needsYouTotal, setNeedsYouTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [open, setOpen] = useState<Candidate | null>(null);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/api/admin/discovery/candidates`, {
        params: { queue: "needs-you", limit: 50 },
      });
      setCandidates(Array.isArray(res.data?.candidates) ? res.data.candidates : []);
      setCounts(res.data?.counts ?? {});
      setNeedsYouTotal(res.data?.needsYouTotal ?? 0);
      setConfigured(true);
    } catch (err: any) {
      /*
        A 503 IS NOT AN ERROR TO SHOUT ABOUT HERE. Discovery is optional on a backend; before the
        lists were merged a toast was right, because the operator had clicked a tab and deserved
        to know why it was blank. Now this loads underneath the pending queue on every visit to
        the admin page, so an unconfigured backend would have shouted at them for arriving.
      */
      if (err?.response?.status === 503) {
        setConfigured(false);
      } else {
        toast.error(err?.response?.data?.error ?? err?.response?.data?.message
                    ?? "Could not load searched-for people.");
      }
      setCandidates([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    axios.get(`${API_BASE}/api/admin/discovery/metrics`, { params: { days: 7 } })
      .then((res) => setMetrics(res.data ?? null))
      .catch(() => setMetrics(null));
  }, []);

  /** Opens one candidate in full. The list carries a summary; this reads the detail endpoint. */
  const openCandidate = useCallback(async (id: number) => {
    try {
      const res = await axios.get(`${API_BASE}/api/admin/discovery/candidates/${id}`);
      setOpen(res.data);
    } catch {
      toast.error("Could not load that candidate.");
    }
  }, []);

  const closeCandidate = useCallback(() => setOpen(null), []);

  /**
   * One action, one place.
   *
   * A 409 is not a failure to report as an error: it means somebody else got there first, so it
   * says so plainly and reloads rather than leaving a stale screen the operator will press again.
   */
  const act = useCallback(async (
    id: number, path: string, body: Record<string, unknown>, done: string,
  ) => {
    setBusy(true);
    try {
      await axios.post(`${API_BASE}/api/admin/discovery/candidates/${id}/${path}`, body);
      toast.success(done);
      await load();
      /*
        REOPEN ONLY IF IT WAS OPEN. The actions are on the card now, so most of them are pressed
        with nothing expanded, and reopening would expand a card the operator never opened.
      */
      setOpen((wasOpen) => {
        if (wasOpen && wasOpen.id === id) void openCandidate(id);
        return wasOpen;
      });
    } catch (err: any) {
      const status = err?.response?.status;
      /*
        BOTH KEYS. `ManagersHandler.handleError` renders a ServiceException as {"message": ...},
        while this handler's own body validation renders {"error": ...}. Reading only one of them
        showed a generic "that did not work" in place of every reason the server gave - including
        the 409 that tells an operator somebody else got there first, which is the one message on
        this screen that must not be swallowed. Found by the HTTP journey test.
      */
      const message = err?.response?.data?.error ?? err?.response?.data?.message;
      if (status === 409) {
        toast.error(message || "That changed while you were looking at it. Reloaded.");
        await load();
        setOpen((wasOpen) => {
          if (wasOpen && wasOpen.id === id) void openCandidate(id);
          return wasOpen;
        });
      } else {
        toast.error(message || "That did not work.");
      }
    } finally {
      setBusy(false);
    }
  }, [load, openCandidate]);

  const ask = useCallback((label: string): string | null => {
    const typed = window.prompt(label);
    return typed && typed.trim() ? typed.trim() : null;
  }, []);

  return {
    candidates, counts, needsYouTotal, loading, configured,
    open, openCandidate, closeCandidate, act, ask, busy, reload: load, metrics,
  };
}

/**
 * The drop-down inside one queue card: what it says, what built it, what was found, what has been
 * decided, and the acts that are not the two obvious ones.
 *
 * @param showPrimaryActions false when the card itself already carries Publish, Dismiss and
 *   "this is an existing manager". Those three are on the card for the same reason Approve and
 *   Reject are on a submission's card: they are the decision, and needing to expand a row before
 *   you may take it is the difference in feel the one-list consolidation was asked to remove.
 *   The rarer acts stay in here, because combining, splitting and holding are things nobody should
 *   do without having read the row first.
 */
export function CandidateDetail({
  candidate, busy, onClose, onAct, ask, showPrimaryActions = true,
}: {
  candidate: Candidate;
  busy: boolean;
  onClose: () => void;
  onAct: (path: string, body: Record<string, unknown>, done: string) => Promise<void>;
  ask: (label: string) => string | null;
  showPrimaryActions?: boolean;
}) {
  const [chosen, setChosen] = useState<number[]>([]);
  const revision = candidate.revision;

  return (
    <div className="rounded-lg border-2 border-primary bg-card p-4 space-y-4"
         data-testid="discovery-detail">
      <div className="flex items-start gap-2">
        <h3 className="text-lg font-semibold">
          Candidate {candidate.id}{" "}
          <span className="text-sm font-normal text-muted-foreground">
            revision {revision} · {candidate.state.replace(/_/g, " ")}
          </span>
        </h3>
        <button onClick={onClose} className="ml-auto text-sm text-muted-foreground hover:underline">
          Close
        </button>
      </div>

      {/* ── fields with provenance ─────────────────────────────────────── */}
      <div>
        <h4 className="mb-1 text-sm font-medium">What it says, and where each value came from</h4>
        <table className="w-full text-sm">
          <tbody>
            {FIELD_ORDER.filter((f) => candidate.fields?.[f]).map((f) => {
              const field = candidate.fields[f];
              return (
                <tr key={f} className="border-t border-border align-top">
                  <td className="w-24 py-1 text-muted-foreground">{f}</td>
                  <td className="py-1 font-medium">
                    {field.value || "not set"}
                    {field.conflict && (
                      <span className="ml-2 rounded bg-destructive/10 px-1.5 text-xs text-destructive">
                        conflict
                      </span>
                    )}
                    {(field.variants ?? 1) > 1 && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {field.variants} values seen
                      </span>
                    )}
                    {field.previousValue && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        was &ldquo;{field.previousValue}&rdquo;
                      </span>
                    )}
                    <div className="text-xs text-muted-foreground">{field.because}</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/*
        THE SEARCHES ARE NOT DRAWN HERE. They are cards inside the queue card, above this panel,
        because that is where they were asked for: "the cards that make up the consolidated view
        should be WITHIN the consolidated view card as drop down cards". Drawing them here as well
        would put the same list on screen twice.
      */}

      {/* ── what was found ────────────────────────────────────────────── */}
      <details open>
        <summary className="cursor-pointer text-sm font-medium">
          {candidate.evidence?.length ?? 0} evidence row
          {(candidate.evidence?.length ?? 0) === 1 ? "" : "s"}
        </summary>
        <ul className="mt-1 space-y-2 text-xs">
          {(candidate.evidence ?? []).map((e) => (
            <li key={e.id} className="rounded border border-border p-2"
                data-testid={`discovery-evidence-${e.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded px-1.5 font-medium ${
                  e.validates
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : "bg-muted text-muted-foreground"
                }`}>
                  {e.validates ? "counts as support" : "does not count"}
                </span>
                <span className="text-muted-foreground">{e.claimKind}</span>
                <span className="text-muted-foreground">{e.outcome}</span>
                {e.verification && (
                  <span className="text-muted-foreground">{e.verification}</span>
                )}
                {e.source === "imported_verdict" && (
                  <span className="rounded bg-muted px-1.5">imported, nothing retrieved</span>
                )}
              </div>
              {e.url && (
                <a href={e.url} target="_blank" rel="noopener noreferrer"
                   className="block truncate text-primary hover:underline">
                  {e.url}
                </a>
              )}
              {e.excerpt && <p className="mt-1 text-muted-foreground">{e.excerpt}</p>}
            </li>
          ))}
        </ul>
      </details>

      {/* ── every decision ───────────────────────────────────────────── */}
      <details>
        <summary className="cursor-pointer text-sm font-medium">
          {candidate.decisions?.length ?? 0} decision
          {(candidate.decisions?.length ?? 0) === 1 ? "" : "s"}
        </summary>
        <ul className="mt-1 space-y-1 text-xs">
          {(candidate.decisions ?? []).map((d, i) => (
            <li key={i} className="border-t border-border pt-1">
              <span className="font-medium">{d.action}</span>
              <span className="ml-1 text-muted-foreground">
                by {d.decidedBy}{d.admin ? ` (${d.admin})` : ""} at revision {d.atRevision}
                {d.shadow ? " · SHADOW, not an act" : ""}
              </span>
              <div className="text-muted-foreground">{d.reason}</div>
            </li>
          ))}
        </ul>
      </details>

      {/* ── the actions ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        {showPrimaryActions && (<>
        <button
          disabled={busy}
          data-testid="discovery-publish"
          onClick={() => onAct("publish", { revision, note: ask("Why publish this?") },
                              "Published.")}
          className="rounded bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
        >
          Publish
        </button>
        <button
          disabled={busy}
          data-testid="discovery-dismiss"
          onClick={() => onAct("dismiss", { revision, note: ask("Why dismiss this?") },
                              "Dismissed.")}
          className="rounded border border-border px-3 py-1.5 text-sm disabled:opacity-50"
        >
          Dismiss
        </button>
        <button
          disabled={busy}
          data-testid="discovery-associate"
          onClick={() => {
            const id = ask("Which existing manager id is this?");
            if (!id) return;
            onAct("associate", { revision, managerId: Number(id) },
                  "Closed against that manager.");
          }}
          className="rounded border border-border px-3 py-1.5 text-sm disabled:opacity-50"
        >
          This is an existing manager
        </button>
        </>)}
        {candidate.combinedIntoCandidateId == null ? (
          <button
            disabled={busy}
            data-testid="discovery-combine"
            onClick={() => {
              const id = ask("Combine into which candidate id?");
              if (!id) return;
              onAct("combine", { revision, survivorId: Number(id) }, "Combined.");
            }}
            className="rounded border border-border px-3 py-1.5 text-sm disabled:opacity-50"
          >
            Combine into…
          </button>
        ) : (
          <button
            disabled={busy}
            data-testid="discovery-uncombine"
            onClick={() => onAct("uncombine", {}, "Combine undone.")}
            className="rounded border border-border px-3 py-1.5 text-sm disabled:opacity-50"
          >
            Undo combine into {candidate.combinedIntoCandidateId}
          </button>
        )}
        <button
          disabled={busy || chosen.length === 0}
          data-testid="discovery-split"
          onClick={() => onAct("split", { observationIds: chosen },
                               "Split out, and this one is held.")}
          className="rounded border border-border px-3 py-1.5 text-sm disabled:opacity-50"
          title={chosen.length === 0
            ? "Tick the observations that are about somebody else"
            : undefined}
        >
          Split out {chosen.length} observation{chosen.length === 1 ? "" : "s"}
        </button>
        {candidate.lockedBy ? (
          <button
            disabled={busy}
            data-testid="discovery-unlock"
            onClick={() => onAct("unlock", {}, "Handed back.")}
            className="ml-auto rounded border border-border px-3 py-1.5 text-sm disabled:opacity-50"
          >
            Hand back
          </button>
        ) : (
          <button
            disabled={busy}
            data-testid="discovery-lock"
            onClick={() => onAct("lock", { note: ask("A note for whoever looks next") },
                                 "Held.")}
            className="ml-auto rounded border border-border px-3 py-1.5 text-sm disabled:opacity-50"
          >
            Hold this
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Publishing overrides the policy, never the gates: a suppressed identity or a figure on the
        high-profile list is refused whoever asks. Past the seven-day window a split separates the
        candidate going forward; the original searches cannot be reassigned, because the text is
        gone.
      </p>
    </div>
  );
}

/**
 * THE SEARCHES THAT MADE THE CONSOLIDATED VIEW, each its own small drop-down, below it.
 *
 * Asked for in these words: "below the consolidated view, there should be individual cards I can
 * drop down showing me the info I need regarding that search, and it should look EXACTLY like the
 * admin panel queue cards that existed before. WE DO NOT NEED TO RE-INVENT THAT." Then, on seeing
 * them: "make those each drop downs smaller - why is it so large? And make the fields inside of
 * them APPEAR THE SAME WAY THIS TILE LOOKS."
 *
 * So: the collapsed row is one short line, because a stack of five of these lives inside another
 * card and five full-height headers push the decision off the screen. Opening one shows that
 * search laid out as the tile lays a person out - the employer's mark, the name in bold, "title at
 * company" beneath it, then where and when - rather than as a table of keys, which is the same
 * information in a shape nobody reads.
 *
 * <h2>Several open at once, deliberately</h2>
 *
 * "There needs to be the ability to show more than one of them within that one card." Each row
 * owns its own flag, so two spellings can be read side by side, which is the whole reason anybody
 * opens these.
 */
export function SearchList({
  observations, chosen, onChoose,
}: {
  observations: Observation[];
  chosen: number[];
  onChoose: (next: number[]) => void;
}) {
  const [open, setOpen] = useState<number[]>([]);
  const n = observations.length;

  return (
    <div className="space-y-1.5" data-testid="search-list">
      <p className="text-xs font-medium text-muted-foreground">
        {n} search{n === 1 ? "" : "es"} built this
      </p>
      {observations.map((o, i) => {
        const key = o.id ?? i;
        const expanded = open.includes(key);
        const payload = (o as any).payload as Record<string, string | null> | undefined;
        const where = [payload?.state, payload?.country].filter(Boolean).join(", ");
        const when = new Date(o.observedAt);

        return (
          <div key={key} data-testid="search-card"
               className="rounded-lg border border-border bg-muted/20">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? open.filter((x) => x !== key) : [...open, key])}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left"
            >
              <span className="truncate text-xs font-medium text-foreground">
                {payload?.name || o.kind.replace(/_/g, " ")}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {payload?.company || "no employer typed"}
              </span>
              <span className="ml-auto flex-shrink-0 text-xs text-muted-foreground">
                {when.toLocaleDateString()}
              </span>
              {expanded
                ? <ChevronUp size={12} className="flex-shrink-0 text-muted-foreground" />
                : <ChevronDown size={12} className="flex-shrink-0 text-muted-foreground" />}
            </button>

            {expanded && (
              <div className="border-t border-border px-3 py-2.5">
                {o.payloadExpired ? (
                  <p className="text-xs text-muted-foreground" data-testid="search-text-expired">
                    What this search said was deleted after seven days. That it happened, when, and
                    which fields it bore on are kept.
                  </p>
                ) : (
                  /*
                    THE TILE'S OWN LAYOUT, one size down: mark, bold name, "title at company",
                    where, when. The same reading order as the card this sits inside, so moving
                    between the consolidated answer and one search that fed it does not mean
                    re-learning where to look.
                  */
                  <div data-testid="search-text">
                    <div className="flex items-center gap-2">
                      <CompanyLogoImg company={payload?.company || "?"} sizeClass="h-5 w-5" eager />
                      <span className="text-sm font-bold text-foreground">
                        {payload?.name || "no name typed"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {payload?.title || "no title typed"}
                      {payload?.company ? ` at ${payload.company}` : ""}
                    </p>
                    {where && <p className="text-xs text-muted-foreground">{where}</p>}
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {o.kind.replace(/_/g, " ")} · {when.toLocaleDateString()} at{" "}
                      {when.toLocaleTimeString()}
                    </p>
                  </div>
                )}
                {o.id != null && (
                  <label className="mt-2 flex items-center gap-1.5 border-t border-border pt-2 text-[11px] text-muted-foreground">
                    <input
                      type="checkbox"
                      data-testid={`discovery-observation-${o.id}`}
                      checked={chosen.includes(o.id)}
                      onChange={(e) => onChoose(
                        e.target.checked
                          ? [...chosen, o.id as number]
                          : chosen.filter((x) => x !== o.id))}
                    />
                    This search is about somebody else
                  </label>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
