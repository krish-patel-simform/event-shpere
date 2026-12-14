import {
  CLOSING_TIME_INVALID,
  CLOSING_TIME_PAST,
  CLOSING_TIME_REQUIRED,
  NO_AUTO_CLOSE,
  earliestClosingInput,
  resolveAutoClose,
} from "../auto-close";

const ZONE = "Asia/Kolkata";
// 14:05:30 in India.
const NOW = new Date("2026-12-10T08:35:30.000Z");

describe("resolveAutoClose", () => {
  it("has no closing time for 'never'", () => {
    expect(resolveAutoClose(NO_AUTO_CLOSE, ZONE, NOW)).toEqual({
      closing: null,
      error: null,
    });
  });

  it("turns a preset into a length, which the server counts from its own clock", () => {
    expect(
      resolveAutoClose({ choice: "10", at: "" }, ZONE, NOW).closing,
    ).toEqual({ closesInMinutes: 10 });
    expect(
      resolveAutoClose({ choice: "60", at: "" }, ZONE, NOW).closing,
    ).toEqual({ closesInMinutes: 60 });
  });

  it("gives the same length whatever this device's clock says", () => {
    const behind = new Date("2020-01-01T00:00:00.000Z");
    const ahead = new Date("2099-01-01T00:00:00.000Z");

    expect(resolveAutoClose({ choice: "5", at: "" }, ZONE, behind)).toEqual({
      closing: { closesInMinutes: 5 },
      error: null,
    });
    expect(resolveAutoClose({ choice: "5", at: "" }, ZONE, ahead)).toEqual({
      closing: { closesInMinutes: 5 },
      error: null,
    });
  });

  it("reads a typed time on the clock of the session's zone", () => {
    expect(
      resolveAutoClose({ choice: "custom", at: "2026-12-10T15:00" }, ZONE, NOW),
    ).toEqual({
      closing: { closedAt: "2026-12-10T09:30:00.000Z" },
      error: null,
    });
  });

  it("asks for a time when 'At a set time' is empty", () => {
    expect(
      resolveAutoClose({ choice: "custom", at: "" }, ZONE, NOW).error,
    ).toBe(CLOSING_TIME_REQUIRED);
  });

  it("refuses text that is not a date and time", () => {
    expect(
      resolveAutoClose({ choice: "custom", at: "2026-02-31T10:00" }, ZONE, NOW)
        .error,
    ).toBe(CLOSING_TIME_INVALID);
  });

  it("refuses a time that is not after now", () => {
    // 14:05 is before 14:05:30, and the next minute is the first one that is after now.
    expect(
      resolveAutoClose({ choice: "custom", at: "2026-12-10T14:05" }, ZONE, NOW)
        .error,
    ).toBe(CLOSING_TIME_PAST);
    expect(
      resolveAutoClose({ choice: "custom", at: "2026-12-09T14:05" }, ZONE, NOW)
        .error,
    ).toBe(CLOSING_TIME_PAST);
    expect(
      resolveAutoClose({ choice: "custom", at: "2026-12-10T14:06" }, ZONE, NOW)
        .error,
    ).toBeNull();
  });

  it("refuses a time equal to now", () => {
    const exact = new Date("2026-12-10T08:35:00.000Z"); // 14:05:00 sharp

    expect(
      resolveAutoClose(
        { choice: "custom", at: "2026-12-10T14:05" },
        ZONE,
        exact,
      ).error,
    ).toBe(CLOSING_TIME_PAST);
  });
});

describe("earliestClosingInput", () => {
  it("is the start of the next whole minute on the session's clock", () => {
    expect(earliestClosingInput(NOW, ZONE)).toBe("2026-12-10T14:06");
  });

  it("is a time resolveAutoClose accepts", () => {
    const earliest = earliestClosingInput(NOW, ZONE);

    expect(
      resolveAutoClose({ choice: "custom", at: earliest }, ZONE, NOW).error,
    ).toBeNull();
  });
});
