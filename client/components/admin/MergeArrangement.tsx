import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react";

/**
 * ARRANGING THE ROLES OF A MERGE, BEFORE IT HAPPENS.
 *
 * <p>Asked for after a job change was approved into an existing profile and the new role appeared
 * nowhere: "make the merge allow me to determine the order of the roles (which appears where in the
 * career trajectory upon merge) and also what role is current and which one is past", and then "I
 * should be able to set dates as well if the roles if i know them".
 *
 * <p>The reason an admin has to be asked is that the system genuinely cannot know. A manager record
 * asserts WHERE somebody works and never SINCE WHEN, so a job that arrives through a merge has no
 * dates to order it by and nothing that says whether it is still held. Every answer the code could
 * reach for is a guess, and the person doing the merge is usually looking at the evidence.
 *
 * <p>The list is the one the server produced by running the merge and rolling it back, so it is
 * what will exist, not a prediction. Nothing here invents a role, removes one, or merges two: it
 * only places them.
 */

export interface MergeRole {
  companyId: number;
  company: string;
  title: string;
  /** How many career history rows this one role covers. Over one, its dates cannot be edited. */
  periods: number;
  startDate: string | null;
  endDate: string | null;
  standing: "current" | "past" | "unknown" | string;
  order: number;
  from: "survivor" | "absorbed" | "both" | string;
}

/** What the merge endpoint is sent. Date fields are omitted when blank, never sent as "". */
export interface ArrangedRole {
  companyId: number;
  title: string;
  order: number;
  startDate?: string;
  endDate?: string;
  standing: string;
}

const PROVENANCE: Record<string, string> = {
  absorbed: "from the submission",
  survivor: "already on the profile",
  both:     "on both, recorded once",
};

export function MergeArrangement({
  keepName, mergeName, roles, loading, error, busy, onCancel, onConfirm,
}: {
  keepName: string;
  mergeName: string;
  roles: MergeRole[];
  loading: boolean;
  error: string | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (arranged: ArrangedRole[]) => void;
}) {
  /*
    LOCAL STATE SEEDED FROM THE SERVER, re-seeded whenever a different preview arrives.

    Keyed on the roles themselves rather than on a render count: opening the dialog for a second
    merge without re-seeding would offer the previous merge's roles, and they would be sent.
  */
  const seed = useMemo(() => roles.map((r) => ({ ...r })), [roles]);
  const [draft, setDraft] = useState<MergeRole[]>(seed);
  useEffect(() => { setDraft(seed); }, [seed]);

  const move = (index: number, by: number) => {
    const to = index + by;
    if (to < 0 || to >= draft.length) return;
    const next = [...draft];
    [next[index], next[to]] = [next[to], next[index]];
    setDraft(next);
  };

  /*
    ONE CURRENT ROLE AT MOST, enforced here as well as on the server.

    Choosing a current role un-chooses the previous one rather than letting two be marked and the
    merge refuse at the end. The server still checks, because a dialog is not a gate.
  */
  const setStanding = (index: number, standing: string) => {
    setDraft(draft.map((r, i) =>
      i === index ? { ...r, standing }
      : standing === "current" && r.standing === "current" ? { ...r, standing: "unknown" }
      : r));
  };

  const setDate = (index: number, field: "startDate" | "endDate", value: string) => {
    setDraft(draft.map((r, i) => (i === index ? { ...r, [field]: value || null } : r)));
  };

  /* A start after an end is the one combination worth refusing before the server sees it. */
  const backwards = draft.filter(
    (r) => r.startDate && r.endDate && r.startDate > r.endDate);

  const confirm = () => {
    onConfirm(draft.map((r, i) => ({
      companyId: r.companyId,
      title:     r.title,
      order:     i + 1,
      ...(r.startDate ? { startDate: r.startDate } : {}),
      ...(r.endDate   ? { endDate:   r.endDate   } : {}),
      standing:  r.standing,
    })));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        data-testid="merge-arrangement"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-background p-6 shadow-xl"
      >
        <h3 className="text-lg font-semibold text-foreground">
          Arrange the roles
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Merging <span className="font-medium text-foreground">{mergeName}</span> into{" "}
          <span className="font-medium text-foreground">{keepName}</span>. Every role below will be
          on the profile. Put them in order, oldest first, say which one they hold now, and fill in
          any dates you know.
        </p>

        {loading && (
          <p data-testid="merge-arrangement-loading"
             className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            Working out what the merge will do
          </p>
        )}

        {!loading && error && (
          <p data-testid="merge-arrangement-error"
             className="mt-6 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}

        {!loading && !error && draft.length === 0 && (
          <p data-testid="merge-arrangement-empty" className="mt-6 text-sm text-muted-foreground">
            Neither profile has a role on record, so there is nothing to arrange. Merging still
            moves the ratings.
          </p>
        )}

        {!loading && !error && draft.length > 0 && (
          <ol className="mt-5 space-y-3">
            {draft.map((r, i) => (
              <li key={`${r.companyId}:${r.title}`}
                  data-testid="merge-arrangement-role"
                  className="rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {r.title}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {r.company}
                      {PROVENANCE[r.from] ? ` · ${PROVENANCE[r.from]}` : ""}
                    </p>
                  </div>
                  {/*
                    UP AND DOWN RATHER THAN DRAG. A merge is decided once and the list is short, so
                    two buttons are the control that works with a keyboard, a screen reader and a
                    trackpad alike, without a drag library for a screen used a few times a week.
                  */}
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => move(i, -1)}
                      disabled={i === 0 || busy}
                      aria-label={`Move ${r.title} earlier`}
                      data-testid="merge-arrangement-up"
                      className="rounded-md border border-border p-1 text-foreground hover:bg-accent/10 disabled:opacity-40"
                    >
                      <ArrowUp size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, 1)}
                      disabled={i === draft.length - 1 || busy}
                      aria-label={`Move ${r.title} later`}
                      data-testid="merge-arrangement-down"
                      className="rounded-md border border-border p-1 text-foreground hover:bg-accent/10 disabled:opacity-40"
                    >
                      <ArrowDown size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-foreground">Standing</span>
                    <select
                      value={r.standing}
                      onChange={(e) => setStanding(i, e.target.value)}
                      disabled={busy}
                      data-testid="merge-arrangement-standing"
                      aria-label={`Standing of ${r.title}`}
                      className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
                    >
                      <option value="current">Current role</option>
                      <option value="past">Past role</option>
                      {/* Says nothing, and is the default, because declining to answer is not the
                          same as saying they have left. */}
                      <option value="unknown">Not sure</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-foreground">Started</span>
                    <input
                      type="date"
                      value={r.startDate ?? ""}
                      onChange={(e) => setDate(i, "startDate", e.target.value)}
                      disabled={busy || r.periods > 1}
                      data-testid="merge-arrangement-start"
                      aria-label={`Start date of ${r.title}`}
                      className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground disabled:opacity-50"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-foreground">Ended</span>
                    <input
                      type="date"
                      value={r.endDate ?? ""}
                      onChange={(e) => setDate(i, "endDate", e.target.value)}
                      disabled={busy || r.periods > 1}
                      data-testid="merge-arrangement-end"
                      aria-label={`End date of ${r.title}`}
                      className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground disabled:opacity-50"
                    />
                  </label>
                </div>

                {/*
                  WHY THE DATES ARE LOCKED, said on the role it applies to.

                  One employer and title can be several recorded periods - somebody leaves and comes
                  back to the same job - and one pair of dates cannot describe two of them. The
                  server refuses it rather than giving two live periods the same start day, so the
                  inputs are disabled instead of letting somebody fill in a form that is going to be
                  rejected.
                */}
                {r.periods > 1 && (
                  <p data-testid="merge-arrangement-periods"
                     className="mt-2 text-xs text-muted-foreground">
                    Recorded as {r.periods} separate periods, so dates are edited on the profile
                    rather than here. The order and standing still apply.
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}

        {backwards.length > 0 && (
          <p data-testid="merge-arrangement-backwards"
             className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
            {backwards.length === 1 ? "One role ends" : `${backwards.length} roles end`} before it
            starts. Correct the dates before merging.
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2">
          <button
            type="button"
            onClick={confirm}
            disabled={loading || !!error || busy || backwards.length > 0}
            data-testid="merge-arrangement-confirm"
            className="w-full rounded-lg bg-[#2e0562] px-4 py-2 text-sm font-semibold text-white hover:bg-[#2e0562]/90 disabled:opacity-50"
          >
            {busy ? "Merging..." : "Merge with this arrangement"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            data-testid="merge-arrangement-cancel"
            className="w-full rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/60 disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
