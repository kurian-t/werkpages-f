import { describe, it, expect } from "vitest";
import { placeAnchored } from "./anchoredDropdown";

/**
 * Where a portalled dropdown goes.
 *
 * The maths is tested rather than the hook, because the one case that keeps breaking is a visual
 * viewport shorter than the layout viewport - which is what a mobile keyboard produces, and which
 * no desktop test reproduces by accident. Driving it through the DOM would need a real phone.
 */

/** A desktop window: the visual viewport and the layout viewport are the same thing. */
const DESKTOP = { width: 1280, height: 900, offsetTop: 0, offsetLeft: 0 };

/**
 * A phone with the keyboard open.
 *
 * The layout viewport is still 844 tall and window.innerHeight still says so; the visible part is
 * 420, because the keyboard is drawn over the rest. That gap is the entire bug.
 */
const PHONE_KEYBOARD = { width: 390, height: 420, offsetTop: 0, offsetLeft: 0 };

const field = (top: number) => ({ top, bottom: top + 40, left: 16, width: 358 });

describe("placeAnchored", () => {
  it("puts the list below the field when there is room", () => {
    const style = placeAnchored(field(200), DESKTOP) as any;
    expect(style.top).toBe(244);
    expect(style.bottom).toBeUndefined();
  });

  /**
   * THE REPORTED BUG. "On mobile device typing things into the company field leads to a pop-up
   * that covers the company field. The popup list needs to appear below so I can see the text I'm
   * editing."
   *
   * The field sits at y=400 on a phone whose visible area ends at 420 because the keyboard covers
   * the rest. Measured against the VISIBLE viewport there is no room below and 388px above, so the
   * list opens upward and the field stays readable while you type into it.
   */
  it("opens upward rather than under the keyboard, leaving the field visible", () => {
    const style = placeAnchored(field(400), PHONE_KEYBOARD) as any;
    expect(style.bottom).toBe(24);
    expect(style.top).toBeUndefined();
    /* And it is never taller than the space it was given. */
    expect(style.maxHeight).toBeLessThanOrEqual(388);

    /*
      THE OLD BEHAVIOUR, PINNED, so this test demonstrates the bug and not merely the fix.

      Measuring against the LAYOUT viewport is exactly what the code did before: window.innerHeight
      does not shrink for a keyboard, so it still reads 844. Given that number the list is placed
      BELOW, with its top edge at y=444 - which is 24px INSIDE the keyboard, where none of it can
      be seen or tapped.
    */
    const asItWas = placeAnchored(field(400), { ...PHONE_KEYBOARD, height: 844 }) as any;
    expect(asItWas.top).toBe(444);
    expect(asItWas.top).toBeGreaterThan(PHONE_KEYBOARD.height);
  });

  /**
   * And it does NOT flip for a near-miss.
   *
   * Flipping costs the reader the thing they are typing into, so the bar is deliberately high:
   * downward must be unusable and upward meaningfully better, not merely bigger.
   */
  it("stays below when the space above is only slightly larger", () => {
    /* 150 below (under MIN_USABLE) and 196 above: bigger, but not by enough to be worth it. */
    const style = placeAnchored(field(208), { ...DESKTOP, height: 410 }) as any;
    expect(style.top).toBe(252);
    expect(style.bottom).toBeUndefined();
  });

  it("never hangs off the right-hand edge", () => {
    const style = placeAnchored({ top: 100, bottom: 140, left: 1200, width: 358 },
                                DESKTOP) as any;
    expect(style.left + style.width).toBeLessThanOrEqual(DESKTOP.width - 8);
  });

  it("never renders wider than the window", () => {
    const style = placeAnchored({ top: 100, bottom: 140, left: 0, width: 900 },
                                PHONE_KEYBOARD) as any;
    expect(style.width).toBeLessThanOrEqual(PHONE_KEYBOARD.width - 16);
  });
});
