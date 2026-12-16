"use client";

import dynamic from "next/dynamic";
import { useCallback } from "react";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import { formatCount } from "@/src/core/format/format-number";
import { Alert, Badge, Button, Card } from "@/src/core/ui";
import type { OrganizerRegistrationsChartDto } from "../../schemas/organizer-dashboard.schemas";
import {
  buildDailyRegistrationsOption,
  findPeakDay,
  formatDayLabel,
} from "../../utils/organizer-chart-options";

// At least 12rem tall, and it grows to fill the card: the card stretches to the height of the
// "Ready to publish?" card next to it, so the chart takes the space instead of leaving a gap.
const CHART_HEIGHT = "min-h-48 flex-1";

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

/** The sentence a screen reader hears for the chart. */
function describe(days: OrganizerRegistrationsChartDto["days"]): string {
  const counts = days.map((day) => day.count);
  const peak = findPeakDay(days);
  return (
    `Daily registrations from ${formatDayLabel(days[0].date)} to ${formatDayLabel(days[days.length - 1].date)}, ` +
    `ranging from ${formatCount(Math.min(...counts))} to ${formatCount(Math.max(...counts))} per day` +
    (peak ? `, peaking on ${formatDayLabel(peak.date)}.` : ".")
  );
}

function changeBadge(changePct: number | null, days: number) {
  const period = `previous ${days} days`;
  // The period before had no registrations: nothing to compare with, and "+0%" would lie.
  if (changePct === null) return <Badge>No earlier period to compare</Badge>;
  if (changePct > 0) {
    return (
      <Badge tone="success">
        ▲ {changePct}% vs {period}
      </Badge>
    );
  }
  if (changePct < 0) {
    return (
      <Badge tone="warning">
        ▼ {Math.abs(changePct)}% vs {period}
      </Badge>
    );
  }
  return <Badge>Same as {period}</Badge>;
}

type DailyRegistrationsChartProps = {
  /** undefined until the first answer arrives. */
  data: OrganizerRegistrationsChartDto | undefined;
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/** Registrations per day across all of the organizer's events (ECharts bars). */
export function DailyRegistrationsChart({
  data,
  isLoading = false,
  error = null,
  onRetry,
}: DailyRegistrationsChartProps) {
  const days = data?.days;
  const getOption = useCallback(
    (palette: ChartPalette) =>
      buildDailyRegistrationsOption(days ?? [], palette),
    [days],
  );

  if (isLoading) {
    return (
      <Card title="Registrations per day" fill>
        <div
          role="status"
          aria-label="Loading registrations"
          className={`${CHART_HEIGHT} animate-pulse rounded bg-surface-subtle motion-reduce:animate-none`}
        />
      </Card>
    );
  }
  if (error || !data || !days) {
    return (
      <Card title="Registrations per day" fill>
        <Alert tone="error" title="We couldn't load the registrations">
          {error ?? "Try again."}
          {onRetry && (
            <Button variant="secondary" onClick={onRetry} className="mt-3">
              Try again
            </Button>
          )}
        </Alert>
      </Card>
    );
  }

  const isEmpty = days.every((day) => day.count === 0);

  return (
    <Card
      fill
      title="Registrations per day"
      description={`All your events · last ${days.length} days`}
      action={
        days.length > 0 ? changeBadge(data.changePct, days.length) : undefined
      }
    >
      {days.length === 0 || isEmpty ? (
        <p
          className={`${CHART_HEIGHT} grid place-items-center text-center text-muted`}
        >
          No registrations in this period.
        </p>
      ) : (
        <>
          <EChart
            getOption={getOption}
            ariaLabel={describe(days)}
            className={CHART_HEIGHT}
          />
          {/*
            The exact numbers for screen readers; the chart above is for the eye. `sr-only` is on
            a <div>, not on the <table>: a table ignores the overflow clipping sr-only relies on,
            so its rows spilled out of the 1px box and stretched the page below the layout.
          */}
          <div className="sr-only">
            <table>
              <caption>Registrations per day</caption>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Registrations</th>
                </tr>
              </thead>
              <tbody>
                {days.map((day) => (
                  <tr key={day.date}>
                    <th scope="row">{formatDayLabel(day.date)}</th>
                    <td>{formatCount(day.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
