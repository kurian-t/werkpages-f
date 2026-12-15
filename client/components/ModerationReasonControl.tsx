import { useState } from "react";
import { MODERATION_REASON_KEYS, ModerationReason, penalises } from "@/lib/moderationReasons";

/**
 * The reason a moderator gives when taking somebody's contribution down, asked the same way
 * everywhere.
 *
 * ONE PICKER, because the keys decide what the BACKEND does to an account. "junk" debits twenty
 * confidence points from a score its owner can neither see nor appeal; the other three debit
 * nothing. Two surfaces with their own copies of that list is how one of them ends up penalising
 * people the other would not, with nothing on either screen to show it happened.
 *
 * The SENTENCE differs between surfaces and the keys do not, so the question and the blurbs are
 * props: what is being removed is a rating somebody wrote here, a reconstructed person there, and
 * the wording has to say which.
 */

export type ReasonOption = { key: ModerationReason; label: string; blurb: string };

export function ModerationReasonControl({
  onChoose,
  question,
  options,
  busy = false,
  label,
  testId,
  className = "",
}: {
  /** Performs the act. Resolves when it is done; the control closes itself either way. */
  onChoose: (reason: ModerationReason) => Promise<void>;
  /** The question above the choices, naming what is being removed. */
  question: string;
  options: ReasonOption[];
  busy?: boolean;
  label: string;
  testId?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={() => setOpen(true)}
        className={className}
      >
        {label}
      </button>
    );
  }

  return (
    <div
      data-testid={testId ? `${testId}-reasons` : undefined}
      className="rounded-lg border border-red-200 bg-red-50/60 p-3 dark:border-red-900/50 dark:bg-red-950/20"
    >
      <p className="text-xs font-semibold text-foreground">{question}</p>
      <div className="mt-2 space-y-1">
        {options.map(o => (
          <button
            key={o.key}
            type="button"
            disabled={busy}
            data-testid={testId ? `${testId}-${o.key}` : undefined}
            onClick={async () => { await onChoose(o.key); setOpen(false); }}
            className="block w-full rounded-md border border-border bg-background px-3 py-2 text-left text-xs hover:bg-muted/60 disabled:opacity-50"
          >
            <span className="font-semibold text-foreground">{o.label}</span>
            <span className="block text-[11px] text-muted-foreground">{o.blurb}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => setOpen(false)}
        className="mt-2 text-[11px] font-medium text-muted-foreground underline disabled:opacity-50"
      >
        Cancel
      </button>
    </div>
  );
}

/**
 * Every key, in the order a moderator reads them, with copy for one surface.
 *
 * Built from MODERATION_REASON_KEYS rather than written out, so a key added to the shared list
 * cannot go missing from a surface and silently stop being offerable.
 */
export function reasonOptions(
  labels: Record<ModerationReason, string>,
  penaltyBlurb: string,
  noPenaltyBlurb = "No penalty for the contributor",
): ReasonOption[] {
  return MODERATION_REASON_KEYS.map(key => ({
    key,
    label: labels[key],
    blurb: penalises(key) ? penaltyBlurb : noPenaltyBlurb,
  }));
}
