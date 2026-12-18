import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import API_BASE from "@/lib/api";
import { CheckCircle, RotateCcw, Sparkles } from "lucide-react";

/**
 * Job titles the product does not recognise, and what an admin decides about them.
 *
 * <h2>Why a person is in this loop at all</h2>
 *
 * Everything above this panel is deterministic and lives in the database: acronyms are expanded,
 * departments are reordered, and a title whose normalised form matches the catalogue is stored in
 * the catalogue's own spelling. What no rule can decide is whether an unrecognised spelling MEANS
 * something already in the catalogue. "Software Engineer Manager" is "Software Engineering
 * Manager". "Chief Executive" is not "Executive Chef", and trigram similarity scored that pair at
 * 0.72 - above any threshold worth having.
 *
 * So the model proposes and an admin decides. A proposal changes nothing at all.
 *
 * <h2>Three answers, and the third is a real answer</h2>
 *
 *   existing      this spelling means a title the catalogue already holds
 *   new           a title the catalogue was simply missing
 *   insufficient  it could not be told
 *
 * The model is never forced to choose, because a wrong "existing" rewrites the job title of every
 * real person carrying that spelling while an "insufficient" costs one admin one look.
 *
 * <h2>Deciding and applying are separate, on purpose</h2>
 *
 * A decision governs every FUTURE write and takes effect at once. Rewriting the rows already
 * stored is a second step, because it can touch thousands of them - so it shows a preview first,
 * and the apply quotes back a fingerprint of exactly the rows that preview covered. If anything in
 * that set has changed since, the apply is refused rather than silently applied to a different
 * set.
 */

interface Candidate {
  title: string;
  usageCount: number;
  score: number;
}

interface Alias {
  key: string;
  recommendation: "existing" | "new" | "insufficient";
  state: "proposed" | "approved" | "rejected" | "retired" | "promoted";
  source: "ai" | "manual";
  canonicalTitle: string | null;
  proposedTitle: string | null;
  rationale: string | null;
  model: string | null;
  promptVersion: number;
  candidates: { offered?: Candidate[] } | null;
  classificationCarried: boolean;
  decidedAt: string | null;
  createdAt: string;
}

interface Preview {
  key: string;
  target: string;
  affectedRows: number;
  managers: number;
  interviews: number;
  fingerprint: string;
  sample: Array<{ id: string; name: string; company: string; title: string; status: string }>;
  classification: {
    fromFamily: string | null;
    fromSeniority: string | null;
    fromSource: string | null;
    toFamily: string | null;
    toSeniority: string | null;
    toSource: string | null;
  };
}

interface Application {
  source: string;
  rowId: string;
  oldTitle: string;
  newTitle: string;
  outcome: "applied" | "reverted" | "superseded";
  revertedTo: string | null;
  appliedAt: string | null;
}

const STATE_LABEL: Record<Alias["state"], string> = {
  proposed: "Awaiting your decision",
  approved: "In force",
  promoted: "Added to the title list",
  rejected: "Rejected",
  retired: "Withdrawn",
};

export function JobTitleAliases() {
  const [aliases, setAliases] = useState<Alias[]>([]);
  const [loading, setLoading] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editedTitle, setEditedTitle] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<Record<string, Preview>>({});
  const [history, setHistory] = useState<Record<string, Application[]>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/api/admin/job-titles/aliases`);
      setAliases(Array.isArray(res.data?.aliases) ? res.data.aliases : []);
    } catch {
      toast.error("Could not load title recommendations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  /*
    The pass costs money, so what came back is reported rather than summarised away: a run that
    asked nothing because the AI switch is off must not look like a run that found nothing.
  */
  const runPass = async (path: "resolve" | "refresh") => {
    setResolving(true);
    try {
      const res = await axios.post(`${API_BASE}/api/admin/job-titles/aliases/${path}`, {});
      const asked = res.data?.asked ?? 0;
      const failed = res.data?.failed ?? 0;
      const skipped = res.data?.skipped ?? 0;
      const paused = (res.data?.titles ?? []).some((t: any) => t.status === "ai_paused");
      if (paused) {
        toast.error("AI processing is switched off, so nothing was asked.");
      } else if (asked === 0 && skipped === 0 && failed === 0) {
        toast.success("Nothing left to ask about.");
      } else {
        toast.success(
          `${asked} ${asked === 1 ? "title" : "titles"} resolved` +
          (skipped ? `, ${skipped} skipped` : "") +
          (failed ? `, ${failed} failed` : ""));
      }
      await load();
    } catch (err: any) {
      toast.error(err?.response?.status === 503
        ? "Title resolution is not configured on this deployment."
        : "The resolution pass failed.");
    } finally {
      setResolving(false);
    }
  };

  const decide = async (alias: Alias, decision: "approved" | "rejected", title?: string) => {
    setBusyKey(alias.key);
    try {
      const res = await axios.post(`${API_BASE}/api/admin/job-titles/aliases/decision`,
        { key: alias.key, decision, title });
      if (decision === "rejected") {
        toast.success("Recommendation rejected. Nothing was changed.");
      } else if (res.data?.state === "promoted") {
        toast.success(`"${res.data.title}" added to the title list.`);
      } else {
        toast.success(`New profiles typed that way will now read "${res.data?.title}".`);
      }
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? "Could not record that decision.");
    } finally {
      setBusyKey(null);
    }
  };

  const loadPreview = async (alias: Alias) => {
    setBusyKey(alias.key);
    try {
      const res = await axios.get(`${API_BASE}/api/admin/job-titles/aliases/preview`,
        { params: { key: alias.key } });
      setPreview(prev => ({ ...prev, [alias.key]: res.data }));
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? "Could not work out what this would change.");
    } finally {
      setBusyKey(null);
    }
  };

  const apply = async (alias: Alias) => {
    const p = preview[alias.key];
    if (!p) return;
    setBusyKey(alias.key);
    try {
      const res = await axios.post(`${API_BASE}/api/admin/job-titles/aliases/apply`,
        { key: alias.key, fingerprint: p.fingerprint });
      if (res.data?.applied === false && res.data?.reason === "stale_preview") {
        /*
          The affected rows changed while the admin was reading. Not retried behind their back:
          they approved a set of rows and this is no longer that set.
        */
        toast.error("Those profiles have changed since this preview. Preview it again.");
        await loadPreview(alias);
        return;
      }
      toast.success(`${res.data?.rows ?? 0} rewritten to "${res.data?.title}".`);
      setPreview(prev => { const next = { ...prev }; delete next[alias.key]; return next; });
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? "Could not apply that title.");
    } finally {
      setBusyKey(null);
    }
  };

  const retire = async (alias: Alias) => {
    setBusyKey(alias.key);
    try {
      const res = await axios.post(`${API_BASE}/api/admin/job-titles/aliases/retire`,
        { key: alias.key });
      const back = (res.data?.reverted ?? 0) + (res.data?.housedReverted ?? 0);
      const review = res.data?.needsReview ?? 0;
      toast.success(`Withdrawn. ${back} put back` +
        (review ? `, ${review} need a look` : "") + ".");
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? "Could not withdraw that alias.");
    } finally {
      setBusyKey(null);
    }
  };

  const loadHistory = async (alias: Alias) => {
    setBusyKey(alias.key);
    try {
      const res = await axios.get(`${API_BASE}/api/admin/job-titles/aliases/applications`,
        { params: { key: alias.key } });
      setHistory(prev => ({ ...prev, [alias.key]: res.data?.applications ?? [] }));
    } catch {
      toast.error("Could not load the history.");
    } finally {
      setBusyKey(null);
    }
  };

  const proposals = aliases.filter(a => a.state === "proposed");
  const decided   = aliases.filter(a => a.state !== "proposed");

  return (
    <div className="space-y-6" data-testid="job-title-aliases">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-background p-4">
        <p className="text-sm text-muted-foreground">
          Titles people typed that the list does not recognise. Nothing here changes a profile
          until you decide.
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            onClick={() => runPass("resolve")}
            disabled={resolving}
            data-testid="resolve-titles"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            <Sparkles size={15} />
            {resolving ? "Working..." : "Find matches"}
          </button>
          <button
            onClick={() => runPass("refresh")}
            disabled={resolving}
            data-testid="refresh-titles"
            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            <RotateCcw size={15} />
            Re-check proposals
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : aliases.length === 0 ? (
        <div className="rounded-2xl border border-border bg-background p-8 text-center">
          <CheckCircle size={32} className="mx-auto mb-3 text-accent" />
          <p className="text-muted-foreground">
            No title recommendations yet. Press "Find matches" to look at the titles in use.
          </p>
        </div>
      ) : (
        <>
          {proposals.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Awaiting your decision</h3>
              {proposals.map(alias => (
                <AliasCard
                  key={alias.key}
                  alias={alias}
                  busy={busyKey === alias.key}
                  editedTitle={editedTitle[alias.key] ?? alias.proposedTitle ?? ""}
                  onEditTitle={(v) => setEditedTitle(prev => ({ ...prev, [alias.key]: v }))}
                  onDecide={decide}
                  onPreview={loadPreview}
                  onApply={apply}
                  onRetire={retire}
                  onHistory={loadHistory}
                  preview={preview[alias.key]}
                  history={history[alias.key]}
                />
              ))}
            </div>
          )}
          {decided.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Decided</h3>
              {decided.map(alias => (
                <AliasCard
                  key={alias.key}
                  alias={alias}
                  busy={busyKey === alias.key}
                  editedTitle={editedTitle[alias.key] ?? alias.proposedTitle ?? ""}
                  onEditTitle={(v) => setEditedTitle(prev => ({ ...prev, [alias.key]: v }))}
                  onDecide={decide}
                  onPreview={loadPreview}
                  onApply={apply}
                  onRetire={retire}
                  onHistory={loadHistory}
                  preview={preview[alias.key]}
                  history={history[alias.key]}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function AliasCard({
  alias, busy, editedTitle, onEditTitle, onDecide, onPreview, onApply, onRetire, onHistory,
  preview, history,
}: {
  alias: Alias;
  busy: boolean;
  editedTitle: string;
  onEditTitle: (v: string) => void;
  onDecide: (a: Alias, d: "approved" | "rejected", title?: string) => void;
  onPreview: (a: Alias) => void;
  onApply: (a: Alias) => void;
  onRetire: (a: Alias) => void;
  onHistory: (a: Alias) => void;
  preview?: Preview;
  history?: Application[];
}) {
  const offered = alias.candidates?.offered ?? [];
  const accepted = alias.state === "approved" || alias.state === "promoted";

  return (
    <div
      data-testid="alias-row"
      data-alias-key={alias.key}
      data-alias-state={alias.state}
      className="rounded-2xl border border-border bg-background p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-foreground" data-testid="alias-title">
            {alias.key}
          </p>
          <p className="text-xs text-muted-foreground">
            {STATE_LABEL[alias.state]}
            {alias.source === "manual" && alias.state !== "proposed" && " · decided by an admin"}
            {alias.model && ` · ${alias.model}`}
          </p>
        </div>
        {accepted && (
          <span
            data-testid="alias-target"
            className="shrink-0 rounded-full bg-accent/10 px-3 py-1 text-xs font-medium text-accent"
          >
            {alias.canonicalTitle ?? alias.proposedTitle}
          </span>
        )}
      </div>

      {alias.rationale && (
        <p className="mt-2 text-sm text-muted-foreground" data-testid="alias-rationale">
          {alias.rationale}
        </p>
      )}

      {alias.state === "proposed" && (
        <div className="mt-3 space-y-3">
          {alias.recommendation === "existing" && alias.canonicalTitle && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onDecide(alias, "approved")}
                disabled={busy}
                data-testid="alias-use-existing"
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                Use "{alias.canonicalTitle}"
              </button>
              <button
                onClick={() => onDecide(alias, "rejected")}
                disabled={busy}
                data-testid="alias-reject"
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                Leave it alone
              </button>
            </div>
          )}

          {alias.recommendation === "new" && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-muted-foreground">
                Add to the title list as
              </label>
              <input
                value={editedTitle}
                onChange={e => onEditTitle(e.target.value)}
                data-testid="alias-proposed-title"
                className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => onDecide(alias, "approved", editedTitle)}
                  disabled={busy || !editedTitle.trim()}
                  data-testid="alias-accept-new"
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  Add to title list
                </button>
                <button
                  onClick={() => onDecide(alias, "rejected")}
                  disabled={busy}
                  data-testid="alias-reject"
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
                >
                  Leave it alone
                </button>
              </div>
            </div>
          )}

          {alias.recommendation === "insufficient" && (
            <div className="space-y-2">
              {/*
                NOT A FAILURE, and not presented as one. The model was asked and said it could not
                tell, which is the answer that protects the people whose titles would otherwise be
                rewritten on a guess. An admin can still decide by hand, with the same control.
              */}
              <label className="block text-xs font-medium text-muted-foreground">
                No match was confident enough. Add it to the list yourself, or leave it.
              </label>
              <input
                value={editedTitle}
                onChange={e => onEditTitle(e.target.value)}
                data-testid="alias-proposed-title"
                placeholder="Title to add"
                className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => onDecide(alias, "approved", editedTitle)}
                  disabled={busy || !editedTitle.trim()}
                  data-testid="alias-accept-new"
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  Add to title list
                </button>
                <button
                  onClick={() => onDecide(alias, "rejected")}
                  disabled={busy}
                  data-testid="alias-reject"
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
                >
                  Leave it alone
                </button>
              </div>
            </div>
          )}

          {offered.length > 0 && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer" data-testid="alias-candidates-toggle">
                {offered.length} {offered.length === 1 ? "title was" : "titles were"} considered
              </summary>
              <ul className="mt-2 space-y-1">
                {offered.map(c => (
                  <li key={c.title} data-testid="alias-candidate">
                    {c.title} · {c.usageCount} in use · {c.score.toFixed(2)} similar
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {accepted && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => onPreview(alias)}
              disabled={busy}
              data-testid="alias-preview"
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
            >
              What would this change?
            </button>
            {alias.state === "approved" && (
              <button
                onClick={() => onRetire(alias)}
                disabled={busy}
                data-testid="alias-retire"
                className="rounded-lg border border-destructive/40 px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
              >
                Withdraw and put back
              </button>
            )}
            <button
              onClick={() => onHistory(alias)}
              disabled={busy}
              data-testid="alias-history"
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
            >
              History
            </button>
          </div>

          {preview && (
            <div className="rounded-xl border border-border bg-muted/40 p-3" data-testid="alias-preview-panel">
              <p className="text-sm text-foreground">
                <span data-testid="alias-affected">{preview.affectedRows}</span>{" "}
                {preview.affectedRows === 1 ? "record" : "records"} would read "{preview.target}"
                {preview.interviews > 0 && ` (${preview.managers} profiles, ${preview.interviews} interviews)`}
              </p>
              {preview.classification.fromFamily && !preview.classification.toFamily && (
                <p className="mt-1 text-xs text-muted-foreground">
                  The role family and seniority set by hand would move with it.
                </p>
              )}
              {preview.classification.fromFamily && preview.classification.toFamily
                && preview.classification.fromFamily !== preview.classification.toFamily && (
                <p className="mt-1 text-xs text-muted-foreground" data-testid="alias-classification-clash">
                  Both titles are already classified, and differently
                  ({preview.classification.fromFamily} against {preview.classification.toFamily}).
                  The new one keeps its own.
                </p>
              )}
              {preview.sample.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {preview.sample.map(s => (
                    <li key={s.id} data-testid="alias-preview-sample">
                      {s.name} · {s.company} · {s.title}
                    </li>
                  ))}
                </ul>
              )}
              {preview.affectedRows > 0 && (
                <button
                  onClick={() => onApply(alias)}
                  disabled={busy}
                  data-testid="alias-apply"
                  className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  Rewrite {preview.affectedRows} {preview.affectedRows === 1 ? "record" : "records"}
                </button>
              )}
            </div>
          )}

          {history && (
            <div className="rounded-xl border border-border bg-muted/40 p-3" data-testid="alias-history-panel">
              {history.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  This has never been applied to stored records.
                </p>
              ) : (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {history.map(h => (
                    <li key={`${h.source}-${h.rowId}`} data-testid="alias-history-row">
                      {h.oldTitle} → {h.newTitle} · {h.outcome}
                      {h.outcome === "reverted" && h.revertedTo && ` to "${h.revertedTo}"`}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
