"use client";

import { useState } from "react";
import { formatCount } from "@/src/core/format/format-number";
import { useDebouncedValue } from "@/src/core/hooks/use-debounced-value";
import {
  Alert,
  Button,
  Card,
  cn,
  NumberedPagination,
  SearchBox,
  SourceBadge,
} from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import { useGetEarningsEvents } from "../hooks/useGetEarningsEvents";
import {
  EVENT_EARNINGS_PAGE_SIZES,
  type EarningsEventsMeta,
  type EventEarningsDto,
} from "../schemas/earnings-events.schemas";
import type { OverviewPeriod } from "../schemas/earnings-overview.schemas";

const TH = "px-4 py-2.5 font-semibold";
const SEARCH_DELAY_MS = 300;

/**
 * What the organizer earns per event: tickets and seats sold, what they received, what was refunded
 * and the net. These are the prices the organizer set; the platform fee is never part of them.
 *
 * The search (by title) and the paging are the server's: this card asks for one page at a time
 * (`GET /api/organizer/earnings/events`), so a long list is never held in the browser. The Total
 * row comes from the server too and adds up every event that matches the search, not only the page
 * on screen, so with nothing typed it agrees with the summary above. A new period starts a new card
 * (the parent keys it by the period), so the page and the search start over.
 */
export function EarningsByEventTable({
  period,
  rangeLabel,
}: {
  period: OverviewPeriod;
  rangeLabel: string;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // The box updates at once; the server is asked only for the text that has settled.
  const term = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const query = useGetEarningsEvents({
    period,
    search: term || undefined,
    page,
    pageSize,
  });

  // A refresh can leave fewer events than the page being shown: the server then answers an empty
  // page. Start again from the first one. (Setting state while rendering is allowed for the same
  // component, and it only happens while that condition holds.)
  if (page > 1 && query.data && query.data.items.length === 0) setPage(1);

  const isSearching = term !== "";
  const hasNothingToSearch =
    query.data !== undefined && query.data.meta.total === 0 && !isSearching;

  return (
    <Card
      title="Earnings by event"
      description={`${rangeLabel} · what you receive, without the platform fee`}
      action={<SourceBadge source="live" />}
      flush
    >
      {!hasNothingToSearch && (
        <div className="flex border-b border-line px-4 py-3">
          <SearchBox
            label="Search events by title"
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
          />
        </div>
      )}

      {query.isPending ? (
        <div
          role="status"
          aria-label="Loading earnings by event"
          className="animate-pulse space-y-3 p-5 motion-reduce:animate-none"
        >
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-10 rounded bg-surface-subtle" />
          ))}
        </div>
      ) : query.isError ? (
        <div className="p-5">
          <Alert tone="error" title="We couldn't load earnings by event">
            {query.error.message}
            <Button
              variant="secondary"
              onClick={() => void query.refetch()}
              className="mt-3"
            >
              Try again
            </Button>
          </Alert>
        </div>
      ) : hasNothingToSearch ? (
        <p className="px-5 py-10 text-center text-muted">
          No sales for any event in this period.
        </p>
      ) : query.data.meta.total === 0 ? (
        <p className="px-5 py-10 text-center text-muted">
          No event matches &ldquo;{term}&rdquo;.
        </p>
      ) : (
        <>
          <EventRows
            events={query.data.items}
            totals={query.data.meta.totals}
            isSearching={isSearching}
          />
          <NumberedPagination
            page={page}
            pageSize={pageSize}
            total={query.data.meta.total}
            itemCount={query.data.items.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            pageSizes={EVENT_EARNINGS_PAGE_SIZES}
          />
        </>
      )}
    </Card>
  );
}

/** The table of one page, with the Total row of every matching event. */
function EventRows({
  events,
  totals,
  isSearching,
}: {
  events: readonly EventEarningsDto[];
  totals: EarningsEventsMeta["totals"];
  isSearching: boolean;
}) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className={TH}>
              Event
            </th>
            <th scope="col" className={cn(TH, "text-right")}>
              Tickets
            </th>
            <th scope="col" className={cn(TH, "text-right")}>
              Seats
            </th>
            <th scope="col" className={cn(TH, "text-right")}>
              Sales
            </th>
            <th scope="col" className={cn(TH, "text-right")}>
              Refunded
            </th>
            <th scope="col" className={cn(TH, "text-right")}>
              Net
            </th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id} className="border-t border-line">
              <td className="px-4 py-3 font-semibold">{event.title}</td>
              <td className="px-4 py-3 text-right tabular-nums">
                {formatCount(event.tickets)}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                {formatCount(event.seats)}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                {formatMoney(event.salesCents)}
              </td>
              <td className="px-4 py-3 text-right tabular-nums text-muted">
                {event.refundedCents > 0
                  ? `−${formatMoney(event.refundedCents)}`
                  : "—"}
              </td>
              <td className="px-4 py-3 text-right font-semibold tabular-nums">
                {formatMoney(event.netCents)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-line bg-surface-subtle font-semibold">
            <td className="px-4 py-3">
              {isSearching ? "Total of matching events" : "Total"}
            </td>
            <td className="px-4 py-3 text-right tabular-nums">
              {formatCount(totals.tickets)}
            </td>
            <td className="px-4 py-3 text-right tabular-nums">
              {formatCount(totals.seats)}
            </td>
            <td className="px-4 py-3 text-right tabular-nums">
              {formatMoney(totals.salesCents)}
            </td>
            <td className="px-4 py-3 text-right tabular-nums">
              {totals.refundedCents > 0
                ? `−${formatMoney(totals.refundedCents)}`
                : "—"}
            </td>
            <td className="px-4 py-3 text-right tabular-nums">
              {formatMoney(totals.netCents)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
