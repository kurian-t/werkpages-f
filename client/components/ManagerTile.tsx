import { Link } from "react-router-dom";

/**
 * The box every manager tile is drawn in.
 *
 * <p><b>One implementation of the outer card, always.</b> What goes inside differs by surface —
 * a live manager shows a rating, a gated one shows a blurred placeholder, a teaser shows an
 * invented role — but the box itself does not. Size, corners, padding, border, shadow and hover
 * are decided here and nowhere else.
 *
 * <p>This exists because they were decided in three places. `ManagerCard` fixed its own height,
 * `LockedManagerCard` had no height at all, and `CompanyProfile` carried a third copy called
 * `GhostManagerCard` whose comments claimed — in three separate places — to match the others.
 * They sat in one grid on one page, and the teasers stood a head taller than the managers beside
 * them. A comment asserting two files agree is not a mechanism for keeping them agreeing.
 *
 * <p><b>Height comes from the grid row, not from the card.</b> A card that sizes itself to its own
 * content is what makes one tile taller than its neighbours.
 *
 * <p>And the row height is a <b>fixed</b> 230px rather than `minmax(…, auto)`. With `auto`, each
 * row sizes to its own tallest card independently — so a grid holding a gated tile, an ungated one
 * and a teaser came out at 220.8px, 214.8px and 210px in three consecutive rows. Every tile
 * matched its neighbours and no two rows matched each other, which reads exactly like the bug it
 * was supposed to have fixed. 230 clears the tallest variant measured; the cap is deliberate, so
 * a future variant that would overflow it fails the size regression instead of silently
 * stretching its row.
 *
 * <p><b>205, measured — not guessed.</b> It was 230, set when the cards carried more. The tallest
 * content across every surface and variant now measures 159px, and the box adds 20px of padding
 * top and bottom, so 199 is what the tallest tile actually needs. 205 keeps a small buffer over
 * that. At 230 every tile carried about 31px of dead space and a company tile — 99px of content —
 * carried ninety. Re-measure before changing it again; the number is only ever as good as the
 * content it was taken from.
 */
export const TILE_ROW_HEIGHT = 205;
export const TILE_GRID =
  "grid grid-cols-2 auto-rows-[205px] gap-3 min-[420px]:grid-cols-[repeat(auto-fill,200px)] min-[420px]:gap-4";

export function ManagerTile({
  to,
  onClick,
  onNavigate,
  tone = "default",
  inert = false,
  layout = "grid",
  testId,
  children,
}: {
  /** Where the tile goes. Omitted for a tile that is not clickable. */
  to?: string;
  /**
   * For a tile that acts rather than navigates - the company tiles decide their own destination.
   *
   * <p>Here so those tiles can use this shell instead of carrying a fourth copy of it. That copy
   * is exactly how the sizes drifted apart again: it sat in a grid of its own with
   * `minmax(180px, auto)` rows, so company tiles came out 180px tall beside 230px manager tiles.
   */
  onClick?: () => void;
  /**
   * Fired when a LINKED tile is followed, as distinct from {@link onClick}, which replaces the
   * navigation entirely.
   *
   * <p>Here so a tile can record that somebody found who they were looking for without taking over
   * where it goes. Attached to the Link rather than wrapped around it, so the navigation is
   * untouched and a failure in the callback cannot swallow the click.
   */
  onNavigate?: () => void;
  /**
   * Where this tile is being placed.
   *
   * <p><b>grid</b> — in a {@link TILE_GRID}: a fixed 200px column, filling its row's height so
   * every tile in the row matches. <b>stack</b> — in a plain vertical list, as the search form
   * uses: full width, its own height. The two are genuinely different placements, not a styling
   * preference, and a tile sized for one looks wrong in the other.
   */
  layout?: "grid" | "stack";
  /** Pending tiles are amber, so a submission awaiting review reads as different at a glance. */
  tone?: "default" | "pending";
  /** A tile that represents nobody — the teaser slots. No hover, no pointer, no link. */
  inert?: boolean;
  testId?: string;
  children: React.ReactNode;
}) {
  const box = layout === "grid"
    // min-h as well as h-full, so a tile dropped into something that is not a TILE_GRID still has
    // a sensible floor rather than collapsing to its content.
    ? "h-full min-h-[205px] w-full min-[420px]:w-[200px]"
    : "w-full";
  const className =
    // overflow-hidden: content is clipped to the card rather than escaping its corners, which is
    // what the rounded border is for. It was on the locked card before this shell existed.
    `group relative flex ${box} min-w-0 flex-col overflow-hidden rounded-2xl border bg-card p-4 shadow-sm transition-all sm:p-5 ` +
    (inert
      ? "select-none pointer-events-none border-border"
      : tone === "pending"
        ? "border-amber-300 hover:shadow-md hover:border-amber-400 hover:shadow-amber-100"
        : "border-border hover:shadow-md hover:border-[#2e0562]/30 hover:shadow-[#2e0562]/5");

  if (onClick && !inert) {
    return (
      <button type="button" onClick={onClick} className={`${className} text-left`}
              data-testid={testId ?? "manager-tile"}>
        {children}
      </button>
    );
  }
  if (!to || inert) {
    return <div className={className} data-testid={testId ?? "manager-tile"}>{children}</div>;
  }
  return <Link to={to} className={className} data-testid={testId ?? "manager-tile"}
               onClick={onNavigate}>{children}</Link>;
}
