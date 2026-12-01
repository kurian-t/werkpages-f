import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { X, Loader2 } from "lucide-react";
import API_BASE from "@/lib/api";
import { LockedSubjectName } from "@/components/ManagerFormFields";
import { PositionEditor } from "@/components/PositionEditor";
import { TileAddRow, TileCompanyHeader, tileFrame, tileRow } from "@/components/TileShell";
import {
  Employment, PositionDraft, DraftEmployerGroup, draftOf, emptyDraft, orderEmployments,
  buildSubmission, hasAnythingToSubmit, positionProblem, originalsOf,
  originalKeyOf, groupDraftsByEmployer,
} from "@/lib/careerEditor";

/**
 * The career history editor.
 *
 * <h2>What it replaced, and why</h2>
 *
 * <p>The old form asked about "the manager's current position" and could express exactly one. To
 * end a role and record its successor somebody had to submit, leave the page and come back; to fix
 * a historical title there was no way to say which employment they meant. This holds the whole
 * career at once: correct any number of existing positions, mark one ended, add a current one and
 * fill in missing history, all in one session and one submission.
 *
 * <h2>Correcting is not the same as adding</h2>
 *
 * <p>Editing a card corrects that employment, identified by its id. Adding a position records a
 * distinct one and never ends another, so two current roles stay two current roles. Changing a
 * card's company replaces that employment rather than editing it, because ratings are attributed
 * through the employer, and the card says so before anybody commits.
 *
 * <h2>Nothing is destructive</h2>
 *
 * <p>An unsaved position can be removed. An employment that already exists cannot be deleted here
 * at all: it has ratings and claims attached and removing it is a moderation decision. Saying the
 * role ended is what this offers instead.
 */
export function CareerEditor({
  managerId,
  managerName,
  open,
  onClose,
  onSubmitted,
  signedIn,
  onAuthRequired,
}: {
  managerId: number | string;
  managerName: string;
  open: boolean;
  onClose: () => void;
  onSubmitted: (summary: { positions: number; nameChanged: boolean }) => void;
  signedIn: boolean;
  /**
   * Called instead of submitting when nobody is signed in.
   *
   * <p>The page owns the authentication step, so this reuses whatever it already does rather than
   * inventing a second route to sign-in. The fields are never hidden behind it: the whole form is
   * filled in first and an account is asked for only here, at submit.
   */
  onAuthRequired: (resume: () => void) => void;
}) {
  const [loading, setLoading]   = useState(true);
  const [loadError, setError]   = useState<string | null>(null);
  const [employments, setEmployments] = useState<Employment[]>([]);
  const [drafts, setDrafts]     = useState<PositionDraft[]>([]);
  const [openKey, setOpenKey]   = useState<string | null>(null);
  const [submitting, setSubmitting]   = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  /*
    THE DRAFT SURVIVES SIGNING IN.

    Submitting while logged out sends somebody to authenticate, and a social sign-in is a full-page
    redirect that destroys this component. Without this, everything they filled in is gone and they
    come back to an empty form - which is the exact loss the capture rules exist to prevent: a form
    that sends somebody away without keeping their answer has thrown the answer away.

    sessionStorage, wrapped, because it throws in a private window and must never take the form
    down with it.
  */
  const draftKey = `career-editor-draft:${managerId}`;

  const saveDraft = (next: { drafts: PositionDraft[] }) => {
    try { sessionStorage.setItem(draftKey, JSON.stringify(next)); } catch { /* not available */ }
  };

  const clearDraft = () => {
    try { sessionStorage.removeItem(draftKey); } catch { /* not available */ }
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    /*
      REOPENING STARTS FROM THE COLLAPSED LIST.

      This component stays mounted while closed - it is rendered with an `open` prop rather than
      being conditionally mounted - so its state survives a close. Without resetting here,
      reopening showed whichever card had been expanded before.
    */
    setOpenKey(null);
    setSubmitError(null);
    axios.get(`${API_BASE}/api/managers/${managerId}/employments`)
      .then(res => {
        if (cancelled) return;
        const list: Employment[] = orderEmployments(res.data?.data ?? []);
        setEmployments(list);

        // A draft kept across authentication wins over what the server says, because it is what
        // the person actually typed. Restored only for THIS manager, and only if it parses.
        let restored = false;
        try {
          const saved = sessionStorage.getItem(`career-editor-draft:${managerId}`);
          if (saved) {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed?.drafts)) {
              setDrafts(parsed.drafts);
              restored = true;
            }
          }
        } catch { /* a corrupt draft is no draft */ }

        if (!restored) setDrafts(list.map(draftOf));
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("We could not load this manager's positions. Please try again.");
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [open, managerId]);

  // Keyed through the shared helper, which covers the manager-record position's absent id.
  const originals = useMemo(() => originalsOf(employments), [employments]);

  /*
    ONE TILE PER EMPLOYER, WHICH IS HOW THE REVIEW FORM ASKS THE SAME THING.

    Every position used to be its own card with its own employer band, so two spells at one company
    drew that company twice - while the form that offers these same roles to rate drew them as two
    rows on one card. It also left nowhere to ask the question people most often answer here: a
    promotion is a role at an employer we already hold, and "add a different role at ..." needs an
    employer to belong to.

    The Current and Previous headings are gone with it. A position says which it is on its own row,
    in its own words, and a role cannot be filed under an employer and under a status at once.

    Ordered by first appearance in `drafts`, which `orderEmployments` has already put in the order
    the profile shows - so an employer sits where its most recent position sits, and nothing is
    sorted twice.

    IT SITS ABOVE THE `if (!open)` BELOW, BECAUSE IT IS A HOOK.

    React counts hooks per render, so one placed after an early return is one that disappears the
    moment the editor is closed: "Rendered more hooks than during the previous render", and the
    whole form unmounts. This component stays mounted while closed - it is rendered with an `open`
    prop - so that return runs often.

    From `drafts` rather than from the filtered list, which is a fresh array every render: the
    grouping skips a removed draft itself, and memoising against a new array memoises nothing.
  */
  const groups = useMemo(
    () => groupDraftsByEmployer(drafts, originals),
    [drafts, originals],
  );

  /*
    THE NAME IS NOT ONE OF THE ANSWERS, so it is passed as itself on both sides and can never
    register as a change. See the locked card below for why it is stated rather than asked.
  */
  const anything = hasAnythingToSubmit(managerName, managerName, drafts, originals);
  /*
    OUTLINE THE MISSING ANSWERS, ONCE SOMEBODY ASKS THE FORM TO GO ON.

    Not before. A required box outlined in red the moment a card opens is an accusation about
    work nobody has had a chance to do yet, which is what this form did and why the red sentence
    under the card went.
  */
  const [showMissing, setShowMissing] = useState(false);
  /** The first position that cannot be submitted, so a refused press can open it. */
  const blockedKey = drafts
    .filter(d => !d.removed)
    .find(d => {
      const k = originalKeyOf(d);
      return positionProblem(d, k === null ? undefined : originals.get(k),
                             { requireStartDate: true }) !== null;
    })?.key ?? null;
  const blocked  = drafts
    .filter(d => !d.removed)
    // Each draft is judged against its own original, because positionProblem only demands a
    // location of a position this submission is actually proposing.
    .map(d => {
      const k = originalKeyOf(d);
      return positionProblem(d, k === null ? undefined : originals.get(k),
                             { requireStartDate: true });
    })
    .find(Boolean) ?? null;

  if (!open) return null;

  const visible = drafts.filter(d => !d.removed);
  const patch = (key: string, next: PositionDraft) =>
    setDrafts(list => list.map(d => (d.key === key ? next : d)));

  /*
    ADDING AT AN EMPLOYER WE HOLD SETTLES THE COMPANY; adding without one asks for it.

    `at` carries the tile's own identity, so the new card does not ask for a company the band above
    it is already naming, and the id comes from the records rather than from a retyped name - the
    same rule the review form's "add a different role at ..." follows, for the same reason: a
    second spelling of one employer is a second employer.
  */
  const addPosition = (at?: DraftEmployerGroup) => {
    const fresh = at && at.company
      ? emptyDraft({
          employerKey: at.key,
          company: at.company,
          companyId: at.companyId,
          companyDomain: at.companyDomain,
          companyLogoUrl: at.companyLogoUrl,
          companyBrandfetchIconUrl: at.companyBrandfetchIconUrl,
        })
      : emptyDraft();
    setDrafts(list => [...list, fresh]);
    setOpenKey(fresh.key);
  };

  const submit = async () => {
    if (!signedIn) {
      // Written synchronously, BEFORE handing over to authentication: an effect would run after
      // the render that follows, which never happens if the handler navigates away in this tick.
      saveDraft({ drafts });
      onAuthRequired(() => void submit());
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const body = buildSubmission(managerName, managerName, drafts, originals);
      const res = await axios.post(`${API_BASE}/api/managers/${managerId}/career-edit`, body);
      clearDraft();
      onSubmitted({
        positions: res.data?.positions ?? 0,
        nameChanged: Boolean(res.data?.newName),
      });
      onClose();
    } catch (err: unknown) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 401) {
        /*
          THE SESSION EXPIRED WHILE THEY WERE FILLING THIS IN.

          Kept before handing over to authentication, for the same reason the logged-out branch
          above does it: a social sign-in is a full-page redirect that destroys this component, so
          a draft written any later is a draft never written. Without this the 401 path threw away
          a complete answer and brought them back to an empty form.
        */
        saveDraft({ drafts });
        onAuthRequired(() => void submit());
        return;
      }
      setSubmitError(
        (axios.isAxiosError(err) && (err.response?.data as { error?: string })?.error)
        || "We could not send your changes. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * One employer: the band, its positions as rows, and the offer of another role at it.
   *
   * <p>Drawn as `EmployerTile` draws the same employer on the review form - `tileFrame` with
   * `TileCompanyHeader` on top and the rows in a column inside - because it is the same employer
   * and the same positions, asked about for a different purpose. The difference is the radio: over
   * there one row is being chosen out of several, here every row is editable, so the add row is a
   * plain action rather than a third answer. See `TileAddRow`.
   */
  const renderEmployerTile = (group: DraftEmployerGroup) => (
    <div key={group.key} data-testid="career-employer-tile" style={tileFrame()}>
      <div className="flex flex-col px-4 pb-3 pt-3">
        <TileCompanyHeader
          company={group.company || null}
          domain={group.companyDomain}
          logoUrl={group.companyLogoUrl}
          brandfetchIconUrl={group.companyBrandfetchIconUrl}
          fallback="No company"
          className="mb-3"
        />

        <div className="flex flex-col gap-2">
          {group.drafts.map(d => {
            /*
              THE INDEX IS THE DRAFT'S PLACE IN THE SUBMISSION, not its place on the screen.

              It names the position in the request body and in every field id on the card, so it
              has to be the index of the array being submitted. Grouping only changes where a card
              is drawn.
            */
            const index = drafts.findIndex(x => x.key === d.key);
            return (
              <PositionEditor
                key={d.key}
                draft={d}
                original={(() => { const k = originalKeyOf(d); return k === null ? undefined : originals.get(k); })()}
                open={openKey === d.key}
                onOpen={() => setOpenKey(d.key)}
                onClose={() => setOpenKey(null)}
                onChange={next => patch(d.key, next)}
                /* Only an unsaved addition may be removed; see the class comment. */
                onRemove={d.addedByUser === true
                  ? () => {
                      setDrafts(all => all.filter(x => x.key !== d.key));
                      if (openKey === d.key) setOpenKey(null);
                    }
                  : undefined}
                index={index}
                tileCompany={group.company}
                highlightMissing={showMissing}
              />
            );
          })}

          {/*
            ANOTHER ROLE AT THIS EMPLOYER, inside this employer's tile.

            A promotion is the commonest thing missing from a career history, and it is a role at a
            company we already hold. Asking for it here rather than at the foot of the form is what
            settles the company: the tile names it, so the new card does not ask.

            Not offered on a tile that has no employer yet - a role at a company nobody has typed
            cannot be added at that company, and the card already standing open is the place to
            name it.
          */}
          {group.company && (
            /* THE FRAME IS THE ROW'S AND THE PADDING IS THE BUTTON'S, exactly as the review form
               wraps the same row: tileRow steps the padding down by a pixel as the border steps
               up, so a row that carried its own padding would grow as it was pressed. Without the
               frame the offer had no fill and no border at all, and the two forms stopped looking
               like the same control. */
            <div style={{ ...tileRow(), padding: 0, overflow: "hidden", flexShrink: 0 }}>
              <TileAddRow
                label={`Add a different role at ${group.company}`}
                testId="add-position-here"
                onClick={() => addPosition(group)}
                className="px-3 py-2.5"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background" data-testid="career-editor">
      <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => { clearDraft(); onClose(); }}
          className="flex min-w-[60px] items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          Cancel
        </button>
        <div className="text-center">
          <p className="text-sm font-semibold text-foreground">Edit career history</p>
          <p className="text-xs text-muted-foreground">{managerName}</p>
        </div>
        <button
          type="button"
          onClick={() => { clearDraft(); onClose(); }}
          aria-label="Close"
          className="flex min-w-[60px] justify-end p-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="h-1 bg-primary" />

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
          {loading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 size={15} className="animate-spin" aria-hidden="true" /> Loading positions...
            </p>
          )}

          {loadError && <p className="text-sm text-destructive">{loadError}</p>}

          {!loading && !loadError && (
            <div className="space-y-6">
              <div>
                <h2 className="text-[22px] font-semibold text-foreground">
                  {managerName}'s career history
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Correct anything that is wrong and add anything that is missing. Nothing changes
                  until a moderator reviews it.
                </p>
              </div>

              {/*
                WHO THIS IS, STATED, AS THE REVIEW FORM STATES IT.

                The same locked card, from the same component, rather than the text box that used
                to be here. This form proposes changes to somebody's EMPLOYMENT; their name is not
                one of its answers, and a name is reported through the profile rather than retyped
                by whoever happens to be editing a role.
              */}
              <LockedSubjectName
                firstName={managerName}
                lastName=""
                idPrefix="career"
                lockTitle="A name that is wrong is reported on the profile, not changed here"
              />

              {/*
                THE TILES AND THE OFFER BELOW THEM ARE ONE LIST, so they are spaced by one rule.

                The offer used to sit outside this column, in the form's own wider spacing, which
                left a gap under the last employer twice the size of the gaps between them - and
                read as though it belonged to the submit button rather than to the careers above
                it. It is another tile in the same column, and it is spaced like one.
              */}
              <div className="space-y-3">
                {groups.map(renderEmployerTile)}

                {visible.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    No positions are recorded yet. Add the ones you know about.
                  </p>
                )}

                {/*
                  AN EMPLOYER WE DO NOT HOLD, AS A TILE OF ITS OWN - the review form's last tile,
                  in the same words. It was a full-width dashed button reading "Add position",
                  which named neither what it would add nor where, and sat outside the tiles it
                  was adding to.
                */}
                <div data-testid="add-employer-tile" style={tileFrame()}>
                  <TileAddRow
                    label="Add a role at another employer"
                    testId="add-position"
                    onClick={() => addPosition()}
                    className="px-4 py-3"
                  />
                </div>
              </div>

              {submitError && (
                <p data-testid="submit-error" className="text-sm text-destructive">{submitError}</p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-border bg-background px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-2xl">
          {/*
            ONE BUTTON, AND IT SUBMITS.

            This was two: "Review changes" opened a summary page, and a second button there sent
            it. The summary restated what the person had just typed and cost them an extra press
            for nothing, so it is gone and this sends the submission directly.

            Every condition the old pair checked between them is checked here, which is the part
            worth being careful about: `blocked` is a position that cannot be submitted yet, and
            `anything` is a submission with no change in it.

            `blocked` disables the button and says nothing here. The reason belongs to the position
            it is about - on the card, and against the field inside it - not restated over a button
            at the foot of the form, where it names no position and reads as a failure of the
            submission.
          */}
          {/*
            GREYED OUT FOR A MISSING ANSWER, BUT STILL CLICKABLE.

            A real `disabled` button fires no click, so it can never say why it will not go - and
            this one said nothing anywhere, because the sentence under the card was removed. So
            `blocked` now styles it and marks it disabled to a screen reader while the click still
            reaches the handler, and the handler outlines every missing field and opens the first
            card holding one. The same middle the review form's Next sits in, for the same reason.

            Nothing to submit, still loading and already submitting stay hard-disabled: there is
            no missing answer to point at in any of them.
          */}
          <button
            type="button"
            onClick={() => {
              if (blocked) {
                setShowMissing(true);
                if (blockedKey) setOpenKey(blockedKey);
                return;
              }
              void submit();
            }}
            disabled={!anything || loading || submitting}
            aria-disabled={blocked ? true : undefined}
            data-testid="submit-changes"
            className={`flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50 ${
              blocked ? "cursor-not-allowed opacity-50" : ""
            }`}
          >
            {submitting && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            Submit
          </button>
        </div>
      </div>
    </div>
  );
}
