"use client";

import dynamic from "next/dynamic";
import { useCallback, useId, useState, type ReactNode } from "react";
import { formatCount } from "../format/format-number";
import { Card, cn } from "../ui";
import type { ChartPalette } from "./chart-palette";
import { buildDailyBarOption, type DailyBar } from "./daily-bar-option";

const CHART_HEIGHT = "h-56";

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
  () => import("./EChart").then((module) => module.EChart),
  {
    ssr: false,
    loading: ChartSkeleton,
  },
);

type View = "chart" | "table";

/**
 * Money per day (or week, or month) as bars, with a Table view of the same numbers for screen
 * readers and for copying. The caller groups the data and says how to write an amount, so this
 * works for the organizer's earnings and the admin's fees alike.
 */
export function DailyBarChartCard({
  title,
  description,
  bars,
  amountHeading,
  countHeading = "Payments",
  groupHeading = "Date",
  formatAmount,
  ariaLabel,
  emptyText = "Nothing to show for this period.",
  badge,
}: {
  title: string;
  description?: string;
  bars: readonly DailyBar[];
  /** The money column's name in the table and the tooltip ("Earned", "Fees"). */
  amountHeading: string;
  countHeading?: string;
  groupHeading?: string;
  formatAmount: (cents: number) => string;
  /** What the chart shows, in words, for screen readers. */
  ariaLabel: string;
  emptyText?: string;
  /** Sits next to the Chart / Table switch (a Live or Static badge while a screen is being wired). */
  badge?: ReactNode;
}) {
  const [view, setView] = useState<View>("chart");
  const switchId = useId();
  const getOption = useCallback(
    (palette: ChartPalette) =>
      buildDailyBarOption(bars, palette, {
        seriesName: amountHeading,
        formatAmount,
      }),
    [bars, amountHeading, formatAmount],
  );

  const toggle = (
    <div
      role="group"
      aria-label={`${title} view`}
      className="inline-flex rounded-md border border-field"
    >
      {(["chart", "table"] as const).map((key) => (
        <button
          key={key}
          id={`${switchId}-${key}`}
          type="button"
          aria-pressed={view === key}
          onClick={() => setView(key)}
          className={cn(
            "px-3 py-1.5 text-sm font-semibold first:rounded-l-md last:rounded-r-md",
            view === key
              ? "bg-brand-soft text-brand-soft-foreground"
              : "bg-surface text-foreground hover:bg-surface-subtle",
          )}
        >
          {key === "chart" ? "Chart" : "Table"}
        </button>
      ))}
    </div>
  );

  return (
    <Card
      title={title}
      description={description}
      action={
        badge ? (
          <div className="flex flex-wrap items-center gap-2">
            {badge}
            {toggle}
          </div>
        ) : (
          toggle
        )
      }
    >
      {bars.length === 0 ? (
        <p className="py-10 text-center text-muted">{emptyText}</p>
      ) : view === "chart" ? (
        <EChart
          getOption={getOption}
          ariaLabel={ariaLabel}
          className={CHART_HEIGHT}
        />
      ) : (
        <div>
          <div className="max-h-72 overflow-auto rounded-md border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {groupHeading}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-right font-semibold"
                  >
                    {countHeading}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-right font-semibold"
                  >
                    {amountHeading}
                  </th>
                </tr>
              </thead>
              <tbody>
                {bars.map((bar) => (
                  <tr key={bar.key} className="border-t border-line">
                    <td className="px-4 py-2">{bar.label}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatCount(bar.count)}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-2 text-right tabular-nums",
                        bar.amount < 0 && "text-danger",
                      )}
                    >
                      {bar.amount < 0 ? "−" : ""}
                      {formatAmount(Math.abs(bar.amount))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-muted">
            Same numbers as the chart, for screen readers and for copying.
          </p>
        </div>
      )}
    </Card>
  );
}
