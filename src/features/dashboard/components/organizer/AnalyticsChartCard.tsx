"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import type { EChartOption } from "@/src/core/charts/EChart";
import { Alert, Button, Card } from "@/src/core/ui";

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

type AnalyticsChartCardProps = {
  title: string;
  /** One line under the title: which days it covers. Left out while loading. */
  description?: string;
  /** undefined until the first answer arrives. */
  isLoading: boolean;
  /** The load failed: the message, with a retry. */
  error: string | null;
  onRetry: () => void;
  /** The answer came and has nothing in it: say so instead of drawing an empty chart. */
  isEmpty: boolean;
  emptyText: string;
  /** Builds the ECharts option from the theme colours; keep it stable (useCallback). */
  getOption: (palette: ChartPalette) => EChartOption;
  /** What the chart shows, in words, for screen readers. */
  ariaLabel: string;
  /** The exact numbers as a table for screen readers (the chart is for the eye). */
  srTable: ReactNode;
};

/**
 * One analytics widget: a card with its own skeleton, error with retry, empty message and chart.
 * Each widget has its own request, so one failing never hides the others.
 */
export function AnalyticsChartCard({
  title,
  description,
  isLoading,
  error,
  onRetry,
  isEmpty,
  emptyText,
  getOption,
  ariaLabel,
  srTable,
}: AnalyticsChartCardProps) {
  if (isLoading) {
    return (
      <Card title={title}>
        <ChartSkeleton />
      </Card>
    );
  }

  if (error) {
    return (
      <Card title={title}>
        <Alert tone="error" title={`We couldn't load ${title.toLowerCase()}`}>
          {error}
          <Button variant="secondary" onClick={onRetry} className="mt-3">
            Try again
          </Button>
        </Alert>
      </Card>
    );
  }

  return (
    <Card title={title} description={description}>
      {isEmpty ? (
        <p
          className={`${CHART_HEIGHT} grid place-items-center text-center text-muted`}
        >
          {emptyText}
        </p>
      ) : (
        <>
          <EChart
            getOption={getOption}
            ariaLabel={ariaLabel}
            className={CHART_HEIGHT}
          />
          {/* `sr-only` on a <div>, not on the <table>: a table ignores the overflow clipping. */}
          <div className="sr-only">{srTable}</div>
        </>
      )}
    </Card>
  );
}
