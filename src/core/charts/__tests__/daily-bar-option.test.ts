import type { ChartPalette } from "../chart-palette";
import { buildDailyBarOption, type DailyBar } from "../daily-bar-option";

const palette: ChartPalette = {
  brand: "rgb(0, 0, 255)",
  warning: "rgb(255, 165, 0)",
  success: "rgb(0, 128, 0)",
  danger: "rgb(255, 0, 0)",
  muted: "rgb(120, 120, 120)",
  line: "rgb(220, 220, 220)",
  foreground: "rgb(0, 0, 0)",
  surface: "rgb(255, 255, 255)",
};

const bars: DailyBar[] = [
  { key: "2026-11-12", label: "Thu 12 Nov", count: 2, amount: 79_800 },
  { key: "2026-11-13", label: "Fri 13 Nov", count: 1, amount: -100_100 },
];

const money = (cents: number) => `$${(cents / 100).toFixed(0)}`;

describe("buildDailyBarOption", () => {
  const option = buildDailyBarOption(bars, palette, {
    seriesName: "Earned",
    formatAmount: money,
  });

  it("draws one bar per group, labelled with the group's name", () => {
    expect(option.xAxis).toMatchObject({
      type: "category",
      data: ["Thu 12 Nov", "Fri 13 Nov"],
    });
    const [series] = option.series as { name: string; data: unknown[] }[];
    expect(series.name).toBe("Earned");
    expect(series.data).toHaveLength(2);
  });

  it("draws a group below zero in the danger colour, so it is not missed", () => {
    const [series] = option.series as {
      data: { value: number; itemStyle: { color: string } }[];
    }[];
    expect(series.data[0]).toMatchObject({
      value: 79_800,
      itemStyle: { color: palette.brand },
    });
    expect(series.data[1]).toMatchObject({
      value: -100_100,
      itemStyle: { color: palette.danger },
    });
  });

  it("writes amounts with the formatter it was given, in the tooltip and on the axis", () => {
    const tooltip = option.tooltip as {
      valueFormatter: (v: unknown) => string;
    };
    expect(tooltip.valueFormatter(79_800)).toBe("$798");
    const yAxis = option.yAxis as {
      axisLabel: { formatter: (v: number) => string };
    };
    expect(yAxis.axisLabel.formatter(100_000)).toBe("$1000");
  });

  it("takes its colours from the theme", () => {
    const xAxis = option.xAxis as { axisLabel: { color: string } };
    expect(xAxis.axisLabel.color).toBe(palette.muted);
  });

  it("builds an empty chart from no data", () => {
    const empty = buildDailyBarOption([], palette, {
      seriesName: "Earned",
      formatAmount: money,
    });
    expect((empty.series as { data: unknown[] }[])[0].data).toEqual([]);
  });
});
