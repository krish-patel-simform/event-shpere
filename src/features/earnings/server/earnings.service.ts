import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ForbiddenError } from "../../../core/http/errors";
import { splitRefund } from "../../../core/money/refund-split";
import type {
  EarningsOverviewDto,
  EarningsOverviewQuery,
} from "../schemas/earnings-overview.schemas";
import { fillDays, indiaDay, periodStart } from "../utils/earnings-range";
import {
  earningsRepository,
  type EarningsRepository,
} from "./earnings.repository";

type Actor = Pick<CurrentUser, "id">;

export type EarningsServiceDeps = {
  repository: Pick<
    EarningsRepository,
    | "findOrganizerId"
    | "listSalesByDay"
    | "listSalesByEvent"
    | "listRefunds"
    | "countTransactions"
  >;
  now?: () => Date;
};

export function createEarningsService({
  repository,
  now = () => new Date(),
}: EarningsServiceDeps) {
  /**
   * What the signed-in organizer sold and refunded in a period, per day and per event, from OUR
   * payments and refunds. The organizer is found from the session, never from the request, so the
   * caller can only ever read their own money. A user who has the permission but no organizer
   * profile gets 403, the same as having no permission.
   *
   * The refunded figure is the price part of each refund (`splitRefund`): the platform fee that an
   * organizer's own cancel gives back is the platform's money, so it is never taken off the
   * organizer's earnings here.
   */
  async function getOverview(
    actor: Actor,
    query: EarningsOverviewQuery,
  ): Promise<EarningsOverviewDto> {
    const organizerId = await repository.findOrganizerId(actor.id);
    if (!organizerId) throw new ForbiddenError();

    const moment = now();
    const from = periodStart(query.period, moment);

    const [salesByDay, salesByEvent, refunds, transactionCount] =
      await Promise.all([
        repository.listSalesByDay(organizerId, from, null),
        repository.listSalesByEvent(organizerId, from, null),
        repository.listRefunds(organizerId, from, null),
        repository.countTransactions(organizerId),
      ]);

    // Each refund: its India day, its event, and only the price part.
    const refundParts = refunds.map((refund) => ({
      day: indiaDay(refund.refundedAt),
      eventId: refund.eventId,
      eventTitle: refund.eventTitle,
      price: splitRefund(refund.amount, refund.itemAmount, refund.feeAmount)
        .priceRefunded,
    }));

    // Per day: sales minus refunds. A day with only refunds is a negative bar.
    const dayMap = new Map<
      string,
      { date: string; count: number; amountCents: number }
    >();
    for (const row of salesByDay) {
      dayMap.set(row.day, {
        date: row.day,
        count: row.count,
        amountCents: row.salesCents,
      });
    }
    for (const part of refundParts) {
      const day = dayMap.get(part.day) ?? {
        date: part.day,
        count: 0,
        amountCents: 0,
      };
      day.amountCents -= part.price;
      dayMap.set(part.day, day);
    }

    // Per event: what was sold, what was refunded, and the net. An event with only refunds in the
    // period (sold earlier) still gets a row, so the table adds up to the summary.
    const eventMap = new Map<string, EarningsOverviewDto["events"][number]>();
    for (const row of salesByEvent) {
      eventMap.set(row.eventId, {
        id: row.eventId,
        title: row.title,
        tickets: row.tickets,
        seats: row.seats,
        salesCents: row.salesCents,
        refundedCents: 0,
        netCents: row.salesCents,
      });
    }
    for (const part of refundParts) {
      const event = eventMap.get(part.eventId) ?? {
        id: part.eventId,
        title: part.eventTitle,
        tickets: 0,
        seats: 0,
        salesCents: 0,
        refundedCents: 0,
        netCents: 0,
      };
      event.refundedCents += part.price;
      event.netCents -= part.price;
      eventMap.set(part.eventId, event);
    }

    const salesCents = salesByDay.reduce((sum, d) => sum + d.salesCents, 0);
    const paymentCount = salesByDay.reduce((sum, d) => sum + d.count, 0);
    const refundedCents = refundParts.reduce((sum, p) => sum + p.price, 0);

    return {
      summary: {
        salesCents,
        paymentCount,
        refundedCents,
        refundCount: refundParts.length,
      },
      days: fillDays(
        [...dayMap.values()],
        from ? indiaDay(from) : null,
        indiaDay(moment),
      ),
      events: [...eventMap.values()].sort(
        (a, b) => b.netCents - a.netCents || a.title.localeCompare(b.title),
      ),
      transactionCount,
    };
  }

  return { getOverview };
}

export type EarningsService = ReturnType<typeof createEarningsService>;

export const earningsService = createEarningsService({
  repository: earningsRepository,
});
