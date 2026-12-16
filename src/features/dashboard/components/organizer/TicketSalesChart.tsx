"use client";

import { useCallback } from "react";
import type { ChartPalette } from "@/src/core/charts/chart-palette";
import { formatCount } from "@/src/core/format/format-number";
import { formatMoney } from "../../../payments";
import type { TicketSalesDto } from "../../schemas/organizer-analytics.schemas";
import { buildTicketSalesOption } from "../../utils/organizer-analytics-chart-options";
import { formatDayLabel } from "../../utils/organizer-chart-options";
import { AnalyticsChartCard } from "./AnalyticsChartCard";

type TicketSalesChartProps = {
  data: TicketSalesDto | undefined;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
};

/** Ticket sales per day as a line (DASH-2): the money paid for event tickets, fee not included. */
export function TicketSalesChart({
  data,
  isLoading,
  error,
  onRetry,
}: TicketSalesChartProps) {
  const days = data?.days;
  const getOption = useCallback(
    (palette: ChartPalette) => buildTicketSalesOption(days ?? [], palette),
    [days],
  );

  const range = data
    ? `${formatDayLabel(data.from)} to ${formatDayLabel(data.to)}`
    : "";

  return (
    <AnalyticsChartCard
      title="Ticket sales"
      description={
        data
          ? `${formatMoney(data.totalCents)} from ${formatCount(data.totalTickets)} ${data.totalTickets === 1 ? "ticket" : "tickets"} · ${range}`
          : undefined
      }
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      isEmpty={!data || data.totalTickets === 0}
      emptyText="No tickets were sold in this period."
      getOption={getOption}
      ariaLabel={
        data
          ? `Ticket sales from ${range}: ${formatMoney(data.totalCents)} from ${formatCount(data.totalTickets)} tickets.`
          : "Ticket sales"
      }
      srTable={
        <table>
          <caption>Ticket sales per day</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Sales</th>
              <th scope="col">Tickets</th>
            </tr>
          </thead>
          <tbody>
            {(days ?? []).map((day) => (
              <tr key={day.date}>
                <th scope="row">{formatDayLabel(day.date)}</th>
                <td>{formatMoney(day.amountCents)}</td>
                <td>{formatCount(day.tickets)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}
