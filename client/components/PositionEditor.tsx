import { ChevronDown, ChevronUp, Trash2, Check } from "lucide-react";
import { tileDivider, tileRow } from "@/components/TileShell";
import { PositionFields } from "@/components/PositionFields";
import { countryLabel } from "@/lib/location";
import {
  PositionDraft, Employment, STATUS_CHOICES,
  describedIntent, changedFields, positionProblem, isRemovable, draftPeriod,
} from "@/lib/careerEditor";

/**
 * One position in the career editor: a row inside its employer's tile, opening into its fields.
 *
 * <h2>The same tile the review form offers, and now the same grouping</h2>
 *
 * <p>The employer's logo and name on the band, the positions as rows within it, and the fields
 * opening inside the row rather than replacing it. That is {@code TileShell}, which the review
 * form's role picker is drawn with too, and {@code PositionFields}, which is the one
 * implementation of this question. Writing a review and editing a career history are the same
 * work on the same record, and they are meant to look it.
 *
 * <p><b>The employer band is the GROUP's, not this position's.</b> Each position used to carry its
 * own, so two spells at one company drew that company twice, one logo under the other - while the
 * review form drew them as two rows on one card. {@code CareerEditor} now owns the band, exactly
 * as {@code EmployerTile} does on the review form, which is also what makes "add a different role
 * at this employer" answerable: a card per position has no employer to add to.
 *
 * <h2>A company somebody has typed over still has to be legible</h2>
 *
 * <p>The band says the employer the RECORDS hold, because that is what they hold until a moderator
 * agrees otherwise. So a position whose company has been changed states the proposed employer on
 * its own row: without it the one change the band cannot show would be invisible the moment the
 * card was folded away, leaving "1 change" and nothing saying what.
 */
export function PositionEditor({
  draft,
  original,
  open,
  onOpen,
  onClose,
  onChange,
  onRemove,
  index,
  tileCompany,
  highlightMissing = false,
}: {
  draft: PositionDraft;
  /** What is recorded today, absent for a position being added. */
  original: Employment | undefined;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChange: (next: PositionDraft) => void;
  /**
   * Removes this position from the submission.
   *
   * <p>Only ever passed for an addition nobody has submitted yet. An accepted employment is not
   * deletable through the public form: it has ratings and claims attached, and removing it is a
   * moderation decision, not a form control. Saying a role ended is what this form offers instead.
   */
  onRemove?: () => void;
  index: number;
  /**
   * The employer the tile around this row names.
   *
   * <p>Compared against the typed company to decide whether this position is still about that
   * employer. Nothing is changed by it; it only decides whether the row has to say so.
   */
  tileCompany: string;
  /** Outline the required answers this card is still missing. See PositionFields. */
  highlightMissing?: boolean;
}) {
  // What the card SAYS it is doing; the wire intent can differ for the manager-record
  // position, which is sent as an addition because there is no row to name yet.
  const intent = describedIntent(draft, original);
  const changes = changedFields(draft, original);
  /* The career editor asks for the period, so it is the form that requires one. */
  const problem = positionProblem(draft, original, { requireStartDate: true });
  const isNew = isRemovable(draft);

  /*
    ONE WORDING FOR A PERIOD, AND IT IS A SENTENCE.

    It printed "2024-03 to now", which is the shape of the database column behind it. The review
    form's role rows read the same line from the same helper, so the two screens cannot drift.
  */
  const period = draftPeriod(draft);
  /*
    THE COUNTRY, FULL, UNDER THE DATES.

    The line below used to carry the whole location beside the status, and V109 inherits the
    manager's own location onto a current role - so a manager stored as "CA" had their job
    described as being in "CA". The review form's roles show the country on its own line; this
    shows it the same way, and the rest of the location is in the field itself, one click away.
  */
  const country = countryLabel(draft.location.country);

  /*
    THE EMPLOYER THIS POSITION IS NOW ABOUT, where that is not the one on the band above it.

    Said on the row rather than drawn as a second logo: a mark for a company that only a proposal
    names would present it as one of ours, and given a name alone the logo renderer derives a
    domain from it and draws a confident mark belonging to somebody else.
  */
  const typedCompany = draft.company.trim();
  const movedEmployer = typedCompany
    && typedCompany.toLowerCase() !== tileCompany.trim().toLowerCase()
      ? typedCompany
      : null;

  /*
    THE CARD BEHAVES LIKE THE REVIEW FORM'S ROLE ROWS, because it is the same object asked about
    on another screen. Pressing the row opens it and pressing it again puts it away; there is no
    pencil, and the bin is inside what the press opens. Section 46: the two screens had the same
    position card with different controls on it, and a contributor who had used one found the
    other behaved differently.
  */
  const frame = tileRow(changes.length > 0, open);
  const Chevron = open ? ChevronUp : ChevronDown;
  /*
    THE ROW ALWAYS FOLDS, and an invalid position says what is wrong with it while folded.

    It used to refuse: a press on an open row with a problem did nothing at all. The reasoning was
    that folding an invalid position into a card reading as finished hides a problem that will stop
    the submission - but the cure made the chevron a dead control, and the commonest way to meet it
    was the one press that cannot avoid it. "Add a different role at ..." creates a card with no
    title yet, so it was born invalid and could not be put away at all; the only exit was Remove,
    which throws the position out rather than setting it aside.

    So folding is free and the closed card carries the problem in the destructive colour. Nothing
    is hidden, because the card no longer reads as finished - it reads as unfinished, with the
    reason on it.
  */
  const toggle = () => {
    if (open) { onClose(); return; }
    onOpen();
  };

  return (
    /*
      THE FRAME IS THE ROW'S, THE PADDING IS THE BUTTON'S - the review form's rule, for the same
      reason: tileRow steps the padding down by a pixel as the border steps up, so restating it as
      a class is how a row starts growing as it is pressed. One tree either way, whether or not
      anything is dropping out of it.
    */
    <div
      data-testid={open ? `position-editor-${index}` : `position-card-${index}`}
      data-intent={intent}
      data-changed={changes.length > 0 ? "yes" : "no"}
      style={{ ...frame, padding: 0, overflow: "hidden" }}
    >
  <button
    type="button"
    onClick={toggle}
    /* The name the specs and a screen reader both know this control by. What it does
       while open is reported by aria-expanded rather than by renaming it. */
    aria-label={`Edit ${draft.title || "position"}`}
    aria-expanded={open}
    className="block w-full text-left"
    style={{ padding: frame.padding }}
  >
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-foreground">
          {draft.title || "Untitled position"}
        </p>
        {/*
          THE SUMMARY IS FOR A ROW THAT IS CLOSED. Open, the fields underneath ask these
          same things, so the lines would be the answer printed twice over.
        */}
        {!open && (
          <>
            <p className="truncate text-xs text-muted-foreground">
              {period}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {country || "No location set"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {STATUS_CHOICES.find(c => c.value === draft.status)?.label}
            </p>
          </>
        )}
        {/*
          THE EMPLOYER, ONLY WHERE IT IS NOT THE ONE ON THE BAND.

          Silent otherwise, because the tile above has just said it and a row repeating its
          own card's heading under every position is what the grouping removed. Shown open
          as well as closed: the company field is one question down a scroll, and this is
          the line that says the band and the card now disagree.
        */}
        {movedEmployer && (
          <p data-testid={`position-employer-${index}`}
             className="mt-1 truncate text-xs font-medium text-primary">
            {movedEmployer}
          </p>
        )}
        {/* Kept in both states: it says what has happened to the record, which no field
            below repeats. It is also where "New position" is said now that the open
            block's heading has gone. */}
        {changes.length > 0 && (
          <p className="mt-1 text-xs font-medium text-primary">
            {isNew ? "New position" : `${changes.length} change${changes.length === 1 ? "" : "s"}`}
          </p>
        )}
        {/*
          THAT THIS POSITION IS UNFINISHED, on the closed card. Not WHICH field is unfinished.

          This is what makes folding an invalid position safe: the card no longer reads as
          finished. But the particular reason belongs to the field it is about, inside the card,
          where the thing it names is on screen and can be answered. Named out here it is a
          complaint about something not visible, and the card ends up stacking one red line per
          problem over a summary that is already four lines long.
        */}
        {!open && problem && (
          <p
            data-testid={`position-card-problem-${index}`}
            className="mt-1 text-xs font-medium text-destructive"
          >
            Incomplete, click to edit and complete
          </p>
        )}
      </div>
      <Chevron
        aria-hidden="true"
        className={`h-3.5 w-3.5 shrink-0 ${changes.length > 0 ? "text-primary" : "text-slate-400"}`}
      />
    </div>
  </button>

  {open && (
    <div className="px-3 pb-3 pt-3" style={tileDivider}>
      {/*
        THE REVIEW FORM'S STRIP, in its order and its place: Remove, then Done editing,
        above what they act on. See OpenRowChrome in ReviewRoleChoice.

        REMOVE IS AVAILABLE WHILE THE POSITION IS OPEN, not only once it collapses. Done
        editing is disabled until the position is valid, so an addition somebody started
        and thought better of would otherwise be wedged open with no way out of it except
        abandoning the whole submission.
      */}
      <div className="mb-2 flex items-center justify-end gap-1">
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={isNew ? "Remove this new position" : "Remove this position"}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 size={13} aria-hidden="true" /> Remove
          </button>
        )}
        {/*
          DONE EDITING ALWAYS WORKS, like the chevron beside it.

          It was disabled while the position had a problem, which made it the same dead control
          the fold used to be: "Add a different role at ..." creates a card with no title yet, so
          it was born unfinished and the only way out was Remove, which throws the work away
          rather than setting it aside.

          Putting a card away is not claiming it is finished. The folded card says "Incomplete,
          click to edit and complete", Submit refuses and outlines the missing fields, and that
          is where the refusal belongs - on the control that actually submits, where there is
          something to point at.
        */}
        <button
          type="button"
          onClick={onClose}
          /* Named apart from the "Done editing title" that belongs to a field INSIDE this
             card. Two controls reading simply "Done editing" is ambiguous to a screen
             reader and to anybody automating the form. */
          aria-label={isNew ? "Done editing new position" : "Done editing this position"}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
        >
          <Check size={13} aria-hidden="true" /> Done editing
        </button>
      </div>

      {/*
        A POSITION ADDED INSIDE AN EMPLOYER'S TILE DOES NOT ASK FOR THE EMPLOYER.

        `employerKey` is set by "Add a different role at IBM" and by nothing else, so its presence
        IS the fact that the company was settled by the control that made this card. Asking again
        underneath IBM's own heading let somebody answer Microsoft, and the card could not then
        leave: employerTileKeyOf prefers employerKey over anything typed, by design, so a Microsoft
        position sat inside the IBM tile contradicting the band above it. Whichever a reader
        believed, one of them was wrong.

        A role at another employer is added with the control for that, which makes its own tile.

        A RECORDED role still asks, and must: changing the employer on an employment we hold is a
        supersession, a real intent this editor supports, and such a card is keyed by the company
        in the RECORD - so it stays in the tile it is recorded under while proposing the move,
        which is the truth. See `movedEmployer` above, which now only speaks for that case.
      */}
      <PositionFields
        draft={draft}
        original={original}
        onChange={onChange}
        idSuffix={String(index)}
        showCompany={!draft.employerKey}
        /* Empty required fields with red asterisks need no running commentary beneath them. */
        hideProblemText
        highlightMissing={highlightMissing}
        showSupersedeNotice
      />
        </div>
      )}
    </div>
  );
}
