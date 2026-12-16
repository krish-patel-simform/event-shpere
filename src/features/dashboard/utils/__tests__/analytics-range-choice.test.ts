import { chooseAnalyticsRange } from "../analytics-range-choice";

// 10:00 UTC on 14 Dec is 15:30 IST on 14 Dec.
const NOW = new Date("2026-12-14T10:00:00Z");
const noCustom = { from: "", to: "" };

describe("chooseAnalyticsRange", () => {
  it("sends nothing for the default (30 days): the server's default applies", () => {
    expect(chooseAnalyticsRange("30", noCustom, NOW)).toEqual({
      range: {},
      problem: null,
    });
  });

  it.each([
    ["7", "2026-12-08"],
    ["90", "2026-09-16"],
  ] as const)(
    "the last %s days end today (IST) and include it",
    (preset, from) => {
      expect(chooseAnalyticsRange(preset, noCustom, NOW)).toEqual({
        range: { from, to: "2026-12-14" },
        problem: null,
      });
    },
  );

  it("counts today by the IST day, not the UTC one", () => {
    const lateUtc = new Date("2026-12-14T20:00:00Z"); // already the 15th in India

    expect(chooseAnalyticsRange("7", noCustom, lateUtc).range.to).toBe(
      "2026-12-15",
    );
  });

  it("uses a valid custom range as it is", () => {
    expect(
      chooseAnalyticsRange(
        "custom",
        { from: "2026-12-01", to: "2026-12-10" },
        NOW,
      ),
    ).toEqual({
      range: { from: "2026-12-01", to: "2026-12-10" },
      problem: null,
    });
  });

  it.each([
    ["nothing chosen yet", { from: "", to: "" }],
    ["only a first day", { from: "2026-12-01", to: "" }],
  ])("falls back to the default and says why for %s", (_name, custom) => {
    const choice = chooseAnalyticsRange("custom", custom, NOW);

    expect(choice.range).toEqual({});
    expect(choice.problem).toBe("Choose both a first and a last day.");
  });

  it("falls back and explains a first day after the last", () => {
    const choice = chooseAnalyticsRange(
      "custom",
      { from: "2026-12-10", to: "2026-12-01" },
      NOW,
    );

    expect(choice.range).toEqual({});
    expect(choice.problem).toBe("The first day must not be after the last day");
  });

  it("falls back and explains a range that is too long", () => {
    const choice = chooseAnalyticsRange(
      "custom",
      { from: "2025-01-01", to: "2026-12-01" },
      NOW,
    );

    expect(choice.range).toEqual({});
    expect(choice.problem).toBe("The range can be at most 366 days");
  });
});
