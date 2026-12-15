import type { ChartPalette } from "@/src/core/charts/chart-palette";
import {
  buildRegistrationsTotalOption,
  dailyGains,
  formatPointLabel,
} from "../speaker-chart-options";

const palette: ChartPalette = {
  brand: "rgb(1, 2, 3)",
  warning: "w",
  success: "s",
  danger: "d",
  muted: "m",
  line: "l",
  foreground: "f",
  surface: "su",
};

const points = [
  { date: "2026-12-12", total: 612 },
  { date: "2026-12-13", total: 630 },
  { date: "2026-12-14", total: 1642 },
];

// The option as the builder returns it, narrowed to the parts these tests read.
type Built = {
  tooltip: {
    trigger: string;
    axisPointer: { type: string };
    formatter: (params: unknown) => string;
  };
  xAxis: { data: string[] };
  series: {
    type: string;
    emphasis: { itemStyle: { opacity: number } };
    data: { value: number; itemStyle: { opacity: number } }[];
  }[];
};
const build = () =>
  buildRegistrationsTotalOption(points, palette) as unknown as Built;

describe("dailyGains", () => {
  it("is the day's new bookings: the total minus the day before's, zero for the first day", () => {
    expect(dailyGains(points)).toEqual([0, 18, 1012]);
  });

  it("never goes below zero when the total drops (a booking cancelled after the day)", () => {
    expect(
      dailyGains([
        { date: "2026-12-12", total: 10 },
        { date: "2026-12-13", total: 8 },
      ]),
    ).toEqual([0, 0]);
  });

  it("is empty for no days", () => {
    expect(dailyGains([])).toEqual([]);
  });
});

describe("buildRegistrationsTotalOption", () => {
  it("draws one bar a day with the running total, labelled by day", () => {
    const option = build();

    expect(option.series).toHaveLength(1);
    expect(option.series[0].type).toBe("bar");
    expect(option.series[0].data.map((bar) => bar.value)).toEqual([
      612, 630, 1642,
    ]);
    expect(option.xAxis.data).toEqual(
      points.map((point) => formatPointLabel(point.date)),
    );
    expect(option.xAxis.data[0]).toBe("12 Dec");
  });

  it("is interactive: an axis tooltip with a column highlight, and a bar that turns full on hover", () => {
    const option = build();

    expect(option.tooltip.trigger).toBe("axis");
    expect(option.tooltip.axisPointer.type).toBe("shadow");
    expect(option.series[0].emphasis.itemStyle.opacity).toBe(1);
  });

  it("draws the newest day in full colour and the others lighter", () => {
    const opacities = build().series[0].data.map(
      (bar) => bar.itemStyle.opacity,
    );

    expect(opacities).toEqual([0.5, 0.5, 1]);
  });

  it("the tooltip names the day, the total and the day's new bookings", () => {
    const { formatter } = build().tooltip;

    // ECharts hands an axis tooltip an array with one entry per series.
    expect(formatter([{ dataIndex: 2 }])).toBe(
      "<strong>14 Dec</strong><br/>Registered: <strong>1,642</strong><br/>New that day: +1,012",
    );
  });

  it("the tooltip of the first day shows the total only (no day before to compare with)", () => {
    const { formatter } = build().tooltip;

    expect(formatter([{ dataIndex: 0 }])).toBe(
      "<strong>12 Dec</strong><br/>Registered: <strong>612</strong>",
    );
  });

  it("the tooltip accepts a single entry too, and says nothing for an index it does not know", () => {
    const { formatter } = build().tooltip;

    expect(formatter({ dataIndex: 1 })).toContain("13 Dec");
    expect(formatter({ dataIndex: 9 })).toBe("");
    expect(formatter([])).toBe("");
  });

  it("builds an empty chart for no days without failing", () => {
    const option = buildRegistrationsTotalOption(
      [],
      palette,
    ) as unknown as Built;

    expect(option.series[0].data).toEqual([]);
  });
});
