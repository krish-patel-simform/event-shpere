"use client";

import { BarChart3 } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import { formatCount } from "@/src/core/format/format-number";
import { StateMessage } from "@/src/core/ui";
import type { PollDto } from "../schemas/poll.schemas";
import {
  buildPollChartOption,
  chartsFor,
  POLL_CHART_LABELS,
  sliceDotClass,
  validChart,
  type PollChartKind,
} from "../utils/poll-chart-option";
import { participation } from "../utils/session-polls";
import { SegmentedControl } from "./SegmentedControl";

const CHART_HEIGHT = "h-64";

function ChartSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading chart"
      className={`${CHART_HEIGHT} animate-pulse rounded bg-surface-subtle motion-reduce:animate-none`}
    />
  );
}

// ECharts needs the DOM: loaded in the browser only, with a skeleton until it is ready.
const EChart = dynamic(
  () => import("@/src/core/charts/EChart").then((module) => module.EChart),
  { ssr: false, loading: ChartSkeleton },
);

type View = "chart" | "table";

/**
 * The results of one poll for the people who manage it: how many voted, then a Chart (bar, pie
 * or donut) or a Table of the same numbers. Pie and donut are offered for single choice only.
 * Votes are anonymous: only totals are shown.
 */
export function PollResultsView({
  poll,
  roomSize,
  defaultChart = "bar",
}: {
  poll: PollDto;
  /** People in the session room, to say how many of them voted. */
  roomSize?: number;
  defaultChart?: PollChartKind;
}) {
  const [view, setView] = useState<View>("chart");
  const [chosen, setChosen] = useState<PollChartKind>(defaultChart);
  const results = poll.results;
  const chart = validChart(poll.type, chosen);
  const available = chartsFor(poll.type);

  const getOption = useCallback(
    (palette: ChartPalette) =>
      results
        ? buildPollChartOption(results, chart, palette)
        : buildPollChartOption({ voters: 0, options: [] }, chart, palette),
    [results, chart],
  );

  if (!results || results.voters === 0) {
    return (
      <StateMessage
        icon={BarChart3}
        title="No votes yet"
        text={
          poll.status === "open"
            ? "Results appear here as soon as the first person votes."
            : "Nobody voted on this poll."
        }
      />
    );
  }

  const share = participation(results.voters, roomSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-3xl font-semibold tabular-nums">
            {formatCount(results.voters)}
          </p>
          <p className="text-sm text-muted">
            {results.voters === 1 ? "person voted" : "people voted"}
            {share !== null && roomSize
              ? ` · ${share}% of the ${formatCount(roomSize)} people in the room`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view === "chart" && available.length > 1 && (
            <SegmentedControl
              label="Chart type"
              options={available.map((key) => ({
                key,
                label: POLL_CHART_LABELS[key],
              }))}
              value={chart}
              onChange={setChosen}
            />
          )}
          <SegmentedControl
            label="Results view"
            options={[
              { key: "chart", label: "Chart" },
              { key: "table", label: "Table" },
            ]}
            value={view}
            onChange={setView}
          />
        </div>
      </div>

      {view === "chart" ? (
        <div className="grid items-center gap-5 md:grid-cols-[minmax(0,1fr)_14rem]">
          <EChart
            getOption={getOption}
            ariaLabel={`${POLL_CHART_LABELS[chart]} chart of the votes for: ${poll.question}`}
            className={CHART_HEIGHT}
          />
          {chart !== "bar" && (
            <ul className="space-y-2 text-sm">
              {results.options.map((row, index) => (
                <li key={row.optionId} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`size-2.5 shrink-0 rounded-full ${sliceDotClass(index)}`}
                  />
                  <span className="min-w-0 flex-1 truncate">{row.label}</span>
                  <span className="tabular-nums text-muted">
                    {row.percent}%
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="overflow-auto rounded-md border border-line">
          <table className="w-full text-sm">
            <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Option
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-right font-semibold"
                >
                  Votes
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-right font-semibold"
                >
                  Share
                </th>
              </tr>
            </thead>
            <tbody>
              {results.options.map((row) => (
                <tr key={row.optionId} className="border-t border-line">
                  <td className="px-4 py-2">{row.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCount(row.votes)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {row.percent}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-sm text-muted">
        Votes are anonymous. You see totals, never who voted for what.
        {poll.type === "multiple_choice" &&
          " Shares add up to more than 100% because people can pick several options."}
      </p>
    </div>
  );
}
