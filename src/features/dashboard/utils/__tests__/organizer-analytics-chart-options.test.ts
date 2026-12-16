import type { ChartPalette } from "@/src/core/charts/chart-palette";
import {
  buildAttendanceOption,
  buildPollParticipationOption,
  buildTicketSalesOption,
  percentOf,
  sliceColor,
  truncate,
} from "../organizer-analytics-chart-options";

const palette: ChartPalette = {
  brand: "brand",
  warning: "warning",
  success: "success",
  danger: "danger",
  muted: "muted",
  line: "line",
  foreground: "foreground",
  surface: "surface",
};

type SeriesList = { name?: string; type?: string; data?: unknown[] }[];
const seriesOf = (option: { series?: unknown }) => option.series as SeriesList;

describe("truncate", () => {
  it("keeps short text and cuts long text with an ellipsis, never longer than max", () => {
    expect(truncate("Short", 10)).toBe("Short");
    expect(truncate("A very long event title", 10)).toBe("A very lo…");
    expect(truncate("A very long event title", 10).length).toBeLessThanOrEqual(
      10,
    );
  });
});

describe("percentOf", () => {
  it("rounds, and is 0 (not NaN) when there is no whole", () => {
    expect(percentOf(80, 100)).toBe(80);
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBe(0);
  });
});

describe("buildTicketSalesOption", () => {
  const days = [
    { date: "2026-12-01", amountCents: 30000, tickets: 2 },
    { date: "2026-12-02", amountCents: 0, tickets: 0 },
  ];

  it("is ONE line series with a point per day, in cents", () => {
    const series = seriesOf(buildTicketSalesOption(days, palette));

    expect(series).toHaveLength(1);
    expect(series[0].type).toBe("line");
    expect(series[0].data).toEqual([30000, 0]);
  });

  it("labels the days like the other dashboard charts", () => {
    const option = buildTicketSalesOption(days, palette);

    expect((option.xAxis as { data: string[] }).data).toEqual([
      "1 Dec",
      "2 Dec",
    ]);
  });

  it("shows a dot per day for a short range and none for a long one", () => {
    const long = Array.from({ length: 60 }, (_, i) => ({
      date: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`,
      amountCents: 0,
      tickets: 0,
    }));

    expect(
      (
        buildTicketSalesOption(days, palette).series as {
          showSymbol: boolean;
        }[]
      )[0].showSymbol,
    ).toBe(true);
    expect(
      (
        buildTicketSalesOption(long, palette).series as {
          showSymbol: boolean;
        }[]
      )[0].showSymbol,
    ).toBe(false);
  });

  it("tells the money and the tickets of the hovered day", () => {
    const option = buildTicketSalesOption(days, palette);
    const formatter = (option.tooltip as { formatter: (p: unknown) => string })
      .formatter;

    const text = formatter([{ dataIndex: 0 }]);

    expect(text).toContain("1 Dec");
    expect(text).toContain("$300");
    expect(text).toContain("Tickets: 2");
    expect(formatter([{ dataIndex: 9 }])).toBe("");
  });

  it("draws an empty range as a flat line, not an error", () => {
    expect(() => buildTicketSalesOption([], palette)).not.toThrow();
  });
});

describe("buildAttendanceOption", () => {
  const events = [
    {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Design Systems Engineering Day",
      registered: 100,
      attended: 80,
    },
  ];

  it("has two bar series, registered and attended, and a legend that can turn each off", () => {
    const option = buildAttendanceOption(events, palette);
    const series = seriesOf(option);

    expect(series.map((s) => s.name)).toEqual(["Registered", "Attended"]);
    expect(series.every((s) => s.type === "bar")).toBe(true);
    expect((option.legend as { show: boolean }).show).toBe(true);
  });

  it("cuts a long event title on the axis and keeps the full one in the tooltip", () => {
    const option = buildAttendanceOption(events, palette);
    const label = (option.xAxis as { data: string[] }).data[0];
    const formatter = (option.tooltip as { formatter: (p: unknown) => string })
      .formatter;

    expect(label.length).toBeLessThanOrEqual(18);
    expect(formatter([{ dataIndex: 0 }])).toContain(events[0].title);
    expect(formatter([{ dataIndex: 0 }])).toContain("Attended: 80 (80%)");
  });
});

describe("buildPollParticipationOption", () => {
  const slices = [
    { label: "Which track next?", voters: 40 },
    { label: "Other polls", voters: 10 },
  ];

  it("is one pie whose slices are the polls and their voters", () => {
    const series = seriesOf(buildPollParticipationOption(slices, palette));

    expect(series).toHaveLength(1);
    expect(series[0].type).toBe("pie");
    expect(series[0].data).toEqual([
      expect.objectContaining({ name: "Which track next?", value: 40 }),
      expect.objectContaining({ name: "Other polls", value: 10 }),
    ]);
  });

  it("colours 'Other polls' with the quiet colour, whatever its place", () => {
    expect(sliceColor(slices[1], 1, palette)).toBe("muted");
    expect(sliceColor(slices[0], 0, palette)).toBe("brand");
  });

  it("reuses the colours after the fifth slice instead of running out", () => {
    expect(sliceColor({ label: "x", voters: 1 }, 5, palette)).toBe("brand");
  });

  it("has a legend (click to hide a poll) and a tooltip with the share", () => {
    const option = buildPollParticipationOption(slices, palette);

    expect((option.legend as { show: boolean }).show).toBe(true);
    expect((option.tooltip as { formatter: string }).formatter).toContain(
      "{d}%",
    );
  });
});
