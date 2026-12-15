"use client";

import dynamic from "next/dynamic";
import { useCallback } from "react";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import { formatCount } from "@/src/core/format/format-number";
import { Alert, Button, Card } from "@/src/core/ui";
import type { SpeakerRegistrationsChartDto } from "../../schemas/speaker-dashboard.schemas";
import { formatDayMonth } from "../../utils/home-format";
import { buildRegistrationsTotalOption } from "../../utils/speaker-chart-options";
import { EmptyState } from "../EmptyState";

const CHART_HEIGHT = "h-48";
const TITLE = "Registrations across your sessions";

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

/** Midday UTC, so formatting the date in any time zone gives the same day. */
const atNoon = (isoDate: string) => `${isoDate}T12:00:00Z`;

function Figure({
  value,
  label,
  tone,
}: {
  value: string;
  label: string;
  tone?: "success";
}) {
  return (
    <div>
      <p
        className={`text-2xl font-semibold ${tone === "success" ? "text-success" : ""}`}
      >
        {value}
      </p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

type RegistrationsTrendCardProps = {
  /** undefined until the first answer arrives. */
  chart: SpeakerRegistrationsChartDto | undefined;
  /** The first load is running: a skeleton shows instead of the bars. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/**
 * Bookings across the speaker's sessions, as a running total, one bar per day (ECharts: hover a
 * bar for the day, the total and the day's new bookings). The figures above the chart and a hidden
 * table give the same numbers in text.
 */
export function RegistrationsTrendCard({
  chart,
  isLoading = false,
  error = null,
  onRetry,
}: RegistrationsTrendCardProps) {
  const days = chart?.days;
  // Stable between renders, so the chart is not redrawn every time the card renders.
  const getOption = useCallback(
    (palette: ChartPalette) =>
      buildRegistrationsTotalOption(days ?? [], palette),
    [days],
  );

  if (isLoading) {
    return (
      <Card title={TITLE}>
        <div
          role="status"
          aria-label="Loading registrations"
          className="h-56 animate-pulse rounded bg-surface-subtle motion-reduce:animate-none"
        />
      </Card>
    );
  }
  if (error || !chart) {
    return (
      <Card title={TITLE}>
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

  const points = chart.days;
  const last = points[points.length - 1];
  // A running total never goes down, so no booking yet means the last day is zero.
  if (!last || last.total === 0) {
    return (
      <Card title={TITLE} flush>
        <EmptyState>No registrations yet.</EmptyState>
      </Card>
    );
  }

  const first = points[0];
  const gained = last.total - first.total;
  const perDay = Math.round(gained / Math.max(1, points.length - 1));
  const firstLabel = formatDayMonth(atNoon(first.date));
  const lastLabel = formatDayMonth(atNoon(last.date));

  return (
    <Card
      title={TITLE}
      description={`Running total, last ${points.length} days`}
    >
      <div className="mb-4 flex flex-wrap gap-7">
        <Figure value={formatCount(last.total)} label="Registered now" />
        <Figure
          value={`+${formatCount(gained)}`}
          label="In this period"
          tone="success"
        />
        <Figure value={formatCount(perDay)} label="Avg. per day" />
      </div>

      <EChart
        getOption={getOption}
        ariaLabel={`Registrations grew from ${formatCount(first.total)} on ${firstLabel} to ${formatCount(last.total)} on ${lastLabel}`}
        className={CHART_HEIGHT}
      />

      {/* Exact numbers for screen readers. `sr-only` on the wrapping div, never on the table. */}
      <div className="sr-only">
        <table>
          <caption>Registrations across your sessions, by day</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Registered</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.date}>
                <th scope="row">{formatDayMonth(atNoon(point.date))}</th>
                <td>{formatCount(point.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
