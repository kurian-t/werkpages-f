import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import API_BASE from "@/lib/api";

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

interface Candidate {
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
}

interface Observation {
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

export function DiscoveryQueue() {
  const [queue, setQueue] = useState<Queue>("needs-you");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [needsYouTotal, setNeedsYouTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<Candidate | null>(null);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (which: Queue) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/api/admin/discovery/candidates`, {
        params: { queue: which, limit: 50 },
      });
      setCandidates(Array.isArray(res.data?.candidates) ? res.data.candidates : []);
      setCounts(res.data?.counts ?? {});
      setNeedsYouTotal(res.data?.needsYouTotal ?? 0);
    } catch (err: any) {
      if (err?.response?.status === 503) {
        toast.error("Manager discovery is not configured on this backend.");
      } else {
        toast.error(err?.response?.data?.error ?? err?.response?.data?.message
                    ?? "Could not load the discovery queue.");
      }
      setCandidates([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(queue); }, [queue, load]);

  useEffect(() => {
    axios.get(`${API_BASE}/api/admin/discovery/metrics`, { params: { days: 7 } })
      .then((res) => setMetrics(res.data ?? null))
      .catch(() => setMetrics(null));
  }, []);

  /** Opens one candidate in full. The list carries a summary; this reads the detail endpoint. */
  const openCandidate = async (id: number) => {
    try {
      const res = await axios.get(`${API_BASE}/api/admin/discovery/candidates/${id}`);
      setOpen(res.data);
    } catch {
      toast.error("Could not load that candidate.");
    }
  };

  /**
   * One action, one place.
   *
   * A 409 is not a failure to report as an error: it means somebody else got there first, so it
   * says so plainly and reloads rather than leaving a stale screen the operator will press again.
   */
  const act = async (path: string, body: Record<string, unknown>, done: string) => {
    if (!open) return;
    setBusy(true);
    try {
      await axios.post(
        `${API_BASE}/api/admin/discovery/candidates/${open.id}/${path}`, body);
      toast.success(done);
      await load(queue);
      await openCandidate(open.id);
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
        toast.error(message || "That candidate changed while you were looking at it. Reloaded.");
        await load(queue);
        await openCandidate(open.id);
      } else {
        toast.error(message || "That did not work.");
      }
    } finally {
      setBusy(false);
    }
  };

  const ask = (label: string): string | null => {
    const typed = window.prompt(label);
    return typed && typed.trim() ? typed.trim() : null;
  };

  return (
    <div className="space-y-4" data-testid="discovery-queue">
      {/* ── the one number worth putting beside the queue ──────────────── */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
        <span className="text-sm font-medium">
          Needs you:{" "}
          <span data-testid="discovery-needs-you-total" className="font-bold">
            {needsYouTotal}
          </span>
        </span>
        {Object.entries(counts).map(([state, n]) => (
          <span key={state} className="text-xs text-muted-foreground">
            {state.replace(/_/g, " ")}: {n}
          </span>
        ))}
        {metrics && (
          <span className="ml-auto text-xs text-muted-foreground"
                data-testid="discovery-metrics">
            {String(metrics.escalationRate ?? "")
              ? `escalation ${metrics.escalationRate}` : ""}
            {metrics.spendCentsToday != null
              ? ` · spent today ${metrics.spendCentsToday}c` : ""}
          </span>
        )}
      </div>

      {/* ── the three lists ───────────────────────────────────────────── */}
      <div className="flex gap-2 border-b border-border">
        {([
          ["needs-you", "Needs you"],
          ["awaiting", "Awaiting"],
          ["resolved", "Resolved"],
        ] as [Queue, string][]).map(([key, label]) => (
          <button
            key={key}
            data-testid={`discovery-tab-${key}`}
            onClick={() => { setOpen(null); setQueue(key); }}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              queue === key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
        <button
          onClick={() => {
            const name = ask("Suppress which name? (exactly as it should never be rebuilt)");
            if (!name) return;
            const company = window.prompt("At which employer? Blank for every employer.") || null;
            axios.post(`${API_BASE}/api/admin/discovery/suppressions`, {
              name, company, reason: "removal_request",
            })
              .then(() => { toast.success("Erased and suppressed."); load(queue); })
              .catch((e) => toast.error(e?.response?.data?.error
                                        ?? e?.response?.data?.message
                                        ?? "That did not work."));
          }}
          className="ml-auto px-3 py-2 text-sm text-destructive hover:underline"
          data-testid="discovery-suppress"
        >
          Honour a removal request
        </button>
      </div>

      {loading && <p className="text-sm text-muted-foreground">Loading…</p>}

      {!loading && candidates.length === 0 && (
        <p className="text-sm text-muted-foreground" data-testid="discovery-empty">
          {queue === "needs-you"
            ? "Nothing needs a person. That is the number this is for."
            : "Nothing here."}
        </p>
      )}

      <div className="space-y-2">
        {candidates.map((c) => (
          <button
            key={c.id}
            data-testid={`discovery-candidate-${c.id}`}
            onClick={() => openCandidate(c.id)}
            className="block w-full rounded-lg border border-border bg-card p-3 text-left hover:border-primary"
          >
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium">{c.fields?.name?.value || "(no name)"}</span>
              <span className="text-sm text-muted-foreground">
                {c.fields?.title?.value || "no title"} &middot; {c.fields?.company?.value || "no employer"}
              </span>
              <span className="ml-auto rounded bg-muted px-2 py-0.5 text-xs">
                {c.state.replace(/_/g, " ")}
              </span>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {c.distinctSessions} sitting{c.distinctSessions === 1 ? "" : "s"}
              {" · identity "}{c.confidences?.identity ?? "low"}
              {" · duplicate "}{c.confidences?.duplicate ?? "low"}
              {c.lockedBy ? ` · held: ${c.lockedAction ?? "held"}` : ""}
            </div>
          </button>
        ))}
      </div>

      {open && (
        <CandidateDetail
          candidate={open}
          busy={busy}
          onClose={() => setOpen(null)}
          onAct={act}
          ask={ask}
        />
      )}
    </div>
  );
}

function CandidateDetail({
  candidate, busy, onClose, onAct, ask,
}: {
  candidate: Candidate;
  busy: boolean;
  onClose: () => void;
  onAct: (path: string, body: Record<string, unknown>, done: string) => Promise<void>;
  ask: (label: string) => string | null;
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

      {/* ── what built it ─────────────────────────────────────────────── */}
      <details open>
        <summary className="cursor-pointer text-sm font-medium">
          {candidate.observations?.length ?? 0} observation
          {(candidate.observations?.length ?? 0) === 1 ? "" : "s"}
        </summary>
        <ul className="mt-1 space-y-1 text-xs">
          {(candidate.observations ?? []).map((o, i) => (
            <li key={o.id ?? i} className="flex items-center gap-2">
              {o.id != null && (
                <input
                  type="checkbox"
                  data-testid={`discovery-observation-${o.id}`}
                  checked={chosen.includes(o.id)}
                  onChange={(e) => setChosen(
                    e.target.checked
                      ? [...chosen, o.id as number]
                      : chosen.filter((x) => x !== o.id))}
                />
              )}
              <span className="font-medium">{o.kind}</span>
              <span className="text-muted-foreground">{o.fieldsBorne.join(", ")}</span>
              <span className="text-muted-foreground">{o.observedAt}</span>
              {o.payloadExpired && (
                /*
                  THE STATED TRADE, SHOWN RATHER THAN HIDDEN. The membership row outlives the
                  payload by design: after seven days this card can say how many observations
                  built the candidate and which fields each bore on, and cannot say what any of
                  them said.
                */
                <span className="rounded bg-muted px-1.5">text expired</span>
              )}
            </li>
          ))}
        </ul>
      </details>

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
