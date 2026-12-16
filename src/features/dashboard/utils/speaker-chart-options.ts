// Type only (erased at build time): importing the value from "echarts" would ship the whole library.
import type { TooltipComponentFormatterCallbackParams } from "echarts";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import { formatCount } from "@/src/core/format/format-number";
import type { SpeakerRegistrationPoint } from "../schemas/speaker-dashboard.schemas";
import { formatWeekLabel, type BarChartOption } from "./chart-options";

// Pure option builder for the speaker dashboard: data + theme colours in, ECharts option out. No
// DOM, so it is unit-tested directly; the EChart component only draws what it returns.

/** "2026-12-14" → "14 Dec": the same label the other dashboard charts use. */
export const formatPointLabel = formatWeekLabel;

/** How many bookings came in on each day: the running total minus the day before's. */
export function dailyGains(
  points: readonly SpeakerRegistrationPoint[],
): number[] {
  return points.map((point, index) =>
    index === 0 ? 0 : Math.max(0, point.total - points[index - 1].total),
  );
}

/**
 * The running total, one bar a day. Hovering a bar (or anywhere in its column) highlights it and
 * opens a tooltip with the day, the total and how many bookings came in that day. The newest day
 * is drawn in full colour, the others lighter; the hovered one always turns full.
 */
export function buildRegistrationsTotalOption(
  points: readonly SpeakerRegistrationPoint[],
  palette: ChartPalette,
): BarChartOption {
  const gains = dailyGains(points);
  const lastIndex = points.length - 1;

  return {
    legend: { show: false },
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      // The first day has no day before it, so it shows the total only.
      formatter: (params: TooltipComponentFormatterCallbackParams) => {
        const [first] = Array.isArray(params) ? params : [params];
        const index = first?.dataIndex;
        if (index === undefined || !points[index]) return "";
        const point = points[index];
        const lines = [
          `<strong>${formatPointLabel(point.date)}</strong>`,
          `Registered: <strong>${formatCount(point.total)}</strong>`,
        ];
        if (index > 0)
          lines.push(`New that day: +${formatCount(gains[index])}`);
        return lines.join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      data: points.map((point) => formatPointLabel(point.date)),
      axisLine: { lineStyle: { color: palette.line } },
      axisTick: { show: false },
      axisLabel: { color: palette.muted, hideOverlap: true },
    },
    yAxis: {
      type: "value",
      minInterval: 1,
      axisLabel: { color: palette.muted },
      splitLine: { lineStyle: { color: palette.line } },
    },
    series: [
      {
        name: "Registered",
        type: "bar",
        data: points.map((point, index) => ({
          value: point.total,
          itemStyle: {
            color: palette.brand,
            opacity: index === lastIndex ? 1 : 0.5,
            borderRadius: [2, 2, 0, 0],
          },
        })),
        // The bar under the pointer turns to full colour; the pointer's shadow shows its column.
        emphasis: { itemStyle: { opacity: 1 } },
      },
    ],
  };
}
