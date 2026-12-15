import { describe, expect, it } from "vitest";
import {
  GrowthPair, changeFraction, describeTrend, formatBucket, formatBucketLong, perDay, trend,
} from "./growth";

/**
 * The reading of the growth figures, which is where this feature can mislead.
 *
 * The counts come from the server and are drawn as they arrive. What is computed here is the
 * answer to "are we growing", and that answer is a judgement: a rate, compared with the window
 * before it, with a dead band so ordinary noise does not get reported as a trend.
 */

const pair = (current: number, previous: number): GrowthPair => ({ current, previous });

describe("perDay", () => {
  it("turns a window total into a rate, so windows of different length compare", () => {
    expect(perDay(14, 7)).toBe(2);
    expect(perDay(30, 30)).toBe(1);
  });

  it("never divides by zero", () => {
    expect(perDay(5, 0)).toBe(0);
  });
});

describe("trend", () => {
  /*
    THE DEAD BAND IS THE POINT OF THIS FUNCTION.

    At this product's volumes one extra rating moves a weekly figure by several per cent. Without
    a band, the panel reports "growing" and "shrinking" on alternate days off a product that is
    doing exactly the same thing all week, and an admin learns to ignore it.
  */
  it("calls a small change holding, in both directions", () => {
    expect(trend(pair(102, 100))).toBe("holding");
    expect(trend(pair(96, 100))).toBe("holding");
    expect(trend(pair(100, 100))).toBe("holding");
  });

  it("calls a real move by its name", () => {
    expect(trend(pair(120, 100))).toBe("growing");
    expect(trend(pair(80, 100))).toBe("shrinking");
  });

  it("does not invent a percentage out of zero", () => {
    // There is no percentage increase from nothing, and reporting one would be arithmetic theatre.
    expect(trend(pair(4, 0))).toBe("new");
    expect(changeFraction(pair(4, 0))).toBeNull();
  });

  it("says nothing happened rather than holding, when nothing happened", () => {
    // "Holding" on two empty periods reads as a product ticking along. It is not one.
    expect(trend(pair(0, 0))).toBe("none");
    expect(describeTrend(pair(0, 0))).toBe("nothing in either period");
  });
});

describe("describeTrend", () => {
  it("gives the signed percentage for a real move", () => {
    expect(describeTrend(pair(150, 100))).toBe("+50%");
    expect(describeTrend(pair(50, 100))).toBe("-50%");
  });

  it("says holding rather than a percentage inside the dead band", () => {
    expect(describeTrend(pair(101, 100))).toBe("holding");
  });
});

describe("bucket labels", () => {
  /*
    READ AS UTC, DELIBERATELY. The server truncates in its own timezone and sends a plain date; if
    the browser parsed it locally, an admin west of UTC would see every bucket labelled with the
    day before the one the figures belong to.
  */
  it("labels a day bucket with the day", () => {
    expect(formatBucket("2026-12-15", "day")).toBe("15 Dec");
  });

  it("labels a month bucket with the month", () => {
    expect(formatBucket("2026-12-01", "month")).toBe("Dec 26");
  });

  it("names a week bucket as a week, so it is not read as a single day", () => {
    expect(formatBucketLong("2026-12-14", "week")).toBe("Week of 14 December 2026");
  });

  it("returns an unparseable value unchanged rather than printing Invalid Date", () => {
    expect(formatBucket("not-a-date", "day")).toBe("not-a-date");
  });
});
