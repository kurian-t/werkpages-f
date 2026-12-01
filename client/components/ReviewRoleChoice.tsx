import { useEffect, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { groupEmploymentsByCompany, type CompanyGroup } from "@/components/EmploymentTile";
import { periodLabel } from "@/lib/careerEditor";
import { countryLabel } from "@/lib/location";
import { TileAddRow, TileCompanyHeader, TilePositionLines, TileSubjectCard, tileDivider,
         tileFrame, tileRow } from "@/components/TileShell";
import { type Employment, type IdentitySelection } from "@/lib/roleAwareSubmission";

/**
 * Which employer and role the fields are being asked about.
 *
 * <p>`role` names an employer we already hold, so the company is settled and is NOT asked again.
 * `employer` is the one case where it still is.
 */
/** The proposed role as a row reads it, in the same words the recorded rows use. */
export interface ProposedSummary {
  title: string;
  /**
   * Absent where the form did not ask for one, which is the review form's case: it asks the
   * reviewer's own period on its own step instead. An absent period prints nothing rather than
   * "Dates not stated", because a row cannot report an answer missing from a question nobody put.
   */
  period?: string;
  country: string;
  company: string;
  /**
   * The picked company's own marks, so a folded proposal draws the SAME logo the employer tiles
   * above it draw. Without them the renderer is given a bare name, and a bare name makes it guess
   * a domain - which draws a confident logo belonging to somebody else.
   */
  companyDomain?: string | null;
  companyLogoUrl?: string | null;
  companyBrandfetchIconUrl?: string | null;
}

/**
 * How a recorded role is named in the fold state, kept away from the two add paths' own keys.
 *
 * <p>By role id rather than by where the row sits, because the rows are grouped by employer and a
 * group's index says nothing about which role was picked.
 */
const roleKey = (roleId: number) => `role:${roleId}`;

/**
 * The other two kinds of row that open into questions, keyed the same way.
 *
 * <p>Distinct prefixes because one employer's tile has both: the row we show but hold no record
 * of, and the offer of a different role there. They produce the same KIND of selection, so
 * without separate keys clicking one of them was read as clicking the other - which is how
 * picking the older role opened the new one.
 */
const addKeyOf = (employerKey: string) => `add:${employerKey}`;
/**
 * The key an added role is held under, for the caller that holds them.
 *
 * <p>Exported so the form and the picker agree on one name per add path without the form knowing
 * how the string is spelled. Null is the tile with no employer.
 */
export const proposalKeyOf = (employerKey: string | null) =>
  employerKey === null ? ADD_NEW_EMPLOYER_KEY : addKeyOf(employerKey);
const shownRowKeyOf = (employerKey: string) => `row:${employerKey}`;
/** The one add row with no employer tile around it. Not an employer key, so it cannot collide. */
const ADD_NEW_EMPLOYER_KEY = "add:*new-employer*";

export type AddRoleTarget =
  | { kind: "role"; employerKey: string; companyId: number | null; company: string | null;
      /**
       * The title the row above these fields is displaying, where the block opens inside a role we
       * show but hold no record of. The fields then do not ask for it. Null where the record has
       * no title, and then they do.
       */
      knownTitle?: string | null }
  | { kind: "employer" };

/**
 * WHICH ANSWERS THIS SCREEN STILL HAS TO OFFER.
 *
 * <p>The profile's own menu now lists the roles somebody can rate and opens this form on the one
 * they pressed, so re-listing every role here asks a question that has just been answered - and
 * puts the answer one stray click away from being changed.
 *
 * <ul>
 *   <li>{@code all} - every employer, every role, and both ways of adding one. The default: what
 *       "a role that isn't listed" opens, and what a restored draft comes back to.</li>
 *   <li>{@code role} - the one role that was chosen in the menu, open, and nothing else. There is
 *       no list to pick from because the picking already happened.</li>
 * </ul>
 *
 * <p>"A role that isn't listed" briefly opened an add-only screen, on the reasoning that its roles
 * had just been declined in the menu. It shows the full list again: somebody who went looking for
 * a missing role still needs to see what IS held to tell that theirs is not among it, and the one
 * they want may be a job they have already rated - which the menu leaves out by design and this
 * screen marks instead.
 */
export type RoleChoiceScope =
  | { kind: "all" }
  | { kind: "role"; roleId: number };

/**
 * WHICH ROLE DID THEY HOLD WHEN YOU WORKED WITH THEM.
 *
 * <p>It replaces a free-text title and employer. The rating used to carry a remembered string, and
 * {@code legacy_rating_employer} was left to match that string back to an employer by name, so two
 * people rating one job under two spellings produced two different answers about where it happened.
 *
 * <h2>Drawn as the career trajectory card, for familiarity</h2>
 *
 * <p>An employer tile carrying its logo and name, with the positions inside it: the same shape a
 * reader has already scrolled past on this profile, and the same shape the career editor uses for
 * the same records. The frame, the rows and the employer header all come from {@code TileShell}.
 * It is not built from {@code CareerTimeline} itself, because that component positions every card
 * by its RATING - {@code cardTopY(avg)}, a vertical axis from 5.0 down to 1.0, stars, deltas
 * between stages - so stripping the ratings out would leave its geometry with nothing to plot.
 *
 * <h2>Three answers, and the missing role is asked for where it belongs</h2>
 *
 * <p>A role we hold; another role at an employer we hold; a role at an employer we do not. The
 * second lives INSIDE its employer's tile, which is what makes the company a settled fact rather
 * than a field: somebody adding a second IBM job should not be able to type a different company
 * underneath IBM's own heading, and should not be asked to retype one we already have.
 *
 * <p>No ratings anywhere, and no expanding breakdown. A position shows its title, its dates and
 * its country, and the only thing it does when clicked is get chosen.
 */
export function ReviewRoleChoice({
  managerId,
  managerName,
  employments,
  value,
  onChange,
  renderAddFields,
  renderTimeline,
  addSummaries,
  onRemoveAdd,
  problem = null,
  revealChosen = 0,
  loading = false,
  error = null,
  scope = { kind: "all" },
  ratedRoleIds,
}: {
  managerId: number;
  managerName: string;
  employments: Employment[];
  value: IdentitySelection | null;
  onChange: (s: IdentitySelection | null) => void;
  /**
   * The position fields, rendered INSIDE whichever tile is open.
   *
   * <p>Passed in rather than rendered by the form below the picker, because the questions belong
   * to the answer: a role we already hold states its own title, employer and location, so the
   * fields exist only on the paths where there is no record to read them from. The target says
   * which of those paths, and therefore whether the company is one of the questions.
   */
  renderAddFields?: (target: AddRoleTarget) => ReactNode;
  /**
   * The reader's own period, rendered inside whichever ROW holds the chosen answer.
   *
   * <p>It was a step of its own, reached after this one. The period is a fact about the role
   * that was just picked - this card says which job, that says when - so it is asked here, on the
   * card, rather than on a following screen that carried no name, no employer and no job title.
   *
   * <p>The row, not the foot of the tile: it opens out of the role it is about, the same way
   * adding a role opens its questions inside its own row. Below the tile's rows it sat under the
   * add-a-role line and read as a third item on the card rather than as part of the answer.
   *
   * <p>Passed in for the same reason the fields are: the answers live in the form, and the picker
   * decides only WHERE they belong. Rendered in exactly one row at a time, because there is one
   * period, not one per role.
   */
  renderTimeline?: () => ReactNode;
  /**
   * The role being proposed, as the three facts every other row carries.
   *
   * <p>Done editing folds the questions away without giving up the answer, and what is left has to
   * be a row like the ones above it rather than a prompt to add something that has been added. The
   * career editor's collapsed position card is the same thing: the answer, which a press reopens,
   * and a bin to take it back out.
   */
  addSummary?: ProposedSummary;
  /**
   * The roles that have been added, by {@link proposalKeyOf} of where each one sits.
   *
   * <p>A MAP rather than one, because each add path keeps its own: filling in a role at a new
   * employer and then opening "add a different role" at one we hold must not discard the first.
   * Only one of them is ever the chosen answer, exactly as only one recorded row is.
   *
   * <p>Deliberately not read off the selection either. A role somebody has added stays on screen
   * while they look at the others, as a recorded role does, and deriving it from what is chosen
   * is what made it vanish the moment they clicked anything else.
   */
  addSummaries?: Record<string, ProposedSummary>;
  /**
   * Takes one added role back out, which is the only way to return to the offer of adding one.
   *
   * <p>Named by where it sits, because there can be more than one. The caller owns it because the
   * answers live in the form, not here: removing has to clear what that role was holding.
   */
  onRemoveAdd?: (employerKey: string | null) => void;
  /**
   * Why the step will not advance, stated where the choice was made.
   *
   * <p>The step used to put this on the location field, which with the picker on lives inside a
   * tile that may be collapsed - so the button greyed out and nothing on screen said why. This
   * renders under the tiles, beside the answer it is about.
   */
  problem?: string | null;
  /**
   * Bumped by the caller whenever it is about to judge the chosen answer. Unfolds it.
   *
   * <p>Folding an answer away hides the period, which is REQUIRED - and a step that refuses over
   * a question nobody can see does nothing and says nothing when Next is pressed. So pressing
   * Next reveals what it is judging, and then the message lands on something visible.
   *
   * <p>A COUNTER RATHER THAN A FLAG, because this is an event and not a state. Held open by a
   * boolean "there is a complaint", Done editing stopped working for as long as the complaint
   * stood - the control did nothing and the row would not close, which is the exact failure the
   * fold was asked for. A counter reopens the row at the moment of the refusal and leaves the
   * fold to the reader afterwards.
   */
  revealChosen?: number;
  loading?: boolean;
  error?: string | null;
  /** See {@link RoleChoiceScope}. Constant for the life of one open form. */
  scope?: RoleChoiceScope;
  /**
   * The roles this reader has already rated, marked rather than hidden.
   *
   * <p>Hiding them would make the list disagree with the career trajectory further up the same
   * page, and leave somebody hunting for a job that is on the profile but not on this screen. Said
   * plainly instead: it is the answer to "why can't I pick that one", which is otherwise met by
   * the duplicate refusal two steps later.
   *
   * <p>Matched by role id, resolved by the caller - a rating stores the title and company it was
   * filed under rather than an id, so the comparison belongs where the reviews are.
   */
  ratedRoleIds?: ReadonlySet<number>;
}) {
  /*
    THEIR NAME, NOT "THIS MANAGER". The question is about one person named at the top of the page,
    and a first name is how a reader would refer to them.
  */
  const firstName = (managerName ?? "").trim().split(/\s+/)[0] || managerName || "this manager";
  /*
    SCOPED TO THE ANSWER THAT HAS ALREADY BEEN GIVEN. See RoleChoiceScope.

    The fallback matters: a role id that matches nothing would leave a screen with no rows and no
    way on, so a sole role that is not in the list reverts to listing them all. A stale id is a
    reason to ask again, never a reason to show nothing.
  */
  const soleRole = scope.kind === "role"
    ? employments.filter(e => e.roleId === scope.roleId)
    : null;
  const shownEmployments = soleRole && soleRole.length > 0 ? soleRole : employments;
  const sole = Boolean(soleRole && soleRole.length > 0);
  /** Adding is offered everywhere except on the one role somebody picked out of the menu. */
  const offerAdd = !sole;
  const groups = groupEmploymentsByCompany(shownEmployments);
  /*
    THE ONE ROLE, WHEN THE CHOOSING IS ALREADY DONE.

    Picked out here because the screen it draws is not a picker at all: the menu on the profile
    settled which job before this form opened, so there is nothing to select, nothing to deselect
    and nothing to fold away. A radio that cannot be unticked, a SELECTED badge beside the only
    row, a chevron and a Done editing control were four pieces of furniture for a choice that
    does not exist - and they are the whole reason this step looked like a different object from
    the ratings step, which states the same role with none of them.
  */
  const soleGroup = sole ? groups[0] ?? null : null;
  const soleEmployment = soleGroup?.roles[0] ?? null;

  const proposing = value?.kind === "proposeEmployment" && value.managerId === managerId;
  /** The employer whose own "another role" row is chosen, or null when it is the new-employer tile. */
  const proposingAt = proposing ? (value as { employerKey?: string | null }).employerKey ?? null : null;
  const proposingNewEmployer = proposing && proposingAt === null;

  /*
    WHICH TILE THE PERIOD IS ASKED ON: the one holding the chosen answer, and only that one.

    A recorded role is found by its id rather than by its position, because the rows are grouped by
    employer and a group's index says nothing about which role was picked. A proposed role is found
    by the employer key it was proposed under, which is the same key the add row already uses.
  */
  const chosenRoleId =
    value?.kind === "existing" && value.managerId === managerId ? value.roleId : null;
  const timelineGroupKey =
    proposingAt !== null
      ? proposingAt
      : chosenRoleId !== null
        ? groups.find(g => g.roles.some(r => r.roleId === chosenRoleId))?.key ?? null
        : null;

  /*
    CHOSEN AND EXPANDED ARE TWO DIFFERENT THINGS.

    Done editing used to clear the choice, because closing and un-choosing were the same action.
    But somebody who has filled the questions in and pressed Done has given their answer - taking
    the selection away at that moment is the form discarding it - so this remembers which answer is
    FOLDED and leaves `value` alone. Choosing a different one expands it, because its key differs.

    EVERY ANSWER FOLDS, not only the two add paths. A recorded role opens into the period, so it
    has something to put away and closes the same way the add rows do - one chevron, one second
    press. One key is enough for all three because only one answer is chosen at a time.
  */
  const [foldedKey, setFoldedKey] = useState<string | null>(null);
  /*
    WHICH ROW THE CHOSEN ANSWER BELONGS TO.

    A proposal carries `forShownRole` when it came from a row the screen shows but holds no record
    of. That is the same submission as "a role we do not hold" and a DIFFERENT answer, so the two
    get different keys: otherwise clicking the shown role was indistinguishable from clicking the
    add row below it, and the form answered a click on one by opening the other.
  */
  const proposingForShownRole =
    proposing && (value as { forShownRole?: unknown }).forShownRole !== undefined;
  const chosenKey =
    chosenRoleId !== null ? roleKey(chosenRoleId)
      : !proposing ? null
      : proposingAt === null ? ADD_NEW_EMPLOYER_KEY
      : proposingForShownRole ? shownRowKeyOf(proposingAt) : addKeyOf(proposingAt);
  /* Whatever the form is about to say, it says it about something on screen. See revealChosen. */
  useEffect(() => {
    if (revealChosen) setFoldedKey(null);
  }, [revealChosen]);
  const isOpen = (key: string) => chosenKey === key && foldedKey !== key;
  const newEmployerOpen = isOpen(ADD_NEW_EMPLOYER_KEY);
  const newEmployerSummary = addSummaries?.[ADD_NEW_EMPLOYER_KEY];
  const selectNewEmployer = () =>
    onChange({ kind: "proposeEmployment", managerId, managerName, employerKey: null });
  /** Choose it and show its questions; if it is already chosen, fold or unfold it. */
  const toggleChoice = (key: string, select: () => void) => {
    if (chosenKey === key) {
      setFoldedKey(foldedKey === key ? null : key);
      return;
    }
    setFoldedKey(null);
    select();
  };

  if (loading) {
    return (
      <div data-testid="review-role-choice-loading" className="py-3 text-sm text-slate-500">
        Loading {firstName}'s roles...
      </div>
    );
  }

  /*
    A FAILED READ FALLS THROUGH TO THE FIELDS RATHER THAN BLOCKING THE FORM.

    Section 44: a contribution form never becomes a wall. BossProfile keeps the typed fields
    visible whenever nothing is selected, so there is nothing to do here but say why.
  */
  if (error) {
    return (
      <div data-testid="review-role-choice-error" className="py-3 text-sm text-slate-500">
        We couldn't load {firstName}'s roles, so please describe the role below.
      </div>
    );
  }

  return (
    <div data-testid="review-role-choice">
      {/*
        THE QUESTION THE STEP ASKS, SIZED LIKE ONE.

        At 15px medium it sat between a field label and a heading and read as neither, so on a
        screen of tiles, radios and chevrons it was the easiest thing to skip - and it is the only
        thing on the step that says what to do. Same scale as the headings inside the cards it
        introduces, and the space above it separates it from the locked name rather than letting
        the two read as one block.
      */}
      <h2 className="mb-3 mt-6 text-lg font-semibold text-foreground">
        {sole
          /* Stated, not asked. The choice was made in the menu that opened this form. */
          ? "The role you're rating"
          : `Which role did ${firstName} hold when you worked with them?`}
      </h2>

      {soleGroup && soleEmployment ? (
        /* The ratings step's card, drawn by the same component, with the period inside it. */
        <TileSubjectCard
          subjectName={managerName}
          company={soleGroup.company}
          domain={soleGroup.companyDomain}
          logoUrl={soleGroup.companyLogoUrl}
          brandfetchIconUrl={soleGroup.companyBrandfetchIconUrl}
          title={soleEmployment.title ?? "Role not recorded"}
          period={soleEmployment.periodKnown && soleEmployment.startDate
            ? periodLabel(soleEmployment.startDate, soleEmployment.endDate,
                          !soleEmployment.endDate)
            : null}
          country={countryLabel(soleEmployment.locationCountry)}
        >
          {renderTimeline && renderTimeline()}
        </TileSubjectCard>
      ) : (
      <div className="space-y-3">
        {groups.map((group) => (
          <EmployerTile
            key={group.key}
            group={group}
            managerId={managerId}
            managerName={managerName}
            value={value}
            onChange={onChange}
            addSummary={addSummaries?.[addKeyOf(group.key)]}
            chosenKey={chosenKey}
            isOpen={isOpen}
            onToggleChoice={toggleChoice}
            onFold={setFoldedKey}
            onRemoveAdd={onRemoveAdd}
            renderAddFields={renderAddFields}
            showTimeline={timelineGroupKey === group.key}
            renderTimeline={renderTimeline}
            offerAdd={offerAdd}
            ratedRoleIds={ratedRoleIds}
            /* See the tile's own note: the person is IN the tile only when it is the one tile. */
            subjectName={sole ? managerName : null}
          />
        ))}
      </div>
      )}

      {/*
        AN EMPLOYER WE DO NOT HOLD, AS A TILE OF ITS OWN.

        A tile rather than a link under the list, because it is another answer to the same question
        and a link beside radio tiles reads as navigation away from them. Selecting it opens the
        fields inside the tile - the questions belong to this answer, so putting them here rather
        than further down the form keeps the cause beside the effect - and this is the one path
        where the company is among them.

        Always offered, including when there are no employer tiles at all: a manager with no
        employment record is the normal case for a search-created profile, and a screen with
        nothing to choose would be a dead end on the one form that must never have one.

        "Employer", not "workplace". A workplace rating is a different contribution in this product
        with its own eleven scores, and borrowing its word here would promise that form.
      */}
      {offerAdd && (
      <div
        data-testid="role-add-tile"
        className="mt-3"
        style={tileFrame(proposingNewEmployer)}
      >
        {newEmployerSummary ? (
          /*
            ONCE IT HAS AN ANSWER, IT IS AN EMPLOYER TILE LIKE THE ONES ABOVE IT.

            The answer is a job at a company, which is exactly what every other tile on this screen
            holds - so it is drawn as one: the employer's logo and name on the outside, the role as
            a row within. It used to fold to a flat row that named the company in small grey type
            on its third line, which made the one answer somebody had just given look like the
            least important thing on the screen.

            AND IT STAYS THAT WAY WHILE THE QUESTIONS ARE OPEN, because the row is what closes
            them: a second press on it puts them away, which is how every recorded role above
            behaves. Swapping it back for "Add a role at another employer" said the job had not
            been added when it had.
          */
          <div className="px-4 pb-3 pt-3">
            <TileCompanyHeader
              company={newEmployerSummary.company || null}
              domain={newEmployerSummary.companyDomain ?? null}
              logoUrl={newEmployerSummary.companyLogoUrl ?? null}
              brandfetchIconUrl={newEmployerSummary.companyBrandfetchIconUrl ?? null}
              fallback="Employer not recorded"
              className="mb-3"
            />
            <ProposedRow
              summary={newEmployerSummary}
              selected={proposingNewEmployer}
              expanded={proposingNewEmployer && newEmployerOpen}
              onPress={() => toggleChoice(ADD_NEW_EMPLOYER_KEY, selectNewEmployer)}
            />
          </div>
        ) : (
          <TileAddRow
            control="radio"
            label="Add a role at another employer"
            selected={proposingNewEmployer}
            expanded={proposingNewEmployer && newEmployerOpen}
            testId="role-not-listed"
            onClick={() => toggleChoice(ADD_NEW_EMPLOYER_KEY, selectNewEmployer)}
            className="px-4 py-3"
          />
        )}

        {proposingNewEmployer && newEmployerOpen && (renderAddFields || renderTimeline) && (
          <div data-testid="role-add-fields" className="px-4 pb-4 pt-3" style={tileDivider}>
            {/* First, as everywhere else. See openBlock. */}
            <OpenRowChrome
              onDone={() => setFoldedKey(ADD_NEW_EMPLOYER_KEY)}
              onRemove={onRemoveAdd && newEmployerSummary ? () => onRemoveAdd(null) : undefined}
              removeTitle={newEmployerSummary?.title}
            />
            {renderAddFields && renderAddFields({ kind: "employer" })}
            {/*
              THE PERIOD IS PART OF THIS ANSWER, SO IT IS INSIDE IT.

              Below this block it was outside what Done editing closes: the control then sat half
              way down the open row with a whole question under it, and pressing it left the period
              behind so nothing looked as though it had collapsed. Done editing closes the answer,
              and the answer is the role AND when the reader worked in it.
            */}
            {renderTimeline && (
              <div data-testid="role-timeline" className="mt-3 pt-3" style={tileDivider}>
                {renderTimeline()}
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* Why the step will not go on, beside the answer it is about. */}
      {problem && (
        <p data-testid="review-role-problem" className="mt-2 text-xs font-medium text-red-600">
          {problem}
        </p>
      )}

    </div>
  );
}

/**
 * One employer, as the trajectory draws one: the logo and the name on the outside, the positions
 * within, and the offer of another role at the same place last.
 */
function EmployerTile({
  group,
  managerId,
  managerName,
  value,
  onChange,
  addSummary,
  chosenKey,
  isOpen,
  onToggleChoice,
  onFold,
  onRemoveAdd,
  renderAddFields,
  showTimeline,
  renderTimeline,
  offerAdd = true,
  ratedRoleIds,
  subjectName = null,
}: {
  group: CompanyGroup;
  managerId: number;
  managerName: string;
  value: IdentitySelection | null;
  onChange: (s: IdentitySelection | null) => void;
  /** The role added at THIS employer, if there is one. */
  addSummary?: ProposedSummary;
  /** The key of whichever row in the whole picker holds the chosen answer, or null. */
  chosenKey: string | null;
  /** Is that row this one, AND not folded away. */
  isOpen: (key: string) => boolean;
  /** Choose this answer, or fold it away if it is already the chosen one. */
  onToggleChoice: (key: string, select: () => void) => void;
  onFold: (key: string) => void;
  /** Choose it, and do nothing at all if it is already chosen. */
  onRemoveAdd?: (employerKey: string | null) => void;
  renderAddFields?: (target: AddRoleTarget) => ReactNode;
  /** The chosen answer is one of this employer's rows, so the period is asked here. */
  showTimeline: boolean;
  renderTimeline?: () => ReactNode;
  /** False on the path that arrived with one role chosen: there is nothing here to add. */
  offerAdd?: boolean;
  /** Shown as rated rather than offered again. See ReviewRoleChoice's own prop. */
  ratedRoleIds?: ReadonlySet<number>;
  /** The person, stated at the top of the tile. Only where this is the only tile. */
  subjectName?: string | null;
}) {
  /*
    THE COMPANY ID COMES FROM THE GROUP, not from anything typed.

    groupEmploymentsByCompany prefers the id over the name precisely because two rows can spell one
    employer two ways, so this is the identity the records themselves agree on. A role proposed
    here attaches to that company and cannot invent a second one by spelling.
  */
  const companyId = group.roles.find(r => r.companyId != null)?.companyId ?? null;
  const target: AddRoleTarget = {
    kind: "role",
    employerKey: group.key,
    companyId,
    company: group.company,
  };

  /*
    THIS TILE HAS TWO ROWS THAT OPEN, AND THEY ARE DIFFERENT ANSWERS.

    The row we show but hold no record of - rating it proposes that employment - and the offer of
    a different role here. Both submit a proposal, so they used to be one key, and a click on
    either was read as a click on the other.
  */
  const selectAddHere = () =>
    onChange({
      kind: "proposeEmployment",
      managerId,
      managerName,
      employerKey: group.key,
      companyId,
      company: group.company,
    });
  /*
    THE RATED ROW THAT IS OPEN FOR READING, which is not a selection and so is not the parent's
    business. Kept here rather than in `chosenKey` because that key IS the answer this step
    submits, and a role somebody opened to look at must never become one.

    One at a time, like every other row on this screen.
  */
  const [viewingKey, setViewingKey] = useState<string | null>(null);
  /*
    CHOOSING AN ANSWER PUTS THIS AWAY, wherever on the screen the answer was chosen.

    Every other row folds when another is picked, because they all read their open state from
    `chosenKey`. This one does not - it is a row nobody can choose - so without this it was the one
    thing left open underneath a choice somebody had just made somewhere else.
  */
  useEffect(() => { setViewingKey(null); }, [chosenKey]);
  const addK = addKeyOf(group.key);
  const shownK = shownRowKeyOf(group.key);
  const addingHere = chosenKey === addK;
  const addOpen = isOpen(addK);
  /*
    Taking the added role back out, offered inside the block it opens into. See OpenRowChrome.
    Absent until there is a role to take out, which there is from the moment the block opens.
  */
  const removeAdd = addSummary && onRemoveAdd
    ? { title: addSummary.title, onClick: () => onRemoveAdd(group.key) }
    : undefined;

  /*
    THE SAME QUESTIONS WHEREVER THEY ARE ASKED. Section 46: the two rows open into one block, not
    two that drift. The target decides which of them the block asks for - the employer is settled
    by this tile either way, and the title too where the row states it.
  */
  /*
    WHAT ANY ROW OPENS INTO, AND IT IS THE SAME SHAPE EVERY TIME.

    Done editing first, because that is where the career editor puts it - at the top of the card
    it closes, beside the heading - and a control that moves depending on which card you opened is
    the inconsistency this component keeps being asked to stop making. At the foot it also sat
    below a form long enough to need scrolling past to leave.

    A recorded role passes no fields: it opens into the period alone, and it STILL gets the
    control, because every other thing that opens on this screen has one.
  */
  /*
    WHAT WE HOLD ABOUT A ROLE SOMEBODY HAS ALREADY RATED.

    The row itself states the record - title, period, country, in the tile's own layout - so this
    drop-down says the one thing the row cannot: that it is already rated, and where that rating
    is changed. A screen that says "already rated" and nothing else leaves the obvious next
    question unanswered on the one row that provokes it.

    It briefly restated all four facts as a labelled list, because the row used to hide its own
    lines when it opened. The row keeps them now, so a list here was the same record drawn twice,
    in a style that is not the tile's.
  */
  const ratedDetails = () => (
    <div data-testid="role-rated-details" className="px-3 pb-3 pt-3" style={tileDivider}>
      <p className="text-[11px] leading-relaxed text-slate-500">
        You have already rated this role. Your rating of it can be changed from Your Reviews on
        the profile.
      </p>
    </div>
  );

  const openBlock = (
    testId: string | undefined,
    fields: ReactNode,
    onDone: () => void,
    remove?: { title: string; onClick: () => void },
  ) => (
    <div data-testid={testId} className="px-3 pb-3 pt-3" style={tileDivider}>
      <OpenRowChrome onDone={onDone} onRemove={remove?.onClick} removeTitle={remove?.title} />
      {fields}
      {/* Part of this answer, so inside what Done editing closes. */}
      {showTimeline && renderTimeline && (
        <div data-testid="role-timeline" className={fields ? "mt-3 pt-3" : ""}
             style={fields ? tileDivider : undefined}>
          {renderTimeline()}
        </div>
      )}
    </div>
  );
  const questions = (
    t: AddRoleTarget,
    onDone: () => void,
    remove?: { title: string; onClick: () => void },
  ) =>
    (renderAddFields || renderTimeline)
      ? openBlock("role-add-fields", renderAddFields && renderAddFields(t), onDone, remove)
      : null;

  return (
    /*
      THE EMPLOYER'S TILE IS NEVER THE SELECTION.

      Highlighting it while a role was being added there tinted every position inside it, which
      reads as all of them being picked. The tile is the grouping; the answer is one row in it, so
      the selection stays on the row and the frame stays neutral.
    */
    <div data-testid="role-employer-tile" style={tileFrame()}>
      <div className="flex flex-col px-4 pb-3 pt-3">
        {/*
          WHO, THEN WHERE, THEN WHICH JOB - one tile, read top to bottom.

          The person used to be a card of its own above the tiles, which put the two halves of one
          statement in two boxes and left the role tile saying "Manager at MSN" about nobody. The
          name belongs to the same object as the employer and the role, so it is in the same
          frame, above the logo.

          ONLY WHERE THERE IS ONE TILE. On the full list the question is which of several jobs,
          the person is already settled and named above it, and repeating their name on every
          employer would say nothing four times.
        */}
        {/*
          THE NAME ALONE. No label over it and no rule under it.

          A "MANAGER" label said the word twice on one tile - the row below is titled Manager -
          and a rule split the person off from the employer and the role, which is the split this
          was moved into the tile to undo. Who, where, which job: one statement, three lines.
        */}
        {subjectName && (
          <p className="mb-2 text-sm font-semibold leading-tight text-slate-900">{subjectName}</p>
        )}

        <TileCompanyHeader
          company={group.company}
          domain={group.companyDomain}
          logoUrl={group.companyLogoUrl}
          brandfetchIconUrl={group.companyBrandfetchIconUrl}
          fallback="Employer not recorded"
          className="mb-3"
        />

        <div className="flex flex-col gap-2">
          {group.roles.map((e, i) => {
            /* Named, because the row now also decides whether the period is asked inside it. */
            const rowSelected =
              value?.kind === "existing" &&
              value.managerId === managerId &&
              value.roleId === e.roleId;
            /*
              A ROW THAT OPENS, AND A ROW THAT ONLY CHOOSES.

              A recorded role opens into the period, so it carries a chevron and folds. The row
              with no record behind it chooses the add path instead - there is nothing to open in
              it - so it has no chevron, and `null` rather than `false` is what says so.
            */
            /*
              ALREADY RATED IS NOT AN ANSWER THIS FORM CAN TAKE.

              One rating per role per person, which the server enforces and `isDuplicateTitle`
              mirrors - so choosing one of these would walk somebody into a refusal two steps
              later. It says so on the row instead, where it answers the question rather than
              interrupting it, and their existing rating stays editable through the menu that
              lists it.
            */
            const rated = e.roleId !== null && Boolean(ratedRoleIds?.has(e.roleId));
            const openable = e.selectable && e.roleId !== null && !rated;
            /*
              IT STILL OPENS. It cannot be chosen, and a row that is the only one on the tile
              and answers nothing at all is the dead end this form must not have. The row itself
              states what we hold, so what drops down is the one thing it cannot say: where the
              rating they already left is edited.
            */
            const ratedK = rated ? roleKey(e.roleId as number) : null;
            const ratedOpen = ratedK !== null && viewingKey === ratedK;
            /*
              A ROW WITH NO RECORD IS STILL THE ANSWER SOMEBODY PICKED.

              It cannot be a resolved selection - there is no career_history row for a claim to
              resolve to - so rating it proposes the employment. But it is the role they chose, so
              it is the row that lights up and the row the questions open inside. Sending them to
              "add a different role at this employer" instead was the form refusing the only job
              it had shown them.
            */
            const chosenHere = openable ? rowSelected : chosenKey === shownK;
            const rowOpen = openable ? isOpen(roleKey(e.roleId as number)) : isOpen(shownK);
            return (
            <PositionRow
              key={e.roleId ?? `current-${i}`}
              employment={e}
              selected={chosenHere}
              expanded={rated ? ratedOpen : rowOpen}
              rated={rated}
              onSelect={() => {
                if (rated) {
                  setViewingKey(v => (v === ratedK ? null : ratedK));
                  return;
                }
                /*
                  AN EMPLOYMENT WITH NO RECORD IS NOT A SELECTION.

                  There is no id for a rating to resolve to, so choosing it keeps the person and
                  the employer and routes into the add path for THIS company. It is shown rather
                  than hidden because it is usually the only role a search-created manager has,
                  and a greyed-out row that is also the only row reads as a dead end.
                */
                if (openable) {
                  onToggleChoice(roleKey(e.roleId as number), () =>
                    onChange({
                      kind: "existing",
                      managerId,
                      managerName,
                      roleId: e.roleId as number,
                      employment: e,
                    }));
                } else {
                  onToggleChoice(shownK, () =>
                    onChange({
                      kind: "proposeEmployment",
                      managerId,
                      managerName,
                      employerKey: group.key,
                      companyId,
                      company: group.company,
                      /*
                        THE PROPOSAL IS FOR THIS ROLE, and says so.

                        It carries the row's own title so the questions do not ask for a job title
                        the row is already displaying, and so the picker knows the answer belongs
                        in this row rather than in the add row below it.
                      */
                      forShownRole: { title: e.title },
                    }));
                }
              }}
            >
              {/*
                THE ROW DROPS DOWN. IT IS NOT FOLLOWED BY A SEPARATE BOX.

                The period belongs to the role that was just chosen, so it opens out of that role's
                own row - the same way choosing "add a different role" opens its questions inside
                its row. Rendered at the foot of the tile instead, it sat BELOW the add-a-role line
                and read as a third thing on the card rather than as part of the answer above it.
              */}
              {rated
                /* Read, not answer. Its own key, so it cannot be opened by a choice made on
                   another row in this tile - `shownK` is shared, and a rated row is not it. */
                ? (ratedOpen && ratedDetails())
                : rowOpen && (openable
                  /*
                    A ROLE WE HOLD OPENS INTO THE RECORD, STATED. It asks nothing about the job.

                    It briefly asked three things - the title under a lock, the location, and
                    whether the role is still held - on the reasoning that those are the rater's
                    own observations rather than the record's. They are not. They are facts about
                    the ROLE, the role already carries them, and a rating is an opinion about
                    having worked in it, so the row states them and nothing restates them.

                    So nothing about the job opens here. What the rating itself owns does: the
                    reader's own period, which `openBlock` renders. The record stays where it
                    always was, on the row, in the tile's own layout.
                  */
                  ? openBlock(undefined, null,
                              () => onFold(roleKey(e.roleId as number)))
                  /* No record behind it, so the whole set of questions opens here. */
                  : questions({ ...target, knownTitle: e.title }, () => onFold(shownK)))}
            </PositionRow>
            );
          })}

          {/*
            ANOTHER ROLE AT THIS EMPLOYER, inside this employer's tile.

            A promotion is the commonest thing missing from a career history, and it is a role at a
            company we already hold. Asking for it here rather than at the bottom of the screen is
            what settles the company: the tile names it, so the fields below do not ask, and the
            id comes from the records rather than from a retyped name.
          */}
          {/*
            ONCE IT IS ANSWERED, IT IS A ROLE, NOT AN OFFER.

            Folding the questions away leaves a row like the recorded ones above it: pressing it
            brings the questions back, and the bin takes it out. The "add a different role" line goes,
            because it has been added; removing it brings the line back. Same as the career
            editor's collapsed position, which is the same answer on the other screen.
          */}
          {/*
            ONE BOX, WHICHEVER OF THE THREE THINGS THIS ROW IS.

            The offer, the offer opened into questions, and the answered role folded back to a row
            are three states of ONE row, so the frame belongs to the row and not to each state. It
            also has to outlive them: the period below survives Done editing, and when the frame
            was owned by the branches, folding swapped the whole box out and took the period with
            it.
          */}
          {offerAdd && (
          <div style={{ ...tileRow(addingHere, addOpen), padding: 0, overflow: "hidden", flexShrink: 0 }}>
            {/*
              A ROLE THAT HAS BEEN ADDED IS A ROW, NOT AN OFFER, AND IT STAYS ONE.

              Not conditional on being chosen: looking at another answer does not un-add it, any
              more than it deletes a recorded role. Its radio reports whether it is the chosen one
              and pressing it reopens the questions, which is exactly how the rows above behave.
            */}
            {addSummary ? (
              <>
                <ProposedRow
                  summary={addSummary}
                  selected={addingHere}
                  expanded={addingHere && addOpen}
                  onPress={() => onToggleChoice(addK, selectAddHere)}
                  /* The frame is the box's. This is the padding the TileAddRow it replaces carries. */
                  className="px-3 py-2.5"
                />

                {addingHere && addOpen && questions(target, () => onFold(addK), removeAdd)}
              </>
            ) : (
              <>
                <TileAddRow
                  control="radio"
                  label={`Add a different role at ${group.company || "this employer"}`}
                  selected={addingHere}
                  expanded={addOpen}
                  testId="role-add-role"
                  onClick={() => onToggleChoice(addK, selectAddHere)}
                  className="px-3 py-2.5"
                />

                {addingHere && addOpen && questions(target, () => onFold(addK), removeAdd)}
              </>
            )}
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

/*
  "+ Add ..." IS NOT DRAWN HERE ANY MORE. It is TileAddRow, in TileShell, beside the tile and the
  row it sits in - because the career editor offers the same thing about the same employer and was
  drawing its own. Section 46. `control="radio"` is what this form passes: here the row is one of
  three answers and has to be told apart from the other two the way they are told apart from each
  other, which the career editor's plain action must not claim.
*/

/**
 * THE ROLE THEY ADDED, as a row among the ones we already hold.
 *
 * <p>Deliberately the same three lines as {@link PositionRow}: the title, the period and the
 * country, in the same type at the same sizes. A proposed role is still a role, and drawing it
 * differently would invite somebody to read the difference as being about the job rather than
 * about our records.
 *
 * <p>A div rather than a button, matching the career editor's collapsed position card. Nothing
 * is nested in it now: Remove moved into the block the row opens into, see {@link OpenRowChrome}.
 */
function ProposedRow({
  summary,
  showCompany = false,
  selected,
  expanded = false,
  onPress,
  className = "",
}: {
  summary: ProposedSummary;
  /** The new-employer tile has no logo heading above it, so the row names the company. */
  showCompany?: boolean;
  /** Is this the chosen answer. It stays on screen either way. */
  selected: boolean;
  /**
   * Whether this row's drop-down is showing, exactly as {@link PositionRow} reports it.
   *
   * <p>The row STAYS while its questions are open, which is what makes a second press close
   * them. It used to be swapped out for the "add a different role" line the moment it opened, so
   * the answered role vanished behind an offer to add one and the only way back was Done editing.
   */
  expanded?: boolean;
  /**
   * Chooses the row and opens it; pressing it again puts it away.
   *
   * <p>ONE action, because the recorded rows above have one. A press there opens the role and a
   * second press closes it, and this row sat beside them doing something else: a press chose it
   * and left it shut, and a separate pencil was what opened it. The same two rows, one question
   * apart, worked differently depending on which of them we happened to hold a record for.
   */
  onPress: () => void;
  className?: string;
}) {
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    /*
      THE ROW IS THE CONTROL, AND IT CARRIES NOTHING ELSE.

      Left as a div rather than a button because that is what the career editor's collapsed
      position card is, and because a row carrying a control inside it is invalid markup - which
      is how both of this row's controls came to be somewhere else. See OpenRowChrome.
    */
    <div
      data-testid="role-proposed-row"
      role="radio"
      aria-checked={selected}
      tabIndex={0}
      onClick={onPress}
      onKeyDown={e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPress();
        }
      }}
      aria-expanded={expanded}
      className={`${className} cursor-pointer`}
      style={className ? undefined : { ...tileRow(selected, expanded), flexShrink: 0 }}
    >
      <div className="flex items-start gap-2.5">
        {/* Drawn rather than an <input>, exactly as the recorded rows draw theirs. */}
        <span
          aria-hidden="true"
          className={`mt-[2px] flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-full border ${
            selected ? "border-[#2e0562]" : "border-slate-400"
          }`}
        >
          {selected && <span className="h-1.5 w-1.5 rounded-full bg-[#2e0562]" />}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1.5">
            <span className="text-xs font-semibold leading-snug text-slate-900">
              {summary.title}
            </span>
            {/*
              NOTHING BUT THE BADGE AND THE CHEVRON, which is exactly what a recorded role's row
              carries. Pressing the row opens it, so a pencil would name something that has
              already happened, and Remove is inside what the press opens - see DoneEditing.
              Both lived in here and made this row read as a different kind of object from the
              ones above it, and the bin was close enough to the chevron to be hit by accident.
            */}
            <span className="flex shrink-0 items-center gap-1">
              {selected && (
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#2e0562]">
                  Selected
                </span>
              )}
              {/* The same mark the recorded rows carry, saying a second press puts this away. */}
              <Chevron
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${selected ? "text-[#2e0562]" : "text-slate-400"}`}
              />
            </span>
          </div>

          {/*
            THE SUMMARY IS FOR A ROW THAT IS CLOSED, exactly as it is for a recorded one.

            Open, the questions underneath ask these same things, so the lines would be the answer
            printed twice over - once as a record and once as a field.
          */}
          {!expanded && (
            <>
              {showCompany && summary.company && (
                <p className="truncate text-[11px] font-medium text-slate-600">{summary.company}</p>
              )}
              {summary.period && (
                <p className="mt-0.5 text-[11px] tabular-nums text-slate-400">{summary.period}</p>
              )}
              <p className="text-[11px] text-slate-400">{summary.country}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * WHAT AN OPEN ROW CARRIES BESIDES ITS QUESTIONS: Remove, then Done editing.
 *
 * <h2>Done editing stays, although the row also closes itself</h2>
 *
 * <p>Pressing a role opens it and pressing it again puts it away, so strictly this control is a
 * second way to do one thing. It is here because the career editor has it in the same place with
 * the same words, and a contributor who has corrected a career history has already pressed it:
 * matching the other form is worth more than removing a duplicate route out of a block.
 *
 * <p>In the career editor it is also a gate, disabled until the position is valid, which is what
 * stops a half-filled position folding into a card that looks finished. Here there is nothing to
 * gate, so it only folds.
 *
 * <h2>Why removing lives in here rather than on the row</h2>
 *
 * <p>It was on the row twice, and both placements were wrong in the same way. Beside the chevron
 * it sat against the control that opens and closes the row, which is pressed constantly, and it
 * was hit by accident. Moved out into a margin of its own, it cost every tile a band of white
 * that had nothing in it.
 *
 * <p>So it is behind the press that opens the role. Taking a role back out is the one action on
 * this screen that a second press cannot undo, and it is worth the open: everything else about a
 * row is reversible, this is not.
 *
 * <p>Drawn exactly as {@code PositionEditor} draws it, down to the icon size and the destructive
 * hover, because it is the same control.
 */
function OpenRowChrome({
  onDone,
  onRemove,
  removeTitle,
}: {
  onDone: () => void;
  /** Omitted where there is nothing to take out, such as a recorded role opening into its period. */
  onRemove?: () => void;
  removeTitle?: string;
}) {
  return (
    /* Above what it acts on, not below it: mb rather than mt. */
    <div className="mb-2 flex items-center justify-end gap-1">
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          data-testid="role-proposed-remove"
          aria-label={`Remove ${removeTitle ?? "this role"}`}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 size={13} aria-hidden="true" /> Remove
        </button>
      )}
      <button
        type="button"
        onClick={onDone}
        data-testid="role-add-done"
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
      >
        <Check size={13} aria-hidden="true" /> Done editing
      </button>
    </div>
  );
}

/**
 * One position: title, dates, country. No score, no stars, no breakdown to expand.
 *
 * The trajectory's own position rows carry a rating and open into a full category breakdown. Here
 * the question is which job this opinion is about, and a score would be answering a question
 * nobody asked - worse, it would show the reader a judgement of the manager while asking them to
 * form one.
 */
function PositionRow({
  employment,
  selected,
  expanded = null,
  onSelect,
  rated = false,
  children,
}: {
  employment: Employment;
  selected: boolean;
  /**
   * Whether this row's drop-down is showing.
   *
   * <p>Every row in the picker opens into something once it is chosen: a recorded role into the
   * period, and a role we hold no record of into the questions that would make one. Null is still
   * accepted, for a row with nothing to open, and draws no chevron.
   */
  expanded?: boolean | null;
  onSelect: () => void;
  /**
   * This reader has already rated this role, so the row reports it and cannot be chosen.
   *
   * <p>Still a button, and still focusable: a disabled control is skipped by a screen reader, and
   * "why is that one not available" is exactly what somebody needs to hear here. The reason is in
   * the accessible name.
   */
  rated?: boolean;
  /**
   * What the row opens into once it is chosen, inside the row's own frame.
   *
   * <p>A sibling of the button rather than its content: a control inside a control is invalid
   * markup and the inner one stops being reachable, which is the same reason the career editor's
   * collapsed position card is a div carrying two buttons.
   */
  children?: ReactNode;
}) {
  /*
    AN UNCONFIRMED PERIOD IS STILL NOT A PERIOD.

    `periodKnown` is read rather than inferred from the dates being present, exactly as
    employmentPeriod does it: a record can carry a start date nobody ever confirmed, and printing
    it looks identical to a date somebody stated. The wording comes from the career editor's own
    helper so a role reads the same on both screens.

    Where there is nothing to print it SAYS so, rather than dropping the line. Every row then has
    the same three lines, which is what makes four of them scannable - and a row that silently
    omits two of them looks like a different kind of thing from the one above it.
  */
  const period = employment.periodKnown && employment.startDate
    ? periodLabel(employment.startDate, employment.endDate, !employment.endDate)
    : null;
  /*
    COUNTRY ONLY, AND ITS FULL NAME. The payload carries city and state too, and showing them here
    would make the row about a place rather than about a job. "CA" is expanded to "Canada": the geo
    lookup stores the code and the corpus stores the name, and a reader should not be shown which.

    An absence means genuinely unknown rather than "same as the manager": V109 inherits a location
    onto the CURRENT role only, because the manager's present-day location is not evidence about
    where a job was held years ago.
  */
  const country = countryLabel(employment.locationCountry);

  /*
    THE FRAME IS THE ROW'S, THE PADDING IS THE BUTTON'S.

    One tree either way: the box is always here, whether or not anything drops out of it, because
    rendering a bare button when nothing does would unmount and remount the control the moment it
    is chosen. The padding moves onto the button so that pressing anywhere in the row still chooses
    it, and it is taken from the same helper rather than restated, because tileRow steps it down by
    a pixel as the border steps up - restating it as a Tailwind class is how a row starts growing
    as it is clicked.
  */
  const frame = tileRow(selected, expanded === true);
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <div style={{ ...frame, padding: 0, overflow: "hidden", flexShrink: 0 }}>
    <button
      type="button"
      onClick={onSelect}
      /*
        A RATED ROW IS NOT A RADIO AT ALL.

        It was one, reported disabled, which said two contradictory things the moment it started
        opening: a radio announces that pressing it chooses, and `aria-disabled` announces that
        pressing it does nothing. It chooses nothing and it does something, so it is what it now
        behaves as - a disclosure button, with `aria-expanded` below saying which way it is.
      */
      {...(rated ? {} : { role: "radio", "aria-checked": selected })}
      /*
        A DISTINCT ACCESSIBLE NAME. The person's name heads the page and the employer heads this
        tile, so without it a screen reader announces three controls with nearly the same words and
        no way to tell choosing the person from choosing their job.
      */
      aria-label={`${rated ? "Already rated" : "Select role"}: ${
        employment.title ?? "role not recorded"
      }${employment.company ? ` at ${employment.company}` : ""}`}
      data-testid="role-card"
      className="block w-full text-left transition-colors"
      /* Chosen and showing its drop-down are different states, so they are reported separately. */
      aria-expanded={expanded === null ? undefined : expanded}
      style={{ padding: frame.padding }}
    >
      <div className="flex items-start gap-2.5">
        {/* Drawn rather than an <input>, so the whole row is the control. */}
        <span
          aria-hidden="true"
          className={`mt-[2px] flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-full border ${
            rated ? "border-slate-300 bg-slate-100" : selected ? "border-[#2e0562]" : "border-slate-400"
          }`}
        >
          {rated
            ? <Check className="h-2.5 w-2.5 text-slate-400" aria-hidden="true" />
            : selected && <span className="h-1.5 w-1.5 rounded-full bg-[#2e0562]" />}
        </span>

        {/*
          THE RECORD STAYS ON THE ROW, OPEN OR CLOSED.

          The period and the place used to disappear the moment the row opened, because what
          opened under them asked for the same three things as fields and the record would have
          been printed twice, once as a statement and once as a question.

          Nothing under here asks about the job any more, so the three lines are simply the row.
        */}
        <TilePositionLines
          title={employment.title ?? "Role not recorded"}
          period={period}
          country={country}
          strong={selected}
          right={
            /*
              THE SAME PAIR THE ADD ROW CARRIES, in the same order: the badge that says this is
              the answer, then the chevron that says a second press puts it away.
            */
            <span className="flex shrink-0 items-center gap-1.5">
              {rated && (
                <span
                  data-testid="role-card-rated"
                  className="text-[10px] font-semibold uppercase tracking-wide text-slate-400"
                >
                  Already rated
                </span>
              )}
              {selected && !rated && (
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#2e0562]">
                  Selected
                </span>
              )}
              {expanded !== null && (
                <Chevron
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 ${selected ? "text-[#2e0562]" : "text-slate-400"}`}
                />
              )}
            </span>
          }
        />
      </div>
    </button>

    {children}
    </div>
  );
}
