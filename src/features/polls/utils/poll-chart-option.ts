import type { BarSeriesOption, PieSeriesOption } from "echarts/charts";
import type {
  GridComponentOption,
  TooltipComponentOption,
} from "echarts/components";
import type { ComposeOption } from "echarts/core";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import type { PollDto, PollResultsDto } from "../schemas/poll.schemas";

// A pure option builder (poll results and theme colours in, ECharts option out), so it is
// unit-tested without a DOM. The EChart component only draws what it returns.

export type PollChartKind = "bar" | "pie" | "donut";

export const POLL_CHART_LABELS: Record<PollChartKind, string> = {
  bar: "Bar",
  pie: "Pie",
  donut: "Donut",
};

export type PollChartOption = ComposeOption<
  | BarSeriesOption
  | PieSeriesOption
  | GridComponentOption
  | TooltipComponentOption
>;

/**
 * Pie and donut show "share of the whole", which only makes sense when every voter picked one
 * option. In a multiple choice poll the shares add up to more than 100%, so it gets bars only.
 */
export function chartsFor(type: PollDto["type"]): readonly PollChartKind[] {
  return type === "single_choice" ? ["bar", "pie", "donut"] : ["bar"];
}

/** Keeps a chart choice valid when the poll changes (a pie picked for a poll that is multiple). */
export function validChart(
  type: PollDto["type"],
  chart: PollChartKind,
): PollChartKind {
  return chartsFor(type).includes(chart) ? chart : "bar";
}

/** One colour per option, in a fixed order so an option keeps its colour while votes move. */
function sliceColors(palette: ChartPalette): string[] {
  return [
    palette.brand,
    palette.success,
    palette.warning,
    palette.danger,
    palette.muted,
    palette.foreground,
  ];
}

export function buildPollChartOption(
  results: PollResultsDto,
  chart: PollChartKind,
  palette: ChartPalette,
): PollChartOption {
  const tooltip: TooltipComponentOption = {
    trigger: chart === "bar" ? "axis" : "item",
    ...(chart === "bar" ? { axisPointer: { type: "shadow" as const } } : {}),
  };
  return chart === "bar"
    ? buildBars(results, palette, tooltip)
    : buildPie(results, chart, palette, tooltip);
}

function buildBars(
  results: PollResultsDto,
  palette: ChartPalette,
  tooltip: TooltipComponentOption,
): PollChartOption {
  // A horizontal bar chart draws its first category at the bottom: reverse so the first option
  // is on top, like the list under it.
  const rows = [...results.options].reverse();
  return {
    grid: { left: 8, right: 24, top: 8, bottom: 8, containLabel: true },
    tooltip: {
      ...tooltip,
      formatter: (params: unknown) => {
        const [first] = params as { dataIndex: number }[];
        const row = rows[first.dataIndex];
        return `${row.label}<br/>${row.percent}% · ${row.votes} votes`;
      },
    },
    xAxis: {
      type: "value",
      min: 0,
      max: 100,
      axisLabel: { color: palette.muted, formatter: "{value}%" },
      splitLine: { lineStyle: { color: palette.line } },
    },
    yAxis: {
      type: "category",
      data: rows.map((row) => row.label),
      axisLine: { lineStyle: { color: palette.line } },
      axisTick: { show: false },
      axisLabel: { color: palette.muted, width: 140, overflow: "truncate" },
    },
    series: [
      {
        type: "bar",
        data: rows.map((row) => row.percent),
        itemStyle: { color: palette.brand, borderRadius: [0, 2, 2, 0] },
        emphasis: { focus: "series" },
      },
    ],
  };
}

function buildPie(
  results: PollResultsDto,
  chart: "pie" | "donut",
  palette: ChartPalette,
  tooltip: TooltipComponentOption,
): PollChartOption {
  const colors = sliceColors(palette);
  return {
    tooltip: {
      ...tooltip,
      formatter: (params: unknown) => {
        const { name, value, percent } = params as {
          name: string;
          value: number;
          percent: number;
        };
        return `${name}<br/>${percent}% · ${value} votes`;
      },
    },
    series: [
      {
        type: "pie",
        // A donut is the same pie with a hole in the middle.
        radius: chart === "donut" ? ["55%", "80%"] : ["0%", "80%"],
        avoidLabelOverlap: true,
        // The names are in the list next to the chart, so the slices stay clean.
        label: { show: false },
        itemStyle: { borderColor: palette.surface, borderWidth: 2 },
        data: results.options.map((row, index) => ({
          name: row.label,
          value: row.votes,
          itemStyle: { color: colors[index % colors.length] },
        })),
      },
    ],
  };
}

/** The same colours as `sliceColors`, as classes, for the legend dot next to a pie or donut. */
const SLICE_DOT_CLASSES = [
  "bg-brand",
  "bg-success",
  "bg-warning",
  "bg-danger",
  "bg-muted",
  "bg-foreground",
] as const;

export function sliceDotClass(index: number): string {
  return SLICE_DOT_CLASSES[index % SLICE_DOT_CLASSES.length];
}
