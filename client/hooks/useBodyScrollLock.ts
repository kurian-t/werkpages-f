import { useEffect } from "react";

/**
 * STOPS THE PAGE BEHIND A FULL-SCREEN FORM FROM SCROLLING.
 *
 * <p>The profile's stepped forms are {@code fixed inset-0} over the page rather than a route of
 * their own, and the page underneath keeps its own scrollbar - so a tall form showed TWO bars down
 * the right edge, its own and the profile's, and the wheel moved whichever one the pointer
 * happened to be over.
 *
 * <p>The previous value is restored rather than cleared, because something else may have set it.
 *
 * <p>The three resume overlays each carry their own copy of this effect; they predate the hook and
 * are left alone rather than converted alongside an unrelated fix.
 */
export function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [locked]);
}
