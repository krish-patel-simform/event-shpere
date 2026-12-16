"use client";

import { useCallback } from "react";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import { formatCount } from "@/src/core/format/format-number";
import type { AttendanceDto } from "../../schemas/organizer-analytics.schemas";
import {
  buildAttendanceOption,
  percentOf,
} from "../../utils/organizer-analytics-chart-options";
import { formatDayLabel } from "../../utils/organizer-chart-options";
import { AnalyticsChartCard } from "./AnalyticsChartCard";

type AttendanceChartProps = {
  data: AttendanceDto | undefined;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
};

/** Event attendance as bars (DASH-3): registered next to checked in, per event. */
export function AttendanceChart({
  data,
  isLoading,
  error,
  onRetry,
}: AttendanceChartProps) {
  const events = data?.events;
  const getOption = useCallback(
    (palette: ChartPalette) => buildAttendanceOption(events ?? [], palette),
    [events],
  );

  const registered = (events ?? []).reduce((sum, e) => sum + e.registered, 0);
  const attended = (events ?? []).reduce((sum, e) => sum + e.attended, 0);
  const range = data
    ? `${formatDayLabel(data.from)} to ${formatDayLabel(data.to)}`
    : "";

  return (
    <AnalyticsChartCard
      title="Event attendance"
      description={
        data
          ? `${formatCount(attended)} of ${formatCount(registered)} registered came (${percentOf(attended, registered)}%) · events from ${range}`
          : undefined
      }
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      isEmpty={!events || events.length === 0}
      emptyText="No event of yours has started in this period."
      getOption={getOption}
      ariaLabel={
        data
          ? `Attendance at ${events?.length ?? 0} events from ${range}: ${formatCount(attended)} of ${formatCount(registered)} registered people came.`
          : "Event attendance"
      }
      srTable={
        <table>
          <caption>Attendance per event</caption>
          <thead>
            <tr>
              <th scope="col">Event</th>
              <th scope="col">Registered</th>
              <th scope="col">Attended</th>
            </tr>
          </thead>
          <tbody>
            {(events ?? []).map((event) => (
              <tr key={event.id}>
                <th scope="row">{event.title}</th>
                <td>{formatCount(event.registered)}</td>
                <td>{formatCount(event.attended)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}
