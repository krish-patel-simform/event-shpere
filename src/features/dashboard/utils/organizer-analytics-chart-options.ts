// Type only (erased at build time): importing the value from "echarts" would ship the whole library.
import type { TooltipComponentFormatterCallbackParams } from "echarts";
import type {
  BarSeriesOption,
  LineSeriesOption,
  PieSeriesOption,
} from "echarts/charts";
import type {
  GridComponentOption,
  LegendComponentOption,
  TooltipComponentOption,
} from "echarts/components";
import type { ComposeOption } from "echarts/core";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import { formatCount } from "@/src/core/format/format-number";
import { formatMoney } from "../../payments";
import type {
  EventAttendance,
  PollSlice,
  TicketSalesDay,
} from "../schemas/organizer-analytics.schemas";
import { formatDayLabel } from "./organizer-chart-options";

// Pure option builders for the organizer's analytics widgets (ticket sales, attendance, poll
// participation): data + theme colours in, ECharts option out. No DOM, so they are unit-tested
// directly; the EChart component only draws what they return. The tooltips and the legends are
// what makes the charts interactive (DASH-7): hover for the exact numbers, click a legend entry to
// hide or show a series or a slice.

type AnalyticsOption = ComposeOption<
  | BarSeriesOption
  | LineSeriesOption
  | PieSeriesOption
  | GridComponentOption
  | TooltipComponentOption
  | LegendComponentOption
>;

const firstOf = (params: TooltipComponentFormatterCallbackParams) =>
  (Array.isArray(params) ? params[0] : params) as
    { dataIndex?: number } | undefined;

/** "Ticket sales" fits in a label; a long event title or poll question is cut with "…". */
export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** Percent of `part` in `whole`, rounded; 0 when there is no whole. */
export function percentOf(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

/** Ticket sales: one point a day, joined by a line. Hover a day for the money and the tickets. */
export function buildTicketSalesOption(
  days: readonly TicketSalesDay[],
  palette: ChartPalette,
): AnalyticsOption {
  return {
    legend: { show: false },
    grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "line" },
      formatter: (params: TooltipComponentFormatterCallbackParams) => {
        const index = firstOf(params)?.dataIndex;
        if (index === undefined || !days[index]) return "";
        const day = days[index];
        return [
          `<strong>${formatDayLabel(day.date)}</strong>`,
          `Sales: <strong>${formatMoney(day.amountCents)}</strong>`,
          `Tickets: ${formatCount(day.tickets)}`,
        ].join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: days.map((day) => formatDayLabel(day.date)),
      axisLine: { lineStyle: { color: palette.line } },
      axisTick: { show: false },
      axisLabel: { color: palette.muted, hideOverlap: true },
    },
    yAxis: {
      type: "value",
      min: 0,
      axisLabel: {
        color: palette.muted,
        formatter: (value: number) => formatMoney(value),
      },
      splitLine: { lineStyle: { color: palette.line } },
    },
    series: [
      {
        name: "Sales",
        type: "line",
        data: days.map((day) => day.amountCents),
        smooth: false,
        // A dot per day only for a short range: 90 dots are noise, a line says it better.
        showSymbol: days.length <= 31,
        symbolSize: 6,
        lineStyle: { color: palette.brand, width: 2 },
        itemStyle: { color: palette.brand },
        areaStyle: { color: palette.brand, opacity: 0.1 },
        emphasis: { focus: "series" },
      },
    ],
  };
}

/**
 * Attendance: for each event two bars side by side, registered and attended. The legend turns
 * either series off. The tooltip adds the share of the registered who came.
 */
export function buildAttendanceOption(
  events: readonly EventAttendance[],
  palette: ChartPalette,
): AnalyticsOption {
  return {
    legend: {
      show: true,
      bottom: 0,
      textStyle: { color: palette.muted },
      itemWidth: 12,
      itemHeight: 12,
    },
    grid: { left: 8, right: 8, top: 16, bottom: 32, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params: TooltipComponentFormatterCallbackParams) => {
        const index = firstOf(params)?.dataIndex;
        if (index === undefined || !events[index]) return "";
        const event = events[index];
        return [
          `<strong>${event.title}</strong>`,
          `Registered: ${formatCount(event.registered)}`,
          `Attended: ${formatCount(event.attended)} (${percentOf(event.attended, event.registered)}%)`,
        ].join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      data: events.map((event) => truncate(event.title, 18)),
      axisLine: { lineStyle: { color: palette.line } },
      axisTick: { show: false },
      axisLabel: { color: palette.muted, interval: 0, hideOverlap: true },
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
        data: events.map((event) => event.registered),
        itemStyle: {
          color: palette.brand,
          opacity: 0.45,
          borderRadius: [2, 2, 0, 0],
        },
        emphasis: { focus: "series" },
      },
      {
        name: "Attended",
        type: "bar",
        data: events.map((event) => event.attended),
        itemStyle: { color: palette.brand, borderRadius: [2, 2, 0, 0] },
        emphasis: { focus: "series" },
      },
    ],
  };
}

/** The colour of slice `index`; the "Other polls" slice is always the quiet one. */
export function sliceColor(
  slice: PollSlice,
  index: number,
  palette: ChartPalette,
): string {
  if (slice.label === "Other polls") return palette.muted;
  const colors = [
    palette.brand,
    palette.success,
    palette.warning,
    palette.danger,
    palette.foreground,
  ];
  return colors[index % colors.length];
}

/**
 * Poll participation: a pie, one slice per poll (the most voted ones, and "Other polls"). Hover a
 * slice for the voters and the share; click a legend entry to take a poll out of the pie.
 */
export function buildPollParticipationOption(
  slices: readonly PollSlice[],
  palette: ChartPalette,
): AnalyticsOption {
  return {
    legend: {
      show: true,
      bottom: 0,
      textStyle: { color: palette.muted },
      itemWidth: 12,
      itemHeight: 12,
      formatter: (name: string) => truncate(name, 28),
    },
    tooltip: {
      trigger: "item",
      formatter: "{b}<br/><strong>{c}</strong> voters ({d}%)",
    },
    series: [
      {
        name: "Poll participation",
        type: "pie",
        radius: "62%",
        center: ["50%", "42%"],
        // A slice's name is the poll's question: it can be long, so no labels on the slices
        // (the legend and the tooltip carry the names).
        label: { show: false },
        labelLine: { show: false },
        itemStyle: { borderColor: palette.surface, borderWidth: 2 },
        data: slices.map((slice, index) => ({
          name: slice.label,
          value: slice.voters,
          itemStyle: { color: sliceColor(slice, index, palette) },
        })),
        emphasis: { scale: true, scaleSize: 6 },
      },
    ],
  };
}
