"use client";

import { useCallback } from "react";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import { formatCount } from "@/src/core/format/format-number";
import type { PollParticipationDto } from "../../schemas/organizer-analytics.schemas";
import {
  buildPollParticipationOption,
  percentOf,
} from "../../utils/organizer-analytics-chart-options";
import { formatDayLabel } from "../../utils/organizer-chart-options";
import { AnalyticsChartCard } from "./AnalyticsChartCard";

type PollParticipationChartProps = {
  data: PollParticipationDto | undefined;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
};

/** Poll participation as a pie (DASH-4): how many people voted in each poll. */
export function PollParticipationChart({
  data,
  isLoading,
  error,
  onRetry,
}: PollParticipationChartProps) {
  const slices = data?.slices;
  const getOption = useCallback(
    (palette: ChartPalette) =>
      buildPollParticipationOption(slices ?? [], palette),
    [slices],
  );

  const range = data
    ? `${formatDayLabel(data.from)} to ${formatDayLabel(data.to)}`
    : "";

  return (
    <AnalyticsChartCard
      title="Poll participation"
      description={
        data
          ? `${formatCount(data.totalParticipations)} votes in polls opened ${range}`
          : undefined
      }
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      isEmpty={!slices || slices.length === 0}
      emptyText="No one voted in a poll in this period."
      getOption={getOption}
      ariaLabel={
        data
          ? `Poll participation for polls opened ${range}: ${formatCount(data.totalParticipations)} votes across ${slices?.length ?? 0} slices.`
          : "Poll participation"
      }
      srTable={
        <table>
          <caption>Voters per poll</caption>
          <thead>
            <tr>
              <th scope="col">Poll</th>
              <th scope="col">Voters</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {(slices ?? []).map((slice) => (
              <tr key={slice.label}>
                <th scope="row">{slice.label}</th>
                <td>{formatCount(slice.voters)}</td>
                <td>
                  {percentOf(slice.voters, data?.totalParticipations ?? 0)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}
