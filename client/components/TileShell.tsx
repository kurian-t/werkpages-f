import { type CSSProperties, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { CompanyLogoImg } from "@/components/ManagerCard";

/**
 * THE TILE EVERY CONTRIBUTION FORM IS DRAWN WITH.
 *
 * <p>One employer band with its logo on the outside, the positions as rows within. It is the
 * career trajectory's card, reduced to the parts a form needs: the same 8px radius over a 1px
 * {@code #e2e8f0} frame with a 3px left edge and a 1px shadow, and the same 13px semibold
 * {@code slate-900} primary line.
 *
 * <h2>Why these are numbers and not Tailwind steps</h2>
 *
 * <p>They are the trajectory's own values, lifted verbatim from {@code CompanyCard} in
 * CareerTimeline.tsx. Restating them as the nearest Tailwind step is exactly how two surfaces that
 * are supposed to be the same object drift into being two objects that resemble each other.
 *
 * <h2>Why a module rather than a copy in each form</h2>
 *
 * <p>Section 46. The review form's role picker, the career editor's positions and the locked
 * manager name are three places asking about the same thing, and the first two were drawn twice
 * before this existed. A second copy is how the radius ends up 6 in one place and 8 in the other.
 *
 * <p>Style helpers rather than a wrapper component, because every caller needs the element itself:
 * one is a {@code <button role="radio">}, one carries {@code data-intent} and {@code data-changed}
 * for the moderation tests, and one is a plain box. A wrapper would have to forward all of that.
 */

/** The frame's resting border, and the accent a selected or open tile is drawn in. */
const TILE_BORDER = "#e2e8f0";
const TILE_ACCENT = "#2e0562";

/**
 * The outer tile: white, framed, with the 3px left edge.
 *
 * @param selected drawn in the accent, for the tile that is chosen or open for editing
 */
export function tileFrame(selected = false): CSSProperties {
  return {
    borderRadius: 8,
    /*
      WHITE EITHER WAY. An open tile is not a chosen one: the career editor opens a position to
      correct it, and tinting that read as the position having been picked out of the list.
      Where a tile IS the answer - the review form's "another employer" - the caller spreads
      `tileSelectedTint` over this.
    */
    background: "#ffffff",
    border: selected ? `2px solid ${TILE_ACCENT}` : `1px solid ${TILE_BORDER}`,
    borderLeft: selected ? `3px solid ${TILE_ACCENT}` : `3px solid ${TILE_BORDER}`,
    boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
  };
}

/**
 * One row inside a tile: a position, a choice, a line of record.
 *
 * <p>The padding steps down by a pixel when selected, because the border steps up by one. Without
 * that the row grows as it is chosen and everything below it moves while somebody is clicking.
 */
export function tileRow(selected = false, open = false): CSSProperties {
  return {
    borderRadius: 6,
    border: selected ? `2px solid ${TILE_ACCENT}` : `1px solid ${TILE_BORDER}`,
    /*
      THE FILL NEVER CHANGES WITH SELECTION. The dark purple border is what says "chosen"; washing
      the inside purple as well made a selected row look like a different kind of object from its
      neighbours instead of the same object, picked.

      IT DOES CHANGE WHEN THE ROW OPENS, because an open row is no longer a row. The career
      editor's open position is a white card with the fields sitting on it, and the review
      picker's rows open into those same fields - so on grey they read as a different form
      asking the same questions. Open, they are that card.
    */
    background: open ? "#ffffff" : "#f1f5f9",
    padding: selected ? "9px 11px" : "10px 12px",
  };
}

/** The rule between a tile's header and whatever it opens into. */
export const tileDivider: CSSProperties = { borderTop: `1px solid ${TILE_BORDER}` };

/**
 * The employer at the top of a tile: the logo, the name, and whatever the caller puts to the right.
 *
 * <p><b>The logo is resolved, never guessed.</b> Given a name alone the renderer derives a domain
 * from it - "Zehrs Markets" becomes zehrsmarkets.com - and draws a confident logo belonging to
 * somebody else, which passes any test that only asserts an image appeared. So the domain, the
 * stored URL and the Brandfetch icon are passed through from the company record, and a caller with
 * none of them gets the initial instead.
 */
export function TileCompanyHeader({
  company,
  domain = null,
  logoUrl = null,
  brandfetchIconUrl = null,
  fallback = "Company not recorded",
  subline = null,
  right,
  className = "",
}: {
  company: string | null;
  domain?: string | null;
  logoUrl?: string | null;
  brandfetchIconUrl?: string | null;
  /** What to say when no employer is recorded. Each form has its own wording for this. */
  fallback?: string;
  /**
   * A second line in the text column, under the employer's name.
   *
   * <p>The role, where a tile is about one job. It belongs beside the logo with the employer
   * rather than below the header in a box of its own: "Depot Lead at Northwind Logistics" is one
   * fact, and the manager card on every other page already states it this way.
   */
  subline?: ReactNode;
  /** A control belonging to the employer line, such as a chevron. */
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <CompanyLogoImg
        company={company ?? ""}
        logoUrl={logoUrl ?? undefined}
        domain={domain}
        brandfetchIconUrl={brandfetchIconUrl}
        sizeClass="h-9 w-9"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold leading-tight text-slate-900">
          {company || fallback}
        </span>
        {subline && (
          <span className="mt-0.5 block truncate text-[11px] font-medium leading-tight text-slate-600">
            {subline}
          </span>
        )}
      </span>
      {right}
    </div>
  );
}

/**
 * A PLAIN TILE: the frame, and the padding everything inside a tile sits in.
 *
 * <p>For the blocks that are a tile and nothing more - a panel of rules, who a contribution is
 * posted as, a set of ratings. The employer tile and the position rows have their own structure;
 * this is the box they all share, so a step does not end up half in the tile's language and half
 * in a `rounded-xl border border-border p-5` written years earlier.
 *
 * <p>That mixture is exactly what the review form's second step looked like: its first step was
 * tiles and its second was three differently-framed panels and a column of stars.
 */
export function TileCard({
  children,
  className = "",
  selected = false,
}: {
  children: ReactNode;
  className?: string;
  /** Drawn in the accent, for a tile that is the answer rather than a container. */
  selected?: boolean;
}) {
  return (
    <div style={tileFrame(selected)}>
      <div className={`px-4 pb-4 pt-3 ${className}`}>{children}</div>
    </div>
  );
}

/**
 * A POSITION, AS A TILE STATES IT: the title, then its period and its place beneath.
 *
 * <h2>Why it is here and not in the one screen that first drew it</h2>
 *
 * <p>Section 46. Three lines in a fixed order, at fixed sizes, is what a position looks like on
 * this site, and it is stated in four places: the career trajectory, the review form's role
 * picker, the career editor's collapsed card, and the card the edit-review form opens on. The
 * last two asked the same three things as FIELDS instead, which is the thing this module exists
 * to stop - the same record, drawn two ways, one of them inviting an answer to a question that
 * already has one.
 *
 * <h2>Every line is always printed</h2>
 *
 * <p>A missing period says "Dates not stated" and a missing place says so too, rather than the
 * line being dropped. Every row then has the same three lines, which is what makes a column of
 * them scannable; a row that silently omits two looks like a different kind of object from the
 * one above it.
 *
 * @param right  whatever belongs on the title's own line: a chevron, a SELECTED badge, nothing
 * @param strong the title in full contrast, for the row that is chosen or is the only one
 */
export function TilePositionLines({
  title,
  period,
  country,
  strong = false,
  right,
}: {
  title: string;
  /** Already formatted, because the two callers format it from different shapes. */
  period: string | null;
  /** The country alone and spelled out. A row is about a job, not about a place. */
  country: string | null;
  strong?: boolean;
  right?: ReactNode;
}) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-start justify-between gap-1.5">
        <span
          className={`text-xs font-semibold leading-snug ${
            strong ? "text-slate-900" : "text-slate-600"
          }`}
        >
          {title}
        </span>
        {right}
      </div>
      <p className="mt-0.5 text-[11px] tabular-nums text-slate-400">
        {period || "Dates not stated"}
      </p>
      <p className="text-[11px] text-slate-400">{country || "No location set"}</p>
    </div>
  );
}

/**
 * THE CONTRIBUTION'S SUBJECT, AS ONE TILE, with whatever that step asks inside it.
 *
 * <p>Who, where, which job, then the questions - the same object from the first screen of a
 * contribution to the last. The review form's two steps were a tile and then a page of panels
 * with a column of stars, which is one contribution wearing two faces: "2/2 is a completely
 * different feel".
 *
 * <p>So the step that asks for the ratings draws THIS, and the ratings go in {@code children},
 * in the place the period occupies on the step before. The role row is stated, never a control:
 * nothing is being chosen here, that was settled on the step before.
 *
 * <p>Composed from this module's own parts rather than reusing the picker's tile, because the
 * picker's is a radio group with several employers and rows that open. This is the settled
 * answer, drawn with the same frame, the same header and the same three lines, so the two cannot
 * look like different kinds of object.
 */
export function TileSubjectCard({
  subjectName,
  company,
  domain = null,
  logoUrl = null,
  brandfetchIconUrl = null,
  title,
  period,
  country,
  children,
}: {
  subjectName: string | null;
  company: string | null;
  domain?: string | null;
  logoUrl?: string | null;
  brandfetchIconUrl?: string | null;
  title: string;
  period: string | null;
  country: string | null;
  /** What this step asks, inside the tile, under the role it is about. */
  children?: ReactNode;
}) {
  return (
    /*
      NO ACCENT, ON EITHER THE FRAME OR THE ROW.

      The dark purple means "this is the one you picked" on a screen where several things could
      be. Nothing here can be: the role was settled before this card was drawn. Painting it as a
      selection made the settled card louder than the one somebody actually chooses from, and the
      two steps read as different kinds of object for no reason anybody could name.
    */
    <TileCard>
      {subjectName && (
        <p className="mb-2 text-sm font-semibold leading-tight text-slate-900">{subjectName}</p>
      )}
      {/*
        THE ROLE UNDER THE EMPLOYER, AND THE REST UNDER THE LOGO. No box around any of it.

        The three facts were in a grey framed row, which drew them as a thing you could press on
        a card where nothing is pressable, and separated the job from the employer it was at. The
        title is part of the employer line now - one fact, as the manager card states it
        everywhere else - and the period and the place sit beneath, on the card's own left edge,
        which is the logo's left edge.
      */}
      <TileCompanyHeader
        company={company}
        domain={domain}
        logoUrl={logoUrl}
        brandfetchIconUrl={brandfetchIconUrl}
        fallback="Employer not recorded"
        subline={title}
      />
      <p className="mt-2 text-[11px] tabular-nums text-slate-400">
        {period || "Dates not stated"}
      </p>
      <p className="text-[11px] text-slate-400">{country || "No location set"}</p>
      {children && (
        <div className="mt-3 pt-3" style={tileDivider}>
          {children}
        </div>
      )}
    </TileCard>
  );
}

/**
 * "+ Add ...", as a row inside a tile rather than as a link beside one.
 *
 * <h2>Why it lives here and not on the form that first needed it</h2>
 *
 * <p>Section 46. Two forms ask the same thing - the review form's role picker offers another role
 * at an employer it is showing, and the career editor offers the same role at the same employer -
 * and before this they asked it with two different controls: a radio row inside a tile on one, a
 * full-width dashed button at the foot of the other. The same offer, drawn twice, worded twice.
 *
 * <h2>The radio is the difference between the two forms, so it is a prop</h2>
 *
 * <p>On the review form the row is an ANSWER: one of three things a person may pick, and it has to
 * be told apart from the other two the same way they are told apart from each other, by the radio
 * dot and the word SELECTED. On the career editor nothing is being picked: every position is
 * edited, so the row is a plain action that adds a card. A radio there would claim a choice that
 * is not being made.
 *
 * <p><b>That is the ONLY difference.</b> The frame, the fill, the plus, the type and the chevron
 * are the same on both, because they are the same offer about the same employer and anything else
 * about them differing is the drift this module exists to stop. The chevron in particular is not
 * part of the radio: it says the row opens something below it, which is true on both forms - the
 * questions on one, the new position's card on the other.
 *
 * @param control `"radio"` for a row that is one of several answers, `"none"` for a plain action
 */
export function TileAddRow({
  label,
  onClick,
  testId,
  control = "none",
  selected = false,
  expanded = false,
  className = "",
}: {
  label: string;
  onClick: () => void;
  testId: string;
  control?: "radio" | "none";
  selected?: boolean;
  /** Its questions are showing. Only meaningful for a radio row, which opens into them. */
  expanded?: boolean;
  /** The padding, which differs between a tile-level row and one inside a tile's row column. */
  className?: string;
}) {
  const radio = control === "radio";
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      onClick={onClick}
      {...(radio
        ? {
            role: "radio",
            "aria-checked": selected,
            /* Chosen and showing its questions are different states, so they are reported
               separately. */
            "aria-expanded": expanded,
          }
        : {})}
      data-testid={testId}
      className={`flex w-full items-center gap-2.5 text-left ${className}`}
    >
      {radio && (
        <span
          aria-hidden="true"
          className={`flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-full border ${
            selected ? "border-[#2e0562]" : "border-slate-400"
          }`}
        >
          {selected && <span className="h-1.5 w-1.5 rounded-full bg-[#2e0562]" />}
        </span>
      )}
      <span
        className={`min-w-0 flex-1 truncate text-[13px] font-semibold leading-tight ${
          selected ? "text-[#2e0562]" : "text-slate-600"
        }`}
      >
        <span aria-hidden="true" className="mr-1 text-base leading-none">+</span>
        {label}
      </span>
      {radio && selected && (
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#2e0562]">
          Selected
        </span>
      )}
      <Chevron
        aria-hidden="true"
        className={`h-3.5 w-3.5 shrink-0 ${selected ? "text-[#2e0562]" : "text-slate-400"}`}
      />
    </button>
  );
}
