import type { BarSeriesOption } from "echarts/charts";
import type {
  GridComponentOption,
  TooltipComponentOption,
} from "echarts/components";
import type { ComposeOption } from "echarts/core";
import type { ChartPalette } from "./chart-palette";

// A pure option builder (data and theme colours in, ECharts option out), so it is unit-tested
// without a DOM. The EChart component only draws what it returns.

export type DailyBar = {
  /** Stable key of the group (a day, a week or a month). */
  key: string;
  /** What the axis and the table show: "Tue 10 Nov". */
  label: string;
  /** How many payments are in the group. */
  count: number;
  /** The money in the group, in cents. Below zero when refunds outweigh payments. */
  amount: number;
};

export type DailyBarOption = ComposeOption<
  BarSeriesOption | GridComponentOption | TooltipComponentOption
>;

/** One bar per group; a group below zero is drawn in the danger colour so it is not missed. */
export function buildDailyBarOption(
  bars: readonly DailyBar[],
  palette: ChartPalette,
  {
    seriesName,
    formatAmount,
  }: { seriesName: string; formatAmount: (cents: number) => string },
): DailyBarOption {
  return {
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      valueFormatter: (value) => formatAmount(Number(value)),
    },
    xAxis: {
      type: "category",
      data: bars.map((bar) => bar.label),
      axisLine: { lineStyle: { color: palette.line } },
      axisTick: { show: false },
      axisLabel: { color: palette.muted, hideOverlap: true },
    },
    yAxis: {
      type: "value",
      axisLabel: {
        color: palette.muted,
        formatter: (value: number) => formatAmount(value),
      },
      splitLine: { lineStyle: { color: palette.line } },
    },
    series: [
      {
        name: seriesName,
        type: "bar",
        data: bars.map((bar) => ({
          value: bar.amount,
          itemStyle: {
            color: bar.amount < 0 ? palette.danger : palette.brand,
            borderRadius: bar.amount < 0 ? [0, 0, 2, 2] : [2, 2, 0, 0],
          },
        })),
        emphasis: { focus: "series" },
      },
    ],
  };
}
