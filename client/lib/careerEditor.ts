import { LocationValue, EMPTY_LOCATION, declaredPayload, isLocationSet, formatLocation } from "@/lib/location";
import { toJobTitleCase } from "@/lib/utils";

/**
 * The career history editor's model.
 *
 * <p><b>The one decision this file exists to enforce:</b> correcting an existing position and
 * recording a new one are different acts, and which one is happening is derived from the data
 * rather than chosen by whoever wrote the screen.
 *
 * <ul>
 *   <li>A draft with no {@code roleId} is an ADDITION. A distinct employment, which never ends
 *       another one. Somebody genuinely holding two jobs at once is recorded that way, and
 *       somebody who changed jobs says so by ending the old position in the same session.</li>
 *   <li>A draft whose {@code companyId} has moved is a SUPERSESSION. The employer is what ratings
 *       are attributed through, so changing it replaces the employment rather than editing it. The
 *       person did not change jobs; the record named the wrong company.</li>
 *   <li>Anything else is a CORRECTION. Same employment, fixed values, and every rating and claim
 *       hanging off it stays exactly where it is.</li>
 * </ul>
 */

/** What the server says about an employment that already exists. */
export interface Employment {
  /**
   * career_history.id, or null for the position the MANAGER RECORD asserts with no employment row
   * behind it yet.
   *
   * <p>Most managers carry a title and company on their own row and have no career_history row at
   * all. That position is displayed on the profile, so the editor shows it as the first card; it is
   * written down on submit and corrected from then on like any other.
   */
  id: number | null;
  /** True for that manager-record position. The server materialises it when the change arrives. */
  fromManagerRecord?: boolean;
  title: string;
  company: string;
  companyId: number | null;
  companyDomain?: string | null;
  companyLogoUrl?: string | null;
  /** Year and month, or null when nobody has said. Never a fabricated day. */
  startDate: string | null;
  endDate: string | null;
  /**
   * These dates came from the RATINGS, not from the employment record.
   *
   * <p>Every rating asks when the person worked with the manager, so for an employment nobody has
   * dated the span of those answers is the only evidence there is. It is a bound rather than a
   * fact - the role began no later than the earliest overlap - so the form says where it came from
   * and invites a correction instead of presenting it as recorded.
   */
  startDateInferred?: boolean;
  endDateInferred?: boolean;
  periodKnown: boolean;
  employmentStatus: EmploymentStatus;
  state: string;
  isCurrent: boolean;
  /** Contributors with a resolved claim here. Shown when a company correction would move them. */
  claimCount: number;
  declaredCountry: string | null;
  declaredState: string | null;
  declaredCity: string | null;
  declaredPrecision: LocationValue["precision"];
  companyLocationId: number | null;
  declaredSource: LocationValue["source"];
  declaredText: string | null;
}

/**
 * What a contributor may say about whether a role is still held.
 *
 * <p>`disputed` is absent on purpose. It is a moderation outcome, reached when accounts contradict
 * each other, and never something one person may assert about somebody else's job. The server and
 * the database both refuse it.
 */
export type EmploymentStatus = "ongoing" | "ended" | "unknown" | "disputed";

/**
 * What a contributor may say: they are in this role, or they are not.
 *
 * <p>`unknown` is deliberately NOT offered. "I'm not sure" produced a role with no stated end and
 * no stated dates, which every surface then had to guess about - and the guesses disagreed, landing
 * older roles above newer ones because somebody did not know a date. The question is answerable by
 * anyone with reason to edit the profile, so it is asked as a binary.
 *
 * <p>`unknown` and `disputed` still exist in the DATABASE: `unknown` is the column default and the
 * state of every row written before this, and `disputed` is a moderation outcome. Rows holding them
 * are read and displayed; they are simply never what a contributor asserts.
 */
export type ContributorStatus = "ongoing" | "ended";

export const STATUS_CHOICES: { value: ContributorStatus; label: string; hint: string }[] = [
  { value: "ongoing", label: "Currently in this role", hint: "They still hold this position" },
  /*
    "No longer in this role", NOT "Retired / No longer in this role".

    Leaving a position and retiring from work are different facts, and the combined wording made
    every departure look like the end of a career. Somebody who moved to a different company was
    recorded as retired.
  */
  { value: "ended",   label: "No longer in this role", hint: "They have left this position" },
];

/** One position as the form holds it while somebody edits. */
export interface PositionDraft {
  /** A stable key for React, which is not the employment id because an addition has none. */
  key: string;
  /**
   * Somebody added this position in this session, so it can be taken back out.
   *
   * <p>Not the same question as "has no roleId": the manager-record position has no id either and
   * must NOT be removable, because it is the profile's existing current role rather than a draft.
   */
  addedByUser?: boolean;
  /** This position came from the manager record; the server writes the row on submit. */
  fromManagerRecord?: boolean;
  /*
    WHICH EMPLOYER'S TILE THIS DRAFT BELONGS IN, decided when it is created and never recomputed.

    Only ever set on a position somebody added, and set to the key of the tile they pressed "add a
    different role at ..." inside. A recorded position needs none: its tile is decided by the
    employment behind it, which no amount of typing moves.

    It is held rather than derived from `company` on purpose. Grouping an addition by whatever has
    been typed into it would move the card to another tile mid-word, the moment the first letters
    of a name matched a company already on the screen - the same disappearing act section 46
    forbids a field for, one level up.
  */
  employerKey?: string;
  /** At least one date shown here was inferred from ratings rather than recorded. */
  datesInferred?: boolean;
  /** career_history.id, or null for a position being added. The ONLY way an existing one is named. */
  roleId: number | null;
  title: string;
  company: string;
  companyId: number | undefined;
  /*
    THE PICKED COMPANY'S OWN LOGO IDENTITY. Display only: never submitted, never compared by
    changedFields, and cleared the moment somebody types over the name.

    Without it a company chosen from the suggestions had no logo on its card, because the card can
    only resolve one from a DOMAIN - and given a name alone the renderer guesses one, which draws a
    confident mark belonging to a different company. The suggestion carries the real domain, so the
    answer is to keep it rather than to guess.
  */
  companyDomain?: string | null;
  companyLogoUrl?: string | null;
  companyBrandfetchIconUrl?: string | null;
  location: LocationValue;
  status: ContributorStatus;
  startDate: string;
  endDate: string;
  /** True once this draft has been removed from an unsaved addition. */
  removed?: boolean;
}

export type Intent = "correct" | "add" | "supersede";

export const CHANGE_FIELDS = {
  title: "title",
  company: "company",
  location: "location",
  startDate: "start_date",
  endDate: "end_date",
  periodKnown: "period_known",
  employmentStatus: "employment_status",
} as const;

let keySeq = 0;
export function nextKey(prefix = "pos"): string {
  keySeq += 1;
  return `${prefix}-${keySeq}`;
}

/**
 * An existing employment's status as one of the two a contributor may choose.
 *
 * <p>A row holding `unknown` or `disputed` has to be shown as something, and the honest answer is
 * whatever the profile already treats it as: current if nothing says it ended, previous otherwise.
 * This is also the baseline a change is measured against, so merely opening a card on an old
 * `unknown` row does not register as a change nobody made.
 */
export function contributorStatusOf(e: Employment): ContributorStatus {
  if (e.employmentStatus === "ongoing") return "ongoing";
  if (e.employmentStatus === "ended") return "ended";
  return e.isCurrent ? "ongoing" : "ended";
}

/** The location an existing employment already carries, as the shared control holds it. */
export function locationOf(e: Employment): LocationValue {
  if (!e.declaredPrecision && !e.declaredText && !e.companyLocationId) return EMPTY_LOCATION;
  return {
    country: e.declaredCountry ?? "",
    state: e.declaredState ?? "",
    city: e.declaredCity ?? "",
    precision: e.declaredPrecision,
    companyLocationId: e.companyLocationId,
    corpusPlace: null,
    label: "",
    source: e.declaredSource ?? null,
    text: e.declaredText ?? undefined,
  };
}

/** A draft that starts as an exact copy of what is recorded, so an untouched field proposes nothing. */
export function draftOf(e: Employment): PositionDraft {
  return {
    key: e.id !== null ? `role-${e.id}` : "manager-record",
    roleId: e.id,
    fromManagerRecord: e.fromManagerRecord === true,
    title: e.title ?? "",
    company: e.company ?? "",
    companyId: e.companyId ?? undefined,
    location: locationOf(e),
    status: contributorStatusOf(e),
    startDate: e.startDate ?? "",
    endDate: e.endDate ?? "",
    datesInferred: e.startDateInferred === true || e.endDateInferred === true,
  };
}

/**
 * A blank position.
 *
 * @param at the employer it is being added AT, for "add a different role at ...". Its company is
 *   filled in and settled: the tile names the employer, so the card does not ask again and the id
 *   comes from the records rather than from a name somebody retypes. Omitted for a role at an
 *   employer we do not hold, which is the one path that asks for the company.
 */
export function emptyDraft(at?: {
  employerKey: string;
  company: string;
  companyId?: number;
  companyDomain?: string | null;
  companyLogoUrl?: string | null;
  companyBrandfetchIconUrl?: string | null;
}): PositionDraft {
  return {
    key: nextKey("new"),
    addedByUser: true,
    roleId: null,
    title: "",
    company: at?.company ?? "",
    companyId: at?.companyId,
    ...(at
      ? {
          employerKey: at.employerKey,
          companyDomain: at.companyDomain ?? null,
          companyLogoUrl: at.companyLogoUrl ?? null,
          companyBrandfetchIconUrl: at.companyBrandfetchIconUrl ?? null,
        }
      : {}),
    location: EMPTY_LOCATION,
    status: "ongoing",
    startDate: "",
    endDate: "",
  };
}

export function isAddition(d: PositionDraft): boolean {
  return d.roleId === null;
}

/**
 * Whether this position can be taken out of the submission.
 *
 * <p>Only one somebody added in this session. An employment already on the profile is not
 * deletable here at all, and neither is the manager record's own position: removing that would be
 * asking to delete the role the profile is displaying, which is a moderation decision.
 */
export function isRemovable(d: PositionDraft): boolean {
  return d.addedByUser === true;
}

/**
 * How a position is looked up among what is recorded.
 *
 * <p>A plain numeric id cannot address the manager-record position, which has none - and a map
 * keyed by id would hand back `undefined` for it, so leaving that card alone would read as a
 * change to every field on it. One key space covers both.
 */
export function employmentKey(e: Employment): string {
  return e.id !== null ? `id:${e.id}` : "manager-record";
}

export function originalKeyOf(d: PositionDraft): string | null {
  if (d.roleId !== null) return `id:${d.roleId}`;
  return d.fromManagerRecord ? "manager-record" : null;
}

/** What is recorded, keyed so every draft can find its own. */
export function originalsOf(list: Employment[]): Map<string, Employment> {
  const m = new Map<string, Employment>();
  list.forEach(e => m.set(employmentKey(e), e));
  return m;
}

function originalFor(d: PositionDraft, originals: Map<string, Employment>): Employment | undefined {
  const key = originalKeyOf(d);
  return key === null ? undefined : originals.get(key);
}

/**
 * Which act this draft represents.
 *
 * <p>A company that has moved makes it a supersession even when other fields moved too, because
 * the employer is the part that decides where ratings sit. The rest of the changes ride along on
 * the replacement.
 */
/**
 * How the change reads to the person making it, which is not always the wire intent.
 *
 * <p>The manager-record position is SENT as an addition, because the client has no employment row
 * to name and the server materialises one. But somebody fixing a typo in the title their profile
 * already displays is correcting it, and a review summary that announced "Add Engineering Manager"
 * would describe an act they did not perform.
 */
export function describedIntent(d: PositionDraft, original: Employment | undefined): Intent {
  if (d.fromManagerRecord && original) {
    const companyMoved = d.companyId !== undefined
      ? d.companyId !== (original.companyId ?? undefined)
      : norm(d.company) !== norm(original.company);
    return companyMoved ? "supersede" : "correct";
  }
  return intentOf(d, original);
}

export function intentOf(d: PositionDraft, original: Employment | undefined): Intent {
  // The manager-record position is sent as an addition, because that is all the client can
  // honestly say: there is no employment row to name. The server materialises the row from the
  // manager record and applies the change to it as a correction.
  if (d.roleId === null || !original) return "add";
  const companyMoved = d.companyId !== undefined
    ? d.companyId !== (original.companyId ?? undefined)
    : norm(d.company) !== norm(original.company);
  return companyMoved ? "supersede" : "correct";
}

function norm(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase();
}

function sameLocation(a: LocationValue, b: LocationValue): boolean {
  if (!isLocationSet(a) && !isLocationSet(b)) return true;
  return norm(a.country) === norm(b.country)
    && norm(a.state) === norm(b.state)
    && norm(a.city) === norm(b.city)
    && (a.precision ?? null) === (b.precision ?? null)
    && (a.companyLocationId ?? null) === (b.companyLocationId ?? null)
    && norm(a.text) === norm(b.text);
}

/**
 * Exactly which fields this draft proposes to change.
 *
 * <p>This list is the whole reason an untouched field is safe. Without it, a null end date on the
 * wire is ambiguous between "leave the end date alone" and "this role has no end date after all",
 * and those are opposite instructions: the second would erase a date nobody questioned.
 *
 * <p>An ADDITION proposes everything it has a value for, because there is nothing to compare it
 * against.
 */
export function changedFields(d: PositionDraft, original: Employment | undefined): string[] {
  const fields: string[] = [];
  // The manager-record position HAS an original to compare against even though it has no id, so
  // leaving it untouched proposes nothing - otherwise simply opening the editor would look like a
  // change to every profile's current role.
  if (!original || (d.roleId === null && !d.fromManagerRecord)) {
    if (d.title.trim()) fields.push(CHANGE_FIELDS.title);
    if (d.company.trim() || d.companyId !== undefined) fields.push(CHANGE_FIELDS.company);
    if (isLocationSet(d.location)) fields.push(CHANGE_FIELDS.location);
    if (d.startDate) fields.push(CHANGE_FIELDS.startDate);
    if (d.endDate) fields.push(CHANGE_FIELDS.endDate);
    fields.push(CHANGE_FIELDS.employmentStatus);
    if (d.startDate) fields.push(CHANGE_FIELDS.periodKnown);
    return fields;
  }
  if (norm(d.title) !== norm(original.title)) fields.push(CHANGE_FIELDS.title);

  const companyMoved = d.companyId !== undefined
    ? d.companyId !== (original.companyId ?? undefined)
    : norm(d.company) !== norm(original.company);
  if (companyMoved) fields.push(CHANGE_FIELDS.company);

  if (!sameLocation(d.location, locationOf(original))) fields.push(CHANGE_FIELDS.location);

  if ((d.startDate || "") !== (original.startDate || "")) {
    fields.push(CHANGE_FIELDS.startDate);
    fields.push(CHANGE_FIELDS.periodKnown);
  }
  if ((d.endDate || "") !== (original.endDate || "")) fields.push(CHANGE_FIELDS.endDate);

  // Measured against the DERIVED baseline, so an old `unknown` row that nobody touched proposes
  // nothing. Flipping the control still proposes the real change.
  if (d.status !== contributorStatusOf(original)) fields.push(CHANGE_FIELDS.employmentStatus);

  return fields;
}

export function hasChanges(d: PositionDraft, original: Employment | undefined): boolean {
  return changedFields(d, original).length > 0;
}

/** Why the form will not submit this position yet, or null when it is fine. */
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * "2024-03" as "March 2024". Null when there is no year and month to read.
 *
 * <p>Takes either the form the date selects produce ("2024-03") or a full ISO date, because the
 * same line is drawn from a draft somebody is typing and from a record the server sent.
 */
export function monthYearLabel(value: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})/.exec((value ?? "").trim());
  if (!m) return null;
  return MONTH_NAMES[Number(m[2]) - 1] ? `${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}` : m[1];
}

/**
 * "March 2024 - current", the one wording for an employment period.
 *
 * <p>It read "2024-03 to now", which is the shape of a database column rather than of a sentence.
 *
 * <p>Deliberately NOT {@code employmentPeriod} in EmploymentTile: that one draws the candidate
 * tiles on the identify screen, its abbreviated "Mar 2023 – Present" is pinned by its own unit
 * test, and changing it would change a screen nobody asked about. Both exist on purpose; this is
 * the one the review form's roles and the career editor's positions use, so those two agree.
 */
export function periodLabel(
  start: string | null | undefined,
  end: string | null | undefined,
  ongoing: boolean,
): string | null {
  const from = monthYearLabel(start);
  const to = ongoing ? "current" : monthYearLabel(end);
  if (!from && !to) return null;
  return `${from ?? "unknown"} - ${to ?? "unknown"}`;
}

/** The same line for a position somebody is still typing. */
export function draftPeriod(d: PositionDraft): string {
  if (!d.startDate && !d.endDate) return "Dates not stated";
  return periodLabel(d.startDate, d.endDate, d.status === "ongoing") ?? "Dates not stated";
}

/**
 * Why a position cannot be submitted, when the reason is the location.
 *
 * <p>Named rather than written twice, so the control can carry its own complaint instead of it
 * appearing as a summary line at the foot of the block. It was printed at the bottom, which put it
 * directly under "Dates (optional)" - and a reader given a red line beneath the dates reasonably
 * concluded the dates were what was wrong, filled them in, and found the form still refusing.
 */
export const LOCATION_REQUIRED = "A location is needed";

export function positionProblem(
  d: PositionDraft,
  original?: Employment,
  opts?: {
    /**
     * Whether this form is asking for the period at all.
     *
     * <p>A start date is REQUIRED to add an employment: a job nobody can place in time cannot be
     * matched to the people who worked under it, cannot be ordered against the roles around it,
     * and cannot be told apart from a second spell at the same employer. "Dates (optional)" was
     * simply wrong on the form that creates one.
     *
     * <p>But it is required only where the fields are ON SCREEN, which is what this says. The
     * review form proposes an employment without asking for its period - it asks for the RATER'S
     * period instead, and the role's own belongs to the career editor - so refusing there would
     * be a dead Next button over a question nobody was shown.
     */
    requireStartDate?: boolean;
  },
): string | null {
  if (!d.title.trim()) return "A title is needed";
  if (!d.company.trim() && d.companyId === undefined) return "A company is needed";
  /*
    ADDITIONS ONLY, for the reason the location check below gives in full: V109 backfilled
    nothing, so an employment recorded before it may have no dates, and demanding them from every
    row on screen would stop somebody correcting a title until they invented a period for a job
    they know nothing about. An invented date is worse than an absent one, because it reads as
    something a person stated.
  */
  if (opts?.requireStartDate && isAddition(d) && !d.startDate) {
    return "A start date is needed";
  }
  if (d.startDate && d.endDate && d.endDate < d.startDate) {
    return "The end date is before the start date";
  }
  if (d.status === "ongoing" && d.endDate) {
    return "A role that is still held cannot have an end date";
  }
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (d.startDate && d.startDate > thisMonth) return "The start date is in the future";
  if (d.endDate && d.endDate > thisMonth) return "The end date is in the future";
  /*
    A LOCATION IS MANDATORY, FOR ANY POSITION THIS SUBMISSION ACTUALLY PROPOSES.

    Adding a role with no location was accepted, and the submit button enabled, which is wrong:
    adding or rating a manager demands a location everywhere else in the product and this form
    may not be the one exception.

    GATED ON THE POSITION BEING PROPOSED, which is the part that matters. V109 gave employments
    their own location and deliberately backfilled nothing, so roles recorded before it have none.
    Demanding one from every row on screen would mean somebody correcting a title could not submit
    until they invented a location for a job they know nothing about - and an invented location is
    worse than an absent one, because it reads as something a person stated.

    So: a position nobody is changing is not this submission's business, and is left alone.
  */
  if (!isLocationSet(d.location) && hasChanges(d, original)) return LOCATION_REQUIRED;
  return null;
}

/** One line of the Review Changes summary. */
export interface ChangeLine {
  kind: Intent | "name";
  heading: string;
  details: string[];
  /** How many contributors' claims a supersession would carry across. */
  claimsAffected?: number;
}

const FIELD_LABELS: Record<string, string> = {
  [CHANGE_FIELDS.title]: "Title",
  [CHANGE_FIELDS.company]: "Company",
  [CHANGE_FIELDS.location]: "Location",
  [CHANGE_FIELDS.startDate]: "Start date",
  [CHANGE_FIELDS.endDate]: "End date",
  [CHANGE_FIELDS.employmentStatus]: "Employment status",
};

function shown(value: string | null | undefined, fallback = "not stated"): string {
  return value && value.trim() ? value : fallback;
}

function statusLabel(s: EmploymentStatus | ContributorStatus): string {
  const choice = STATUS_CHOICES.find(c => c.value === s);
  if (choice) return choice.label;
  // A stored `unknown` or `disputed` is not a contributor's answer, so it is described rather than
  // dressed up as one of the two.
  return s === "disputed" ? "Disputed" : "Not stated";
}

/**
 * The change set in words, for the Review Changes step.
 *
 * <p>Built from the same {@link changedFields} the submission is built from, so what somebody
 * reads before submitting is exactly what gets sent. Two separate derivations would eventually
 * disagree, and the one on screen is the one people trust.
 */
export function summarize(
  name: string,
  originalName: string,
  drafts: PositionDraft[],
  originals: Map<string, Employment>,
): ChangeLine[] {
  const lines: ChangeLine[] = [];

  if (name.trim() && name.trim() !== originalName.trim()) {
    lines.push({
      kind: "name",
      heading: "Correct the manager's name",
      details: [`${originalName} to ${name.trim()}`],
    });
  }

  for (const d of drafts) {
    if (d.removed) continue;
    const original = originalFor(d, originals);
    const fields = changedFields(d, original);
    if (fields.length === 0) continue;
    const intent = describedIntent(d, original);

    if (intent === "add") {
      lines.push({
        kind: "add",
        heading: `Add ${shown(d.title, "a position")} at ${shown(d.company, "a company")}`,
        details: [
          statusLabel(d.status),
          d.startDate || d.endDate
            ? `${shown(d.startDate)} to ${d.status === "ongoing" ? "now" : shown(d.endDate)}`
            : "Dates not stated",
          isLocationSet(d.location) ? formatLocation(d.location) : "Location not stated",
        ],
      });
      continue;
    }

    if (intent === "supersede") {
      lines.push({
        kind: "supersede",
        heading: `Change the employer on ${shown(original?.title, "this position")}`,
        details: [
          `${shown(original?.company)} to ${shown(d.company)}`,
          "This replaces the position rather than editing it, because ratings are attributed "
            + "through the employer.",
          ...fields
            .filter(f => f !== CHANGE_FIELDS.company && FIELD_LABELS[f])
            .map(f => `${FIELD_LABELS[f]} also updated`),
        ],
        claimsAffected: original?.claimCount ?? 0,
      });
      continue;
    }

    lines.push({
      kind: "correct",
      heading: `Correct ${shown(original?.title, "this position")} at ${shown(original?.company)}`,
      details: fields.filter(f => FIELD_LABELS[f]).map(f => {
        switch (f) {
          case CHANGE_FIELDS.title:
            return `Title: ${shown(original?.title)} to ${shown(d.title)}`;
          case CHANGE_FIELDS.location:
            return `Location: ${original && isLocationSet(locationOf(original))
              ? formatLocation(locationOf(original)) : "not stated"} to ${
              isLocationSet(d.location) ? formatLocation(d.location) : "not stated"}`;
          case CHANGE_FIELDS.startDate:
            return `Start date: ${shown(original?.startDate)} to ${shown(d.startDate)}`;
          case CHANGE_FIELDS.endDate:
            return `End date: ${shown(original?.endDate)} to ${shown(d.endDate)}`;
          case CHANGE_FIELDS.employmentStatus:
            return `Status: ${statusLabel(original?.employmentStatus ?? "unknown")} to ${statusLabel(d.status)}`;
          default:
            return FIELD_LABELS[f];
        }
      }),
    });
  }

  return lines;
}

/**
 * The request body, built from the same comparison the summary was built from.
 *
 * <p>A position whose fields all match what is recorded is left out entirely rather than sent as an
 * empty change, which is what keeps "I opened three cards and only edited one" to a one-position
 * contribution.
 */
export function buildSubmission(
  name: string,
  originalName: string,
  drafts: PositionDraft[],
  originals: Map<string, Employment>,
): Record<string, unknown> {
  const positions: Record<string, unknown>[] = [];

  drafts.forEach((d, index) => {
    if (d.removed) return;
    const original = originalFor(d, originals);
    const fields = changedFields(d, original);
    if (fields.length === 0) return;

    const intent = intentOf(d, original);
    const body: Record<string, unknown> = {
      intent,
      // An addition names no employment; a correction or supersession names exactly one, by id.
      roleId: intent === "add" ? null : d.roleId,
      ...(d.fromManagerRecord ? { fromManagerRecord: true } : {}),
      changedFields: fields,
      /*
        NORMALISED, exactly as the form this replaced did.

        The old edit form ran every title through toJobTitleCase on save, and the admin editor
        still does. Sending the raw string would have quietly ended that: "ceo" would appear as
        "ceo" on the profile and in the directory, and "vp engineering" as "vp engineering". Five
        tests existed for this behaviour, which is a fair sign somebody cared about it.
      */
      title: d.title.trim() ? toJobTitleCase(d.title.trim()) : null,
      company: d.company.trim() || null,
      companyId: d.companyId ?? null,
      startDate: d.startDate || null,
      endDate: d.status === "ongoing" ? null : (d.endDate || null),
      periodKnown: Boolean(d.startDate),
      employmentStatus: d.status,
      position: index,
    };
    if (fields.includes(CHANGE_FIELDS.location)) {
      Object.assign(body, declaredPayload(d.location));
      if (d.location.corpusPlace) body.corpusPlace = d.location.corpusPlace;
    }
    positions.push(body);
  });

  const changedName = name.trim() && name.trim() !== originalName.trim() ? name.trim() : null;

  return { name: changedName, positions };
}

/**
 * Whether there is anything at all to submit.
 *
 * <p>A name-only correction counts, and has to: it touches no employment, so a check that only
 * looked at positions would refuse a legitimate submission.
 */
export function hasAnythingToSubmit(
  name: string,
  originalName: string,
  drafts: PositionDraft[],
  originals: Map<string, Employment>,
): boolean {
  if (name.trim() && name.trim() !== originalName.trim()) return true;
  return drafts.some(d => !d.removed && changedFields(d, originalFor(d, originals)).length > 0);
}

/**
 * One employer, with every position the form is holding for it.
 *
 * <p>The same shape the review form's role picker groups by, and for the same reason: two spells at
 * one company are two rows on one card, not two cards. See `groupEmploymentsByCompany`, which does
 * this for employments; this does it for drafts, which is a different type and may contain
 * positions with no record behind them at all.
 */
export interface DraftEmployerGroup {
  /** `c:<id>` for an employer with a company record, `n:<name>` otherwise, `new:<draft>` for one
   *  being added at an employer we do not hold. Stable for as long as the form is open. */
  key: string;
  company: string;
  companyId: number | undefined;
  companyDomain: string | null;
  companyLogoUrl: string | null;
  companyBrandfetchIconUrl: string | null;
  /** True once this group holds nothing but positions somebody added in this session. */
  proposed: boolean;
  drafts: PositionDraft[];
}

/**
 * The tile a draft belongs in, which is decided by the RECORD and not by what has been typed.
 *
 * <p>A recorded position is keyed by the employment's own company, so correcting the company on it
 * proposes a supersession without the card leaving the employer it is recorded under - which is
 * the honest placement: the records still say the old employer until a moderator agrees.
 *
 * <p>An addition carries the key of the tile it was added in, or gets one of its own when it is a
 * role at an employer we do not hold. Never derived from its typed company; see {@code employerKey}.
 */
export function employerTileKeyOf(d: PositionDraft, original: Employment | undefined): string {
  if (d.employerKey) return d.employerKey;
  /*
    NOTHING RECORDED BEHIND IT: ITS OWN IDENTITY, NEVER WHAT HAS BEEN TYPED.

    This returned `n:<typed company>` for such a draft, which contradicted the rule stated above
    and cost a reader their caret on every keystroke. CareerEditor renders each tile as
    `<div key={group.key}>`, so a key derived from the company being typed changed on every
    letter, React unmounted the tile, and the company field inside it was destroyed mid-word. It
    read as the field throwing you out of edit mode once per letter (reported 2026-12-06).

    `d.key` is minted once when the draft is created and never changes, which is the only thing
    that can safely identify a position nobody has recorded yet.
  */
  if (!original) return `new:${d.key}`;
  const companyId = original.companyId;
  if (companyId != null) return `c:${companyId}`;
  /* A record with no company id still names its employer, and that name is a record rather than
     something being typed, so it is stable and still groups two spells at one employer. */
  const name = original.company.trim().toLowerCase();
  if (name) return `n:${name}`;
  return `new:${d.key}`;
}

/**
 * Drafts grouped into employer tiles, in first-appearance order.
 *
 * <p>First appearance rather than a sort, because the list handed in is already ordered - current
 * positions first, then previous ones most recent first - and an employer's place is its most
 * recent position's place. Sorting again here would be a second ordering to disagree with the
 * profile's.
 *
 * <p>A position added in this session is appended to the drafts, so it lands at the foot of its
 * employer's tile, and a role at a new employer lands in a tile of its own at the end: both are
 * where the control that created them was pressed, which is where somebody is already looking.
 *
 * <p>The employer's identity - its name and its logo - is taken from the first RECORDED position in
 * the group, because the logo belongs to the company and not to one job at it. A group with no
 * record in it has only what has been typed, which is what its header then shows.
 */
export function groupDraftsByEmployer(
  drafts: PositionDraft[],
  originals: Map<string, Employment>,
): DraftEmployerGroup[] {
  const out: DraftEmployerGroup[] = [];
  const byKey = new Map<string, DraftEmployerGroup>();

  for (const d of drafts) {
    if (d.removed) continue;
    const originalKey = originalKeyOf(d);
    const original = originalKey === null ? undefined : originals.get(originalKey);
    const key = employerTileKeyOf(d, original);

    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        company: "",
        companyId: undefined,
        companyDomain: null,
        companyLogoUrl: null,
        companyBrandfetchIconUrl: null,
        proposed: true,
        drafts: [],
      };
      byKey.set(key, group);
      out.push(group);
    }

    /*
      THE RECORD SPEAKS FOR THE EMPLOYER WHERE THERE IS ONE.

      Taken from the employment rather than the draft so that typing over one card's company does
      not retitle the tile the other positions at that employer are sitting in. Where the group has
      no record at all - a role at an employer nobody has entered yet - the draft is all there is,
      and the header follows what is typed into it, as the review form's own added tile does.
    */
    if (original) {
      if (group.proposed) {
        group.company = original.company ?? "";
        group.companyId = original.companyId ?? undefined;
        group.companyDomain = original.companyDomain ?? null;
        group.companyLogoUrl = original.companyLogoUrl ?? null;
        group.proposed = false;
      }
      group.company ||= original.company ?? "";
      group.companyId ??= original.companyId ?? undefined;
      group.companyDomain ??= original.companyDomain ?? null;
      group.companyLogoUrl ??= original.companyLogoUrl ?? null;
    } else if (group.proposed) {
      group.company = d.company;
      group.companyId ??= d.companyId;
      group.companyDomain ??= d.companyDomain ?? null;
      group.companyLogoUrl ??= d.companyLogoUrl ?? null;
      group.companyBrandfetchIconUrl ??= d.companyBrandfetchIconUrl ?? null;
    }

    group.drafts.push(d);
  }

  return out;
}

/** Current positions first, then previous ones most recent first, which is the order shown. */
export function orderEmployments(list: Employment[]): Employment[] {
  return [...list].sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    /*
      AN UNKNOWN DATE SORTS LAST, not first.

      This substituted "9999-99" for a missing end date, which sorts as the latest possible one -
      so "they left, date unknown" was placed above a role that ended last year, presenting an
      absence of information as the most recent thing that happened. The server now uses NULLS LAST
      for the same reason; the two orderings have to agree or the list reshuffles on reload.
    */
    const aKnown = a.endDate !== null, bKnown = b.endDate !== null;
    if (aKnown !== bKnown) return aKnown ? -1 : 1;
    if (aKnown && bKnown && a.endDate !== b.endDate) {
      return b.endDate!.localeCompare(a.endDate!);
    }
    const aStart = a.startDate !== null, bStart = b.startDate !== null;
    if (aStart !== bStart) return aStart ? -1 : 1;
    const byStart = (b.startDate ?? "").localeCompare(a.startDate ?? "");
    if (byStart !== 0) return byStart;
    /*
      A TIEBREAKER, matching the server's `id DESC`.

      Two undated roles compared equal on every field, so their order came out of whatever order
      they arrived in - the same list could sort two ways, and re-sorting on the client could
      reshuffle what the server had already ordered. The manager-record position has no id and
      sorts last among ties, which is where an entry with no employment row belongs.
    */
    return (b.id ?? -1) - (a.id ?? -1);
  });
}
