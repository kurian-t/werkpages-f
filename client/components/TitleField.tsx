import React, { useRef, useState } from "react";
import { Briefcase } from "lucide-react";
import { RoleAutocomplete } from "@/components/RoleAutocomplete";
import { FormSubjectCard } from "@/components/RatingFormParts";
import { RequiredMark } from "@/components/FormFields";

/**
 * WHAT THE JOB WAS CALLED, wherever a contribution form asks it.
 *
 * <p>The third field of the same kind, and written the same way as the other two for the reason
 * section 46 gives: the company, the location and the title are one question each, asked on five
 * forms, and every time one of them was hand-rolled on a page the page's copy drifted or its bug
 * had to be found again somewhere else.
 *
 * <h2>How it behaves, which is how the company and location fields behave</h2>
 *
 * <ul>
 *   <li>empty, it is an ordinary labelled input: there is nothing to collapse, and hiding a
 *       required field behind a control is how a form gets a step nobody can finish;</li>
 *   <li>answered and idle, it is a line stating the answer, and pressing the line opens it;</li>
 *   <li><b>choosing a title from the list closes it</b>, because choosing is the answer;</li>
 *   <li>moving away closes it too, keeping whatever was typed.</li>
 * </ul>
 *
 * <p>No pencil, no "Edit details", no "Done editing". Those only ever repeated what had already
 * happened, and three sets of them on one form read as chrome rather than as answers.
 *
 * <h2>Typing never changes the shape of the tree</h2>
 *
 * <p>{@code typing} is what keeps an empty field bare while somebody fills it. React reconciles by
 * position, so turning a bare input into a card on the first keystroke unmounts the input and
 * takes the caret with it: the word vanishes mid-type and it looks as though the field collapsed
 * on its own. That has been introduced twice before, in {@code CompanyField} and in the deleted
 * {@code CollapsibleField}, and the rule it cost is the one at the top of section 46: render one
 * tree and change props. Length decides how a settled, idle field presents. It decides nothing
 * while a person is busy.
 */
export function TitleField({
  id,
  value,
  onChange,
  name,
  label = "Title",
  required = true,
  placeholder = "e.g. Engineering Manager",
  maxLength = 100,
  invalid = false,
  error,
  hint,
  readOnly = false,
}: {
  /** Namespaces the input and the collapsed value, so two of these on one screen stay apart. */
  id: string;
  value: string;
  onChange: (value: string) => void;
  name?: string;
  label?: string | null;
  required?: boolean;
  /**
   * The example, which each form words its own way.
   *
   * <p>A prop rather than one shared string: the add-manager form has always said
   * "e.g., Engineering Manager" and the career editor "e.g. Engineering Manager", and the specs
   * address the fields by that text. Copy is not this component's to change.
   */
  placeholder?: string;
  maxLength?: number;
  /** Draws the red outline, for a form that has already asked and not been answered. */
  invalid?: boolean;
  /**
   * Why the form will not accept what is here. Shown whether the field is open or collapsed.
   *
   * <p>A string is wrapped the way {@code FormField} wraps one, so a caller holding a plain
   * message does not have to spell the markup and the alert role itself. Anything else renders as
   * given, for a caller whose refusal is a sentence with a link in it.
   */
  error?: React.ReactNode;
  /** Rendered under the field: a length warning, a duplicate-role notice. */
  hint?: React.ReactNode;
  /**
   * Stated, not asked: the title is shown with the lock the review form puts on the manager's
   * name, and there is nothing to press.
   *
   * <p>Editing a rating is the case. A rating is OF a role, so changing the title there does not
   * correct anything - it re-files the opinion against a different job, silently, from a form
   * whose heading says "Update Your Review". Correcting what a role was called belongs to the
   * career editor, where it is reviewed before it moves anybody's ratings.
   *
   * <p>Constant per call site, so this never swaps the tree out from under somebody's caret. See
   * the class doc on {@code typing}.
   */
  readOnly?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  /*
    True while somebody is part-way through typing into the bare input. See the class doc: this is
    the guard that stops the field becoming a card mid-word. Cleared by a pick, which settles the
    answer, and by focus leaving, which ends the edit.
  */
  const [typing, setTyping] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const settled = value.trim().length > 1;
  const asCard = editing || (settled && !typing);

  const picker = (
    <RoleAutocomplete
      id={id}
      name={name}
      value={value}
      onChange={v => { setTyping(true); onChange(v); }}
      /*
        PICKING A TITLE IS THE ANSWER, so the field closes on it, exactly as choosing a company or
        a place closes theirs. Only a real suggestion reports here: the list's "Not listed? Add
        ..." row keeps what was typed and leaves the field open, because somebody using their own
        wording is usually still wording it. CompanyAutocomplete's create row works the same way.
      */
      onPicked={() => { setTyping(false); setEditing(false); }}
      /*
        The caret goes where the person just pressed. Only ever true for a picker mounted INSIDE
        the card, which happens because they opened it; the bare input renders with the form and
        must not steal focus from the page.
      */
      autoFocus={editing}
      placeholder={placeholder}
      maxLength={maxLength}
      invalid={invalid}
      /* Two Tailwind border classes on one element are resolved by stylesheet order rather than
         attribute order, so the red outline is spelled here instead of layered over a base. */
      className={`w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#2e0562] ${
        invalid ? "border-red-500" : "border-border"
      }`}
    />
  );

  if (readOnly) {
    /*
      THE SAME CARD, WITH THE LOCK WHERE THE EDIT CONTROL GOES.

      FormSubjectCard's own stated row rather than a line written here: the lock sits in the slot
      every other field puts "Edit details" in, which is what says the control is missing on
      purpose. LockedSubjectName states the manager's name on the same forms the same way, and one
      padlock on the site beats a drawn one here and a typed one there.

      No RequiredMark either. Nothing is being required of somebody who cannot answer.
    */
    return (
      <div data-testid={`${id}-field`}>
        {label && (
          <p className="mb-2 block text-sm font-semibold text-foreground">{label}</p>
        )}
        <FormSubjectCard
          layout="inline"
          name={value.trim() || "No title set"}
          nameTestId={`${id}-value`}
          logo={<Briefcase size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />}
          action={
            <span
              data-testid={`${id}-locked`}
              className="flex flex-shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground"
              title="The role cannot be changed from inside a rating of it"
            >
              <span aria-hidden="true">🔒</span>
              Locked
            </span>
          }
        />
        {typeof error === "string"
          ? <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>
          : error}
        {hint}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      data-testid={`${id}-field`}
      /*
        MOVING AWAY ENDS THE EDIT, and that is the whole of it.

        No document-level press listener here, unlike the company field: that one opens itself on
        an empty value with the caret still wherever the reader left it, so nothing inside it ever
        had focus to lose. This field's input always does, and a press on inert page area blurs it,
        so blur covers both the mouse and the keyboard.

        It matters that there is no press listener: the suggestion list is portalled to the body
        and selects on click, so closing the field on a press anywhere outside would unmount the
        list before its click could land, and the pick would be lost.

        The list's rows preventDefault on mousedown, which keeps the caret in the input, so a pick
        never reaches here either.
      */
      onBlur={e => {
        const next = e.relatedTarget as Node | null;
        if (next && e.currentTarget.contains(next)) return;
        setTyping(false);
        setEditing(false);
      }}
    >
      {label && (
        <label htmlFor={id} className="mb-2 block text-sm font-semibold text-foreground">
          {label} {required && <RequiredMark />}
        </label>
      )}

      {asCard ? (
        <FormSubjectCard
          layout="inline"
          name={value.trim() || "No title set"}
          nameTestId={`${id}-value`}
          logo={<Briefcase size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />}
          editing={editing}
          onEditStart={() => setEditing(true)}
          /* Nothing to press when the field closes itself. See the class doc. */
          onEditDone={undefined}
          pressToEdit
          /* Named for its field: several of these cards sit on one form, and controls that all
             announce themselves as "Edit details" tell a screen-reader user nothing. */
          editLabel="Edit title details"
        >
          {picker}
        </FormSubjectCard>
      ) : (
        picker
      )}

      {/* Outside the card, so a refusal is readable whether the field is open or collapsed. */}
      {typeof error === "string"
        ? <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>
        : error}
      {hint}
    </div>
  );
}
