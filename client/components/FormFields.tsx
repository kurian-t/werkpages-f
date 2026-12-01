import React from "react";

/**
 * The field primitives every contribution form uses.
 *
 * <p>Form-agnostic on purpose. These started inside the manager form, which meant the interview and
 * workplace forms went on writing their own text boxes with their own behaviour — so the same
 * question looked and worked differently depending on which page you were on, and a bug found in
 * one field had to be found again in the others.
 *
 * <p>There is one text input and one collapse-with-a-pencil shell. Callers supply the label, the
 * example and the length. Nothing else.
 */

/**
 * The mark that says a field is required.
 *
 * <p>One implementation, because three labels had spelled it themselves as a literal "*" inside
 * their text while the shared fields rendered a red one - so on the same form Name and Title were
 * marked in red and Company, Location and Manager Status in plain body colour, which reads as
 * "these three are optional".
 *
 * <p>aria-hidden: the asterisk is decoration. The input itself carries `required`, which is what a
 * screen reader announces, and "Company star" is not what anybody needs to hear.
 */
export function RequiredMark() {
  return <span aria-hidden="true" className="text-red-500">*</span>;
}


/**
 * The text input every field on these forms uses.
 *
 * <p>One implementation, so a bug found in one field is fixed in all of them. Three call sites used
 * to repeat the same forty characters of Tailwind and the same handler shape, which is how the
 * title and last-name fields ended up with behaviour nobody had deliberately given them.
 *
 * <p>Callers supply what genuinely differs — the name, the example, the length — and nothing else.
 */
export function FormTextInput({
  id,
  name,
  value,
  onChange,
  placeholder,
  ariaLabel,
  maxLength = 100,
  invalid = false,
  readOnly = false,
}: {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** When the visible label sits elsewhere, as it does inside a two-column name row. */
  ariaLabel?: string;
  maxLength?: number;
  invalid?: boolean;
  /**
   * Shown, not editable — for a value the form states rather than asks about, such as the manager
   * a review is of.
   *
   * <p>Same size and weight class as an editable one, and in the SAME colour: a value the form is
   * stating, not an empty box waiting to be filled. The padlock beside it is what says why.
   *
   * <p>It was set in the muted grey, which is the colour this product uses for hints and for
   * disabled controls - so the one thing on the review form that says who is being rated was the
   * faintest thing on it, and eyes slid straight past it. Only the padlock says it cannot be
   * changed; the colour said it did not matter.
   */
  readOnly?: boolean;
}) {
  return (
    <input
      type="text"
      id={id}
      name={name}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      aria-readonly={readOnly || undefined}
      readOnly={readOnly}
      tabIndex={readOnly ? -1 : undefined}
      maxLength={maxLength}
      autoComplete="off"
      className={`w-full rounded-lg border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none ${
        readOnly ? "text-foreground" : "text-foreground"
      } ${
        /*
          pointer-events-none as well as readOnly: a read-only input still takes focus on a click
          and shows a caret, so it looked editable right up until you typed and nothing happened.
          There is nothing to put a cursor into here - the value is stated, not asked for.
        */
        readOnly ? "pointer-events-none cursor-default font-semibold" : "focus:ring-2 focus:ring-[#2e0562]"
      } ${invalid ? "border-red-500" : "border-border"}`}
    />
  );
}


