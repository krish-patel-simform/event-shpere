import {
  formatCountdown,
  formatHoldEnd,
  secondsUntil,
} from "../hold-countdown";

const NOW = new Date("2027-03-13T09:00:00.000Z");

describe("secondsUntil", () => {
  it("counts the seconds left to the end of the hold", () => {
    expect(secondsUntil("2027-03-13T09:15:00.000Z", NOW)).toBe(900);
  });

  it("rounds a part of a second up, so the clock never shows 00:00 while time is left", () => {
    expect(secondsUntil("2027-03-13T09:00:00.400Z", NOW)).toBe(1);
  });

  it("is 0 at the end and after it, never negative", () => {
    expect(secondsUntil("2027-03-13T09:00:00.000Z", NOW)).toBe(0);
    expect(secondsUntil("2027-03-13T08:00:00.000Z", NOW)).toBe(0);
  });

  it("is 0 for a date it cannot read, so a bad value reads as 'ended' and not as time left", () => {
    expect(secondsUntil("not a date", NOW)).toBe(0);
  });
});

describe("formatCountdown", () => {
  it.each([
    [1721, "28:41"],
    [900, "15:00"],
    [59, "00:59"],
    [0, "00:00"],
    [3600, "1:00:00"],
    [3905, "1:05:05"],
  ])("writes %i seconds as %s", (seconds, text) => {
    expect(formatCountdown(seconds)).toBe(text);
  });

  it("treats a negative number as 00:00", () => {
    expect(formatCountdown(-5)).toBe("00:00");
  });
});

describe("formatHoldEnd", () => {
  it("writes the end as a 24-hour time of day with two digits", () => {
    const text = formatHoldEnd("2027-03-13T09:05:00.000Z");
    expect(text).toMatch(/^\d{2}:\d{2}$/);
  });
});
