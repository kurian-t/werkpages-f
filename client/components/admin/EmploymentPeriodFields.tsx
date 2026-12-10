/**
 * How this product asks when somebody held a job. One implementation, used wherever it is asked.
 *
 * <p>Lifted out of the moderation queue's "canonical employment" block rather than written again.
 * Asked for directly: "please re-use existing date fields instead of re-implementing new ones",
 * after the trajectory grew its own pair of date inputs and a bare clear button.
 *
 * <h2>There is deliberately no "still there" checkbox, and that is the answer to "to current"</h2>
 *
 * <p>The request was for "a way to say to current". This control is that way, and it is phrased
 * the way the platform can actually support it: a start with the end left blank, marked as
 * established. The existing component refuses a "currently employed" tick on a stated ground,
 * kept here verbatim because it is a product invariant and not a styling choice -
 * {@code employment_status} is unimplemented, a contributor's {@code still_there} is their
 * account of when THEY left, and so the platform holds no verified statement that anybody works
 * anywhere today. An absent end date means no end date has been RECORDED. Rendering that as
 * "current" would assert something nobody has established.
 *
 * <h2>Established, and why it is a separate question</h2>
 *
 * <p>Unchecked means the period is unknown, which is the ordinary state of a role assembled from
 * searches: searches carry no dates at all. Checked with both boxes empty is not a thing anybody
 * can mean, so it is treated as unknown rather than refused at the database.
 */
export interface EmploymentPeriod {
  start: string;
  end: string;
  known: boolean;
}

export function EmploymentPeriodFields({
  value, onChange, idPrefix, disabled,
}: {
  value: EmploymentPeriod;
  onChange: (next: EmploymentPeriod) => void;
  idPrefix: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-muted-foreground">
          Started
          <input
            type="date"
            value={value.start}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, start: e.target.value })}
            data-testid={`${idPrefix}-start`}
            className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          />
        </label>
        <label className="block text-xs text-muted-foreground">
          Ended
          <input
            type="date"
            value={value.end}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, end: e.target.value })}
            data-testid={`${idPrefix}-end`}
            className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          />
        </label>
      </div>
      {/*
        NOT a "currently employed" checkbox. The platform holds no verified statement that
        anybody works anywhere today: employment_status is unimplemented, and a contributor's
        still_there is their account of when THEY left. So the two things the schema can
        actually express are offered, and nothing else is implied.
      */}
      <label className="mt-2 flex items-start gap-2 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={value.known}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, known: e.target.checked })}
          data-testid={`${idPrefix}-known`}
          className="mt-0.5"
        />
        <span>
          The dates are established.
          <span className="block">
            Unchecked means the employment period is unknown. Checked with the end date left
            blank means no end date has been recorded, which is not the same as confirming the
            person is still employed there.
          </span>
        </span>
      </label>
    </div>
  );
}
