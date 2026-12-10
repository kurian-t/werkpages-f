import { useEffect, useState } from "react";

/**
 * Where a portalled dropdown goes, for every control that has one.
 *
 * <p>Written three times — the location field, the role picker and the company picker — with three
 * slightly different answers and one shared omission: none of them looked at the edge of the
 * screen. A list anchored to a field near the right-hand side ran off it, and a list opened near
 * the bottom ran past it, so the options a reader most needed were the ones they could not see.
 *
 * <p>Portalled to the body on purpose: these controls sit inside cards with their own overflow, and
 * a dropdown clipped by its container is worse than no dropdown. That is also why the position has
 * to be computed rather than inherited.
 */

/** Breathing room between the list and the edge of the window. */
const MARGIN = 8;
/** Below this there is not enough room to be worth opening downward. */
const MIN_USABLE = 160;

/**
 * The part of the window a person can actually see, which on a phone is not the window.
 *
 * <p>{@code window.innerHeight} does NOT shrink when a mobile keyboard opens: the layout viewport
 * stays its full height and the keyboard is drawn over it. So a list placed with that number
 * believes it has hundreds of pixels below the field when it has none, and the browser's own
 * scroll-into-view then slides the field up underneath a list that is fixed where it was put.
 *
 * <p>That is the reported bug, in the reporter's words: "on mobile device typing things into the
 * company field leads to a pop-up that covers the company field". {@code visualViewport} is the
 * only thing that knows where the keyboard is.
 */
function visible() {
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  return {
    width:  vv?.width  ?? window.innerWidth,
    height: vv?.height ?? window.innerHeight,
    /* How far the visual viewport has been pushed down or scrolled within the layout one. */
    offsetTop:  vv?.offsetTop  ?? 0,
    offsetLeft: vv?.offsetLeft ?? 0,
  };
}

export interface AnchoredStyle extends React.CSSProperties {}

/**
 * Where the list goes, as arithmetic with no DOM in it.
 *
 * <p>Pulled out so the one case that keeps breaking can be asserted without a phone: a visual
 * viewport shorter than the layout viewport, which is what a mobile keyboard produces and what no
 * desktop test ever reproduces by accident.
 *
 * @param rect the anchor's position, in client coordinates
 * @param view the part of the window a person can see; see {@link visible}
 */
export function placeAnchored(
  rect: { top: number; bottom: number; left: number; width: number },
  view: { width: number; height: number; offsetTop: number; offsetLeft: number },
): AnchoredStyle {
  const viewportW = view.width;
  /*
    The bottom edge a reader can see, in the same coordinates getBoundingClientRect uses. With a
    keyboard open this is well above window.innerHeight; without one it is the same.
  */
  const visibleBottom = view.offsetTop + view.height;

  // Never wider than the window, and never hanging off either edge - a list that starts past the
  // right-hand side is unreachable however correct its anchor was.
  const width = Math.min(rect.width, viewportW - MARGIN * 2);
  const left  = Math.max(MARGIN, Math.min(rect.left + view.offsetLeft,
                                          viewportW + view.offsetLeft - width - MARGIN));

  const below = visibleBottom - rect.bottom - MARGIN - 4;
  const above = rect.top - view.offsetTop - MARGIN - 4;
  /*
    BELOW, UNLESS BELOW GENUINELY WILL NOT DO. Asked for directly: "the popup list with companies
    to pick from needs to appear below so I can see the text I'm editing." Keeping the field
    visible while you type into it matters more than showing one extra option, so the bar for
    flipping is deliberately high: downward has to be unusable AND upward has to be meaningfully
    better, not merely bigger by a pixel.
  */
  const openUp = below < MIN_USABLE && above > below + MIN_USABLE / 2;

  return {
    position: "fixed",
    left,
    width,
    // Capped and scrollable rather than allowed to run past the edge: a reader can scroll a short
    // list, but cannot scroll to something rendered outside the window.
    maxHeight: Math.max(120, openUp ? above : below),
    overflowY: "auto",
    ...(openUp
      ? { bottom: visibleBottom - rect.top + 4 }
      : { top: rect.bottom + 4 }),
  };
}

/**
 * Positions a list against its anchor, inside the viewport.
 *
 * @param anchor the element the list belongs to
 * @param open   whether the list is showing; nothing is measured while it is not
 * @param deps   anything that changes the list's size, so it is re-measured
 */
export function useAnchoredPosition(
  anchor: React.RefObject<HTMLElement>,
  open: boolean,
  deps: unknown[] = [],
  zIndex = 9999,
): AnchoredStyle {
  const [style, setStyle] = useState<AnchoredStyle>({});

  /** Whether two placements would render identically, so an unchanged frame writes nothing. */
  const same = (a: AnchoredStyle, b: AnchoredStyle) =>
    a.top === b.top && a.bottom === b.bottom && a.left === b.left
    && a.width === b.width && a.maxHeight === b.maxHeight;

  useEffect(() => {
    if (!open || !anchor.current) return;
    let frame = 0;

    const place = () => {
      const el = anchor.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      /*
        A zero-width measurement means layout has not settled - these fields swap between their
        summary and their input, and a list can open across that moment. Writing it through gives
        the portalled list width:0: an element that exists, holds every option, and cannot be seen
        or clicked. Better to wait a frame and measure again.
      */
      if (rect.width === 0) { frame = requestAnimationFrame(place); return; }
      const next = { ...placeAnchored(rect, visible()), zIndex };
      /*
        Only write when it actually moved. This runs every frame while the list is open, and
        setting state to an equal object each time would re-render the list sixty times a second.
      */
      setStyle((current) => same(current, next) ? current : next);
    };

    /*
      MEASURED EVERY FRAME WHILE OPEN, not only on scroll and resize.

      Reported with a screenshot: the role suggestions covered the title field they belong to, in
      a modal, while somebody was typing into it. The anchor had MOVED since the list opened -
      a modal animating in, a step changing height, a validation line appearing above the field -
      and none of those fire scroll or resize, so the list stayed where it was first put and the
      field slid underneath it.

      The same cause as the company list "overlapping the typed company name". A guard existed for
      a width of zero, which catches layout that has not started; nothing caught layout that
      settles somewhere else a few frames later.

      A ResizeObserver on the anchor would miss it too: the anchor's SIZE does not change when the
      thing above it grows. What matters is its position, and reading that is one
      getBoundingClientRect per frame against an element already in the layout tree, for as long
      as a dropdown is open. The loop stops the moment it closes.
    */
    const tick = () => {
      place();
      frame = requestAnimationFrame(tick);
    };
    tick();
    // The anchor moves when the page scrolls or the window changes shape, and a list left behind at
    // its old coordinates is pointing at nothing. Capture, so scrolling containers count too.
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    /*
      The keyboard opening fires neither of the two above. It resizes the VISUAL viewport only,
      and on iOS it scrolls it as well, so without these a list placed before the keyboard
      appeared stays exactly where it was while the field moves out from under it.
    */
    const vv = window.visualViewport;
    vv?.addEventListener("resize", place);
    vv?.addEventListener("scroll", place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      vv?.removeEventListener("resize", place);
      vv?.removeEventListener("scroll", place);
    };
  }, [open, anchor, zIndex, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps

  return style;
}
