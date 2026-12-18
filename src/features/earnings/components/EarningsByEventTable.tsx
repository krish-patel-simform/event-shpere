import { formatCount } from "@/src/core/format/format-number";
import { Card, cn, SourceBadge } from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import type { EventEarnings } from "../types/earnings";

const TH = "px-4 py-2.5 font-semibold";

/**
 * What the organizer earns per event: tickets and seats sold, what they received, what was refunded
 * and the net. These are the prices the organizer set; the platform fee is never part of them.
 */
export function EarningsByEventTable({
  events,
  rangeLabel,
}: {
  events: readonly EventEarnings[];
  rangeLabel: string;
}) {
  const total = events.reduce(
    (sum, event) => ({
      tickets: sum.tickets + event.tickets,
      seats: sum.seats + event.seats,
      sales: sum.sales + event.salesCents,
      refunded: sum.refunded + event.refundedCents,
      net: sum.net + event.netCents,
    }),
    { tickets: 0, seats: 0, sales: 0, refunded: 0, net: 0 },
  );

  return (
    <Card
      title="Earnings by event"
      description={`${rangeLabel} · what you receive, without the platform fee`}
      action={<SourceBadge source="live" />}
      flush
    >
      {events.length === 0 ? (
        <p className="px-5 py-10 text-center text-muted">
          No sales for any event in this period.
        </p>
      ) : (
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
                <td className="px-4 py-3">Total</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatCount(total.tickets)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatCount(total.seats)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatMoney(total.sales)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {total.refunded > 0 ? `−${formatMoney(total.refunded)}` : "—"}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatMoney(total.net)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Card>
  );
}
