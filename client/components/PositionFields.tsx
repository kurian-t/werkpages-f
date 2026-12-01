import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { RequiredMark } from "@/components/FormFields";
import { TitleField } from "@/components/TitleField";
import { CompanyField } from "@/components/CompanyField";
import { LocationField } from "@/components/LocationField";
import { MonthYear, recentYears } from "@/components/MonthYear";
import {
  PositionDraft, Employment, STATUS_CHOICES, ContributorStatus,
  describedIntent, isAddition, positionProblem, LOCATION_REQUIRED,
} from "@/lib/careerEditor";
import { isLocationSet } from "@/lib/location";

/**
 * WHAT ONE POSITION IS: title, employer, location, whether it is still held, and when.
 *
 * <h2>One implementation, three places that ask it</h2>
 *
 * <p>The career editor asks this about an employment it already holds. The review form asks it
 * twice over: once inside an employer's tile, for another role at a company we already have, and
 * once for a role at an employer we do not. All three are the same question about the same record,
 * so there is one of it - section 46. They were two before this existed, and they had already
 * drifted: the review form offered a bare "Manager Status" of active or retired, where this one
 * asks whether the ROLE is still held, which is the thing {@code employment_status} stores.
 *
 * <h2>Every field here is itself a shared one</h2>
 *
 * <p>The title uses the same collapse-with-a-pencil shell as the add-manager form, the company
 * uses {@code CompanyField}, the location uses {@code LocationField} and the dates use
 * {@code MonthYear}. A field asked the same way on two pages has to behave the same way on both.
 */
export function PositionFields({
  draft,
  original,
  onChange,
  idSuffix,
  showCompany = true,
  showTitle = true,
  companyFirst = false,
  showDates = true,
  hideProblemText = false,
  highlightMissing = false,
  showSupersedeNotice = false,
  titleReadOnly = false,
}: {
  draft: PositionDraft;
  /** What is recorded today, absent for a position being added. */
  original?: Employment;
  onChange: (next: PositionDraft) => void;
  /**
   * Namespaces every field id.
   *
   * <p>These ids are what each {@code <label htmlFor>} names, so two of these blocks on one screen
   * with the same suffix leaves one label pointing at the other block's input - and the field has
   * no accessible name at all.
   *
   * <p>A SUFFIX rather than a prefix, because the ids it builds are the ones the career editor has
   * always used - {@code position-title-0} - and the specs address them by name.
   */
  idSuffix: string;
  /**
   * False when the employer is already settled by where this block is rendered.
   *
   * <p>The review form's per-employer tile is the case: it sits inside IBM's tile, so asking which
   * company would be asking a question the tile has already answered, and a different answer typed
   * there would contradict the heading above it.
   */
  showCompany?: boolean;
  /**
   * False where the row this block opens inside already states the title.
   *
   * <p>The review form's case is a role the screen shows but holds no record of: rating it means
   * proposing that employment, and the row above the fields names the job. Asking for the title
   * there would be asking a question the row has already answered, and a different answer typed
   * in would contradict the line above it - exactly as {@code showCompany} is false inside an
   * employer's tile.
   */
  showTitle?: boolean;
  /**
   * Ask where the job was before asking what it was called.
   *
   * <p>True only where the employer is unknown, which is the review form's "a role at another
   * employer". Everywhere else the employer is already settled - by the tile the fields opened
   * inside, or by the employment being corrected - so the title leads, and that is the order the
   * career editor has always used.
   *
   * <p>Constant per call site. Nothing reorders while somebody is typing.
   */
  companyFirst?: boolean;
  /**
   * False where this form is not the one that asks about the role's period.
   *
   * <p>The review form is the case. It asks a second, different period on its own step - when the
   * REVIEWER worked with this manager - and that is the one the rating carries. Two unlabelled
   * date questions on one contribution read as the same question asked twice, so only the one
   * that is stored is asked. The employment's own dates belong to the career editor, whose
   * subject they are.
   */
  showDates?: boolean;
  /**
   * Leave the foot-of-card complaint unsaid, for a form where the empty required fields above it
   * are explanation enough. The refusal stands either way; only the sentence is dropped, and the
   * location keeps its own message beside its own field. See `saidProblem`.
   */
  hideProblemText?: boolean;
  /**
   * Outline every required answer that is still missing.
   *
   * <p>Turned on when the form is ASKED TO GO ON, not while somebody is filling it in. An empty
   * box outlined in red before anybody has touched it is an accusation about work not yet done;
   * the same outline the moment Submit is pressed is an answer to "why will this not go", and it
   * points at the fields instead of describing them in a sentence somewhere else.
   */
  highlightMissing?: boolean;
  /** The career editor's warning that changing the employer replaces the employment. */
  showSupersedeNotice?: boolean;
  /**
   * The title is stated rather than asked.
   *
   * <p>For the form that edits a rating. The rating is OF a role, so the title there is not a
   * question: changing it would re-file the opinion against a different job rather than correct
   * anything, and correcting what a role was called is the career editor's work, where it is
   * moderated before it moves anybody's ratings.
   *
   * <p>The employer is settled the same way on that form, by {@code showCompany: false} under a
   * company header, exactly as it is inside the review picker's employer tile.
   */
  titleReadOnly?: boolean;
}) {
  const [locationOpen, setLocationOpen] = useState(false);

  const set = (patch: Partial<PositionDraft>) => onChange({ ...draft, ...patch });
  const intent = describedIntent(draft, original);
  const problem = positionProblem(draft, original, { requireStartDate: showDates });
  /*
    THE LOCATION COMPLAINS WHERE THE LOCATION IS ASKED.

    Every problem used to print as one red line at the foot of the block, which is immediately
    under the dates - so "A location is needed" read as a complaint about the dates, and somebody
    filling them in found the form still refusing for a reason it had already stated in the wrong
    place.
  */
  const locationProblem = problem === LOCATION_REQUIRED ? problem : null;
  /*
    NO RUNNING COMMENTARY AT THE FOOT OF THE CARD.

    Every unfinished answer printed a red line under the dates: "A title is needed", "A start
    date is needed", and so on. A reader meets the first of them the instant they open a new
    position, before they have done anything at all, and each one names a field that is sitting
    empty above it with a red asterisk on it. It is an accusation about something plainly visible.

    THE REFUSAL IS UNTOUCHED. `problem` still disables Done editing, still blocks Submit, and the
    folded card still reads "Incomplete, click to edit and complete". What goes is the running
    narration while somebody is mid-answer.

    The location keeps its own message, because it renders BESIDE the location field rather than
    at the foot - the whole reason it was moved there - and because an empty location is the one
    case that is not obvious: the field collapses to a line and does not look unanswered.

    A PROP, because this block is also the review form's, and that form was not asked to change.
    Only the career editor passes it.
  */
  const saidProblem = hideProblemText ? null : problem;

  const titleField = !showTitle ? null : (
      /*
        The shared title field, which collapses itself.

        It draws its own label, its own line stating the answer and its own picker, so this does
        NOT wrap it in a second shell: one question, one implementation, and the same control the
        add-manager form asks it with. Choosing a title closes it, the way choosing a company or a
        place closes those.
      */
      <TitleField
        id={`position-title-${idSuffix}`}
        value={draft.title}
        onChange={v => set({ title: v })}
        invalid={highlightMissing && !titleReadOnly && !draft.title.trim()}
        readOnly={titleReadOnly}
      />
  );

  /*
        The company, through the shared field, which collapses itself.

        It renders its own answered-value row and opens on a press, so this does NOT wrap it in a
        second collapse: that is the one-field-one-implementation rule, and breaking it here
        produced a card with two layers of chrome where the inner one stayed shut.

        Changing the employer does not edit this employment, it replaces it, because the employer
        is what ratings are attributed through. The notice below says so in the card, before
        anybody commits.
  */
  const companyField = !showCompany ? null : (
        <CompanyField
          invalid={highlightMissing && !draft.company.trim() && draft.companyId === undefined}
          value={draft.company}
          /*
            TYPING OVER THE NAME DROPS THE IDENTITY WITH IT.

            The domain belongs to the company that was picked, not to whatever is in the box now.
            Keeping it across an edit is what put Google's mark beside the word "Facebook".
          */
          onChange={v => set({
            company: v,
            companyId: undefined,
            companyDomain: null,
            companyLogoUrl: null,
            companyBrandfetchIconUrl: null,
          })}
          onCompanyIdChange={id => set({ companyId: id })}
          onSuggestionPicked={sug => set({
            company: sug.name,
            companyId: sug.id,
            // The suggestion's own domain and marks, so the card can draw a real logo for a
            // company that has only just been chosen.
            companyDomain: (sug as { domain?: string | null }).domain ?? null,
            companyLogoUrl: sug.logoUrl ?? null,
            companyBrandfetchIconUrl:
              (sug as { brandfetchIconUrl?: string | null }).brandfetchIconUrl ?? null,
          })}
          required
        />
  );

  return (
    <div className="space-y-4">
      {/*
        THE ORDER OF THE FIRST TWO QUESTIONS, AND WHY IT IS NOT FIXED.

        A job title is a title AT somewhere. Where the employer is already known the title leads,
        because the employer is not a question. Where it is not - the one path that adds a role at
        an employer we do not hold - naming the place first is what makes the title mean anything,
        and it is also what lets the company's own suggestions settle an identity before a title
        is typed against it.
      */}
      {companyFirst
        ? <>{companyField}{titleField}</>
        : <>{titleField}{companyField}</>}

      {showSupersedeNotice && intent === "supersede" && (
        <div
          data-testid={`supersede-notice-${idSuffix}`}
          className="flex gap-2 rounded-lg border border-border bg-accent/5 p-3"
        >
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">
            Changing the employer replaces this position rather than editing it, because ratings
            are attributed through the employer. The existing position stays in the history and
            nothing is applied until a moderator approves it.
            {original && original.claimCount > 0 && (
              <>
                {" "}
                <span className="font-semibold text-foreground">
                  {original.claimCount} {original.claimCount === 1 ? "person's" : "people's"} rating
                  {original.claimCount === 1 ? "" : "s"} would move with it.
                </span>
              </>
            )}
          </p>
        </div>
      )}

      {/*
        ONE label, from the field itself.

        The old form put its own "Location" label above this control, which renders its own, so
        the question appeared twice. The control owns the label.
      */}
      <LocationField
        invalid={highlightMissing && !isLocationSet(draft.location)}
        value={draft.location}
        onChange={next => set({ location: next })}
        companyId={draft.companyId ?? original?.companyId ?? null}
        companyName={draft.company}
        editing={locationOpen}
        onEditStart={() => setLocationOpen(true)}
        onEditDone={() => setLocationOpen(false)}
        error={locationProblem ?? undefined}
        id={`position-location-${idSuffix}`}
      />

      <fieldset>
        <legend className="mb-2 block text-sm font-semibold text-foreground">
          Employment status <RequiredMark />
        </legend>
        <div className="space-y-2">
          {STATUS_CHOICES.map(choice => (
            <label
              key={choice.value}
              className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${
                draft.status === choice.value
                  ? "border-primary bg-primary/5"
                  : "border-border hover:bg-accent/5"
              }`}
            >
              <input
                type="radio"
                name={`position-status-${idSuffix}`}
                value={choice.value}
                checked={draft.status === choice.value}
                onChange={() => set({
                  status: choice.value as ContributorStatus,
                  // A role still held has no end date. Clearing it here keeps the form from
                  // holding a contradiction the server would have to refuse.
                  endDate: choice.value === "ongoing" ? "" : draft.endDate,
                })}
                className="h-4 w-4"
              />
              <span>
                <span className="block text-sm font-medium text-foreground">{choice.label}</span>
                <span className="block text-xs text-muted-foreground">{choice.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {showDates && (
      <div>
        {/*
          REQUIRED TO ADD AN EMPLOYMENT, OPTIONAL TO CORRECT ONE.

          It said "(optional)" on both, and on the add path that was wrong: an employment nobody
          can place in time cannot be ordered against the roles around it, cannot be matched to
          the people who worked under it, and cannot be told from a second spell at the same
          employer.

          A role already on the profile keeps the softer label, because employments recorded
          before V109 have no dates and correcting a title must not demand that somebody invent
          one.
        */}
        <p className="mb-2 block text-sm font-semibold text-foreground">
          Dates{" "}
          {isAddition(draft)
            ? <RequiredMark />
            : <span className="text-xs font-normal text-muted-foreground">(optional)</span>}
        </p>
        {/*
          Left empty when nobody knows, and stored that way. The employment model has somewhere
          to say the period is unknown, so there is no reason to substitute today's date and
          every reason not to: a guessed start date is indistinguishable from a stated one once
          it is in the database.
        */}
        {/*
          LABELLED ON SCREEN, not only to a screen reader.

          MonthYear takes a `label` and uses it as the aria-label on its two selects, so visually
          these were two identical Month/Year pairs stacked on top of each other with nothing
          saying which one was the start. Anybody sighted had to guess, and guessing wrong puts a
          start date in the end field - which the validator then rejects for reasons that look
          arbitrary.
        */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="w-12 shrink-0 text-sm font-medium text-muted-foreground"
                  aria-hidden="true">From</span>
            <MonthYear
              label="From"
              invalid={highlightMissing && isAddition(draft) && !draft.startDate}
              value={draft.startDate}
              onChange={v => set({ startDate: v })}
              years={recentYears()}
            />
          </div>
          {draft.status !== "ongoing" && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="w-12 shrink-0 text-sm font-medium text-muted-foreground"
                    aria-hidden="true">To</span>
              <MonthYear
                label="To"
                value={draft.endDate}
                onChange={v => set({ endDate: v })}
                years={recentYears()}
              />
            </div>
          )}
          {draft.datesInferred && (
            /*
              WHERE THESE DATES CAME FROM.

              They were not recorded against this employment: they are the span of the ratings,
              each of which asked when that person worked with this manager. That makes them a
              bound rather than a fact, and an unlabelled guess in a date field is indistinguishable
              from something somebody stated - so it says which it is, and asks to be corrected.
            */
            <p data-testid="dates-inferred-note" className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Estimated from ratings.</span>{" "}
              Nobody has recorded these dates, so they are worked out from when people said they
              worked with this manager. Please correct them if you know better.
            </p>
          )}
        </div>
      </div>
      )}

      {saidProblem && !locationProblem && (
        <p data-testid={`position-problem-${idSuffix}`} className="text-xs font-medium text-destructive">
          {saidProblem}
        </p>
      )}
    </div>
  );
}
