"use client";

import { useMemo, useState } from "react";
import { DatePicker, SegmentedControl } from "@/src/core/ui";
import { useGetOrganizerAttendance } from "../../hooks/useGetOrganizerAttendance";
import { useGetOrganizerPollParticipation } from "../../hooks/useGetOrganizerPollParticipation";
import { useGetOrganizerTicketSales } from "../../hooks/useGetOrganizerTicketSales";
import {
  ANALYTICS_RANGE_PRESETS,
  chooseAnalyticsRange,
  type AnalyticsRangePreset,
} from "../../utils/analytics-range-choice";
import { AttendanceChart } from "./AttendanceChart";
import { PollParticipationChart } from "./PollParticipationChart";
import { TicketSalesChart } from "./TicketSalesChart";

/**
 * The organizer's analytics (spec Module 9): ticket sales, event attendance and poll
 * participation for ONE date range chosen here (DASH-6). Each chart has its own request, so a
 * failing one shows its own error and retry and the others keep working. A new range is a new
 * query: the charts show their skeleton until its numbers arrive, never the previous range's.
 */
export function OrganizerAnalytics() {
  const [preset, setPreset] = useState<AnalyticsRangePreset>("30");
  const [custom, setCustom] = useState({ from: "", to: "" });
  // The clock is read when the choice changes, not on every render, so the range (and with it the
  // query key) stays still while the page is open.
  const { range, problem } = useMemo(
    () => chooseAnalyticsRange(preset, custom, new Date()),
    [preset, custom],
  );

  const ticketSales = useGetOrganizerTicketSales(range);
  const attendance = useGetOrganizerAttendance(range);
  const polls = useGetOrganizerPollParticipation(range);

  return (
    <section
      aria-labelledby="organizer-analytics-heading"
      className="grid gap-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="organizer-analytics-heading"
            className="text-lg font-semibold"
          >
            Analytics
          </h2>
          <p className="text-sm text-muted">
            Sales, attendance and polls for the period you choose.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <SegmentedControl
            label="Period"
            options={ANALYTICS_RANGE_PRESETS}
            value={preset}
            onChange={setPreset}
          />
          {preset === "custom" && (
            <>
              <DatePicker
                label="From"
                value={custom.from}
                onChange={(from) => setCustom((value) => ({ ...value, from }))}
                placeholder="First day"
              />
              <DatePicker
                label="To"
                value={custom.to}
                onChange={(to) => setCustom((value) => ({ ...value, to }))}
                placeholder="Last day"
              />
            </>
          )}
        </div>
      </div>

      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem} Showing the last 30 days meanwhile.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="min-w-0 lg:col-span-2">
          <TicketSalesChart
            data={ticketSales.data}
            isLoading={ticketSales.isPending}
            error={ticketSales.isError ? ticketSales.error.message : null}
            onRetry={() => void ticketSales.refetch()}
          />
        </div>
        <div className="min-w-0">
          <AttendanceChart
            data={attendance.data}
            isLoading={attendance.isPending}
            error={attendance.isError ? attendance.error.message : null}
            onRetry={() => void attendance.refetch()}
          />
        </div>
        <div className="min-w-0">
          <PollParticipationChart
            data={polls.data}
            isLoading={polls.isPending}
            error={polls.isError ? polls.error.message : null}
            onRetry={() => void polls.refetch()}
          />
        </div>
      </div>
    </section>
  );
}
