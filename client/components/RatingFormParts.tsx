import React from "react";
import { Edit2 } from "lucide-react";
import { RatingInput } from "@/components/RatingInput";
import { tileDivider } from "@/components/TileShell";

/**
 * The pieces every rating form opens with.
 *
 * The manager review had all of this and the two newer forms had none of it: a title and a line
 * saying what is being asked, a card naming the thing being rated, a panel setting out the rules,
 * and rating rows laid out label-left / stars-right. Rebuilding them per form is how three forms
 * asking the same kind of question ended up looking like three products, so they live here and
 * each form supplies only its own words.
 */

/**
 * Who the submission will appear as.
 *
 * Sits at the top of the form rather than on a step of its own: it is the first thing somebody
 * wants settled before they start answering, and asking it last meant the name arrived after the
 * work was already done.
 */
export function AnonymityCard({
  what,
  name,
  onRegenerate,
}: {
  /** "review", "rating", "experience" - each form names its own thing. */
  what: string;
  name: string;
  onRegenerate: () => void;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/20 px-4 py-4">
      <p className="text-sm font-semibold text-foreground">🔒 Posting Anonymously</p>
      <div>
        <p className="mb-1 text-xs text-muted-foreground">Your {what} will appear as:</p>
        <div className="flex items-center gap-3">
          <p className="font-medium text-foreground">{name}</p>
          <button
            type="button"
            onClick={(e) => { e.preventDefault(); onRegenerate(); }}
            className="text-xs text-primary hover:underline"
          >
            Regenerate
          </button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        This name is randomly generated and cannot be linked back to you.
      </p>
    </div>
  );
}

/**
 * Whether to publish the period somebody worked under a manager.
 *
 * Lives here, beside AnonymityCard, because it is the same question: how much of themselves a
 * contributor is willing to attach to an opinion. A random display name is not anonymity on its
 * own - "Mar 2019 to Aug 2024" on a manager with three direct reports identifies its author to
 * that manager as precisely as a signature would, and the author is the only person who can
 * judge whether that is safe for them.
 *
 * Written once and used from every form that asks for dates, so the answer cannot be offered on
 * one page and silently withheld on another.
 *
 * The dates are still collected and still required. This withholds the DISPLAY: the overlap check
 * that stops one person rating the same manager twice for one period reads them back, and the
 * end date shown on a profile is capped at the date the manager left the role, which needs the
 * real value to cap.
 */
export function HideDatesField({
  hidden,
  onChange,
  what = "dates",
}: {
  hidden: boolean;
  onChange: (hidden: boolean) => void;
  /** What the sentence calls the thing being hidden, for forms that word it differently. */
  what?: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 px-4 py-3">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          data-testid="hide-dates-toggle"
          checked={hidden}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-primary"
        />
        <span>
          <span className="block text-sm font-medium text-foreground">
            Hide the {what} from my review
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            On a small team the period you worked for someone can identify you. Hiding it keeps
            your rating published while protecting your anonymity.
          </span>
        </span>
      </label>
    </div>
  );
}

/** Title and the one line under it. */
export function FormIntro({ title, blurb }: { title: string; blurb: string }) {
  return (
    <div>
      <h2 className="text-[22px] font-semibold text-foreground">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{blurb}</p>
    </div>
  );
}

/**
 * What is being rated, named before anything is asked about it.
 *
 * A form that opens straight into ten star rows leaves the reader carrying the subject in their
 * head; the manager form has always shown it, and the other two were asking people to remember
 * which company they had clicked through from.
 */
export function FormSubjectCard({
  name,
  detail,
  logo,
  editing = false,
  onEditStart,
  onEditDone,
  onEditCancel,
  editLabel,
  doneLabel,
  cancelLabel,
  action,
  nameTestId,
  children,
  layout = "stacked",
  pressToEdit = false,
  invalid = false,
}: {
  name: string;
  detail?: string;
  /** Logo or avatar, rendered by the caller so each form keeps its own image component. */
  logo?: React.ReactNode;
  /** True while the fields are showing instead of the summary. */
  editing?: boolean;
  /** Omitted where nothing here can change. */
  onEditStart?: () => void;
  onEditDone?: () => void;
  /** Restores what the field held when it was opened. Omitted where there is nothing to restore. */
  onEditCancel?: () => void;
  /**
   * Accessible names for the two controls.
   *
   * <p>A form has several of these cards open at once, and buttons that all announce themselves as
   * "Edit details" tell a screen-reader user nothing about which field they are on - and give a
   * test no way to name one. The visible text stays as written, so the accessible name still
   * contains what is on the control.
   */
  editLabel?: string;
  doneLabel?: string;
  cancelLabel?: string;
  /** Shown where the edit control would be, for a card that cannot be edited at all. */
  action?: React.ReactNode;
  /** Scopes a test to the value itself rather than the card around it. */
  nameTestId?: string;
  /** The fields, shown in place of the summary while editing. */
  children?: React.ReactNode;
  /**
   * "inline" puts the logo and the name on one row, for a card sitting in a form field's slot
   * rather than spanning the form. "stacked" is the manager review's own full-width shape.
   */
  layout?: "stacked" | "inline";
  /**
   * The summary row IS the control: pressing anywhere on it starts editing, and there is no
   * pencil, no "Edit details" and no Done.
   *
   * <p>For a field that closes itself - on a pick, or when focus leaves - those controls only
   * ever repeated what had already happened, and three of them on one form is chrome around
   * something that reads better as an answer. The caller owns the closing; this owns the opening.
   */
  pressToEdit?: boolean;
  /**
   * Outlined in red, for a required answer that is missing when the form is asked to go on.
   *
   * <p>Here rather than on each field, because the title, the company and the location are all
   * drawn with this card and three copies of "which border colour means unanswered" is how they
   * end up three different reds. The outline is the whole message: a sentence under the card
   * saying the field above it is empty tells a reader what they can already see.
   */
  invalid?: boolean;
}) {
  return (
    <div
      aria-invalid={invalid || undefined}
      className={`rounded-lg border bg-muted/20 ${
        invalid ? "border-red-500" : "border-border"
      } ${layout === "inline" ? "px-3 py-2" : "px-4 py-4"}`}
    >
      {/*
        Edits happen in place: the summary is replaced by the fields, and "Done editing" puts it
        back. Not a field revealed underneath the summary - that leaves the old value sitting above
        the new one, and the manager review has never done it that way.
      */}
      {!editing ? (
        pressToEdit ? (
          /* One tree either way; pressToEdit is constant per call site, so nothing swaps. */
          <button
            type="button"
            onClick={onEditStart}
            aria-label={editLabel}
            className="flex w-full min-w-0 items-center gap-2 text-left"
          >
            {logo}
            <span data-testid={nameTestId} className="truncate text-sm font-semibold text-foreground">{name}</span>
          </button>
        ) : (
        <div className="flex items-center justify-between gap-3">
          {layout === "inline" ? (
            /* Logo then name on one row, the way a company reads everywhere else on the site. */
            <div className="flex min-w-0 items-center gap-2">
              {logo}
              <span data-testid={nameTestId} className="truncate text-sm font-semibold text-foreground">{name}</span>
            </div>
          ) : (
          <div className="min-w-0">
            <p data-testid={nameTestId} className="text-base font-semibold text-foreground">{name}</p>
            {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
            {logo && <div className="mt-2 flex items-center gap-2">{logo}</div>}
          </div>
          )}
          {onEditStart ? (
            <button
              type="button"
              onClick={onEditStart}
              aria-label={editLabel}
              className="mt-0.5 flex flex-shrink-0 items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              <Edit2 size={12} aria-hidden="true" />
              Edit details
            </button>
          ) : action}
        </div>
        )
      ) : (
        <div className="space-y-3">
          {children}
          {onEditDone && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onEditDone}
                aria-label={doneLabel}
                className="text-xs text-primary hover:underline"
              >
                Done editing
              </button>
              {/*
                Cancel puts back what was there when the field was opened.

                Without it, clearing a field and clicking away looked like the old value had been
                restored on its own - the company field did exactly that, and there was no way to
                tell "I want this empty" from "I changed my mind". Done keeps what is on screen,
                including nothing; Cancel undoes the edit.
              */}
              {onEditCancel && (
                <button
                  type="button"
                  onClick={onEditCancel}
                  aria-label={cancelLabel}
                  className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                  Cancel
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


/**
 * The first-hand-experience attestation, asked before any rating is stored.
 *
 * <p>Every rating form asks it, because every rating form publishes somebody's account of a real
 * place or person. The manager form had it and the workplace and interview forms did not, so the
 * same claim was made under three different standards — and the two without it published ratings
 * nobody had confirmed they were entitled to make.
 *
 * <p>Each form supplies its own sentence: what was worked at, rated, or interviewed with is not
 * interchangeable, and a generic wording would be a promise about nothing in particular.
 */
export function AttestationCard({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The claim being confirmed, in this form's own words. */
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border p-5">
      <label className="flex cursor-pointer items-start gap-3 text-sm text-foreground">
        <input
          type="checkbox"
          name="attestation"
          checked={checked}
          onChange={e => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 flex-shrink-0"
        />
        <span>{children}</span>
      </label>
    </div>
  );
}

/**
 * The rules, stated before somebody spends five minutes and finds out.
 *
 * Deliberately quiet - muted panel, small type. It is there to be read once by whoever wonders
 * what happens to what they write, not to compete with the thing being asked.
 */
export function AboutPanel({
  title,
  summary,
  points,
}: {
  title: string;
  summary: string;
  points: string[];
}) {
  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/20 px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
      <p className="text-xs leading-relaxed text-muted-foreground">{summary}</p>
      <ul className="space-y-1">
        {points.map((item) => (
          <li key={item} className="flex items-start gap-2 text-xs text-muted-foreground">
            <span className="mt-0.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-muted-foreground/50" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * One rating: its name on the left, its stars on the right, a rule beneath.
 *
 * Not label-above-stars. With ten of them stacked, the manager form's row keeps every set of stars
 * in the same column so the eye runs straight down them, and the dividers say where one question
 * ends. The other two forms stacked label over stars and read as ten separate blocks.
 */
export function RatingRow({
  label,
  hint,
  value,
  onChange,
  required = true,
  showValue = false,
}: {
  label: string;
  hint?: string;
  value: number | null;
  onChange: (value: number) => void;
  required?: boolean;
  /**
   * The chosen score in figures, beside the stars.
   *
   * <p>A prop rather than a second row component. The manager review forms drew their own row
   * for years precisely because this one did not show the number, and a fork over one span is
   * how two controls asking the same question end up with different stars, different sizes and
   * different wording for "not answered yet".
   */
  showValue?: boolean;
}) {
  return (
    <div className="border-b border-border pb-4 last:border-b-0">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <label className="block text-sm font-semibold text-foreground">{label}</label>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
        <div className="flex flex-shrink-0 items-center gap-3">
          <RatingInput value={value} onChange={onChange} ariaLabelPrefix={label} />
          {showValue && value != null && value > 0 && (
            <span className="text-sm font-semibold tabular-nums text-foreground">{value}/5</span>
          )}
          {required && (value == null || value === 0) && (
            <span className="text-xs font-medium text-destructive">Required</span>
          )}
        </div>
      </div>
    </div>
  );
}


/**
 * THE RATINGS, AS THE BODY OF A TILE.
 *
 * <h2>Why this exists</h2>
 *
 * <p>Step one of a review is a tile: the person, the employer, the role, and what that step asks
 * inside it. Step two was a bare column of ten labels and ten sets of stars, so the two halves of
 * one contribution looked like two different products - reported as exactly that, twice: "1/2
 * looks like a tile and 2/2 looks like a form with the stars", then "it has to look like it's
 * part of the tile".
 *
 * <p>So it is not a card of its own. It goes inside {@code TileSubjectCard}, in the place the
 * period occupies on the step before, and the tile around it is the same tile.
 *
 * <h2>The counter</h2>
 *
 * <p>Ten required questions in a column give no sense of how far along somebody is, and the only
 * feedback was a Submit button that stayed dead for reasons further up the page. The count says
 * where they are before they press anything.
 *
 * <p>It counts what has a score, not what has been touched, which is the same thing the submit
 * check asks - so the tile cannot read "10 of 10" while the form refuses.
 */
export function RatingsBlock({
  title = "Your ratings",
  blurb,
  categories,
  valueOf,
  onChange,
}: {
  title?: string;
  blurb: string;
  categories: readonly string[];
  valueOf: (category: string) => number | null;
  onChange: (category: string, value: number) => void;
}) {
  const rated = categories.filter((c) => (valueOf(c) ?? 0) > 0).length;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-semibold leading-tight text-slate-900">{title}</p>
        <p className="shrink-0 text-[11px] font-medium tabular-nums text-slate-400">
          {rated} of {categories.length} rated
        </p>
      </div>
      <p className="mt-0.5 text-[11px] text-slate-400">{blurb}</p>

      <div className="mt-3 space-y-4 pt-3" style={tileDivider}>
        {categories.map((category) => (
          <RatingRow
            key={category}
            label={category}
            value={valueOf(category)}
            onChange={(value) => onChange(category, value)}
            showValue
          />
        ))}
      </div>
    </div>
  );
}
