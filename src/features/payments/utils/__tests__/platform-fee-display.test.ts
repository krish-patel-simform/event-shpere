import {
  currentFee,
  pastFee,
  scheduledFee,
} from "../../__fixtures__/platform-fees";
import {
  findNextChange,
  formatFeeDay,
  formatFeeRecorded,
  formatFeeStart,
  previewSplit,
} from "../platform-fee-display";

describe("findNextChange", () => {
  it("is null when nothing is scheduled", () => {
    expect(findNextChange([currentFee, pastFee])).toBeNull();
    expect(findNextChange([])).toBeNull();
  });

  it("is the scheduled row that starts first", () => {
    const later = {
      ...scheduledFee,
      id: "x",
      effectiveFrom: "2100-01-01T00:00:00.000Z",
    };

    expect(findNextChange([later, currentFee, scheduledFee])).toBe(
      scheduledFee,
    );
  });

  it("is the earliest one wherever it sits in the list", () => {
    const later = {
      ...scheduledFee,
      id: "x",
      effectiveFrom: "2100-01-01T00:00:00.000Z",
    };

    expect(findNextChange([scheduledFee, later])).toBe(scheduledFee);
    expect(findNextChange([later, scheduledFee])).toBe(scheduledFee);
  });

  it("is that row when it is the only one scheduled", () => {
    expect(findNextChange([pastFee, scheduledFee, currentFee])).toBe(
      scheduledFee,
    );
  });
});

describe("dates are shown in India Standard Time", () => {
  it("shows the start with its weekday", () => {
    // 18:30 UTC is midnight in IST, the next day.
    expect(formatFeeStart("2026-12-31T18:30:00.000Z")).toBe(
      "Fri 1 Jan 2027, 00:00",
    );
  });

  it("shows just the day", () => {
    expect(formatFeeDay("2026-08-31T18:30:00.000Z")).toBe("1 Sept 2026");
  });

  it("shows when a row was recorded", () => {
    expect(formatFeeRecorded("2026-11-23T06:12:00.000Z")).toBe(
      "23 Nov 2026, 11:42",
    );
  });
});

describe("previewSplit", () => {
  it("adds the fee on top of the ticket and leaves the ticket to the organizer", () => {
    expect(previewSplit(150000, 6000)).toEqual({
      attendeePays: 156000,
      organizerReceives: 150000,
      platformKeeps: 6000,
    });
  });

  it("charges nothing extra when the fee is off", () => {
    expect(previewSplit(150000, 0).attendeePays).toBe(150000);
  });
});
