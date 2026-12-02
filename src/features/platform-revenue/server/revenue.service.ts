import "server-only";
import { formatDay } from "../../../core/format/format-india";
import { splitRefund } from "../../../core/money/refund-split";
import type {
  RevenueOverviewDto,
  RevenueRangeQuery,
} from "../schemas/revenue-overview.schemas";
import { groupByOf, groupDays, rangeBounds } from "../utils/revenue-range";
import {
  revenueRepository,
  type RevenueRepository,
} from "./revenue.repository";

/** How many organizers the overview's "Top organizers" table lists. */
const TOP_ORGANIZERS = 3;

export type RevenueServiceDeps = {
  repository: Pick<
    RevenueRepository,
    | "findFeeInForce"
    | "findScheduledFee"
    | "listFeeGroups"
    | "listPaymentDays"
    | "listRefunds"
    | "listOrganizerPayments"
  >;
  now?: () => Date;
};

export function createRevenueService({
  repository,
  now = () => new Date(),
}: RevenueServiceDeps) {
  /**
   * The admin's overview of a range, from OUR payments, refunds and fee settings: the fees
   * collected and returned, the volume, the fees per day (grouped by day, week or month), the top
   * organizers and, when the range spans a fee change, each fee's payments.
   *
   * The fee returned on an organizer's cancel (`splitRefund`, one rule for the whole app) is taken
   * off that organizer's fees in the Top organizers table. Nothing of Stripe's is in the answer:
   * the fees collected and returned, its cost and the net come from its own endpoint
   * (`revenueStripeService.getSummary`), so a Stripe outage never hides these figures. Like the
   * organizer's earnings, our records and Stripe's money are read separately.
   */
  async function getOverview(
    range: RevenueRangeQuery,
  ): Promise<RevenueOverviewDto> {
    const { start, end } = rangeBounds(range);
    const moment = now();

    const [fee, scheduled, groups, days, refunds, organizers] =
      await Promise.all([
        repository.findFeeInForce(moment),
        repository.findScheduledFee(moment),
        repository.listFeeGroups(start, end),
        repository.listPaymentDays(start, end),
        repository.listRefunds(start, end),
        repository.listOrganizerPayments(start, end),
      ]);

    const refundParts = refunds.map((refund) => ({
      organizerId: refund.organizerId,
      feeReturned: splitRefund(
        refund.amount,
        refund.itemAmount,
        refund.feeAmount,
      ).feeReturned,
    }));

    const paymentCount = groups.reduce((sum, g) => sum + g.count, 0);

    // A range that spans a fee change lists each fee's payments, oldest fee first: "Before 15 Nov",
    // then "From 15 Nov". One fee: nothing to break down.
    const feeChange =
      groups.length > 1
        ? groups.map((group, index) => ({
            label:
              index === 0
                ? `Before ${formatDay((groups[1] ?? group).effectiveFrom.toISOString())}`
                : `From ${formatDay(group.effectiveFrom.toISOString())}`,
            count: group.count,
            feeCents: group.feeCents,
          }))
        : null;

    const groupBy = groupByOf(range);

    const returnedByOrganizer = new Map<
      string,
      { refunds: number; feesReturned: number }
    >();
    for (const part of refundParts) {
      const current = returnedByOrganizer.get(part.organizerId) ?? {
        refunds: 0,
        feesReturned: 0,
      };
      current.refunds += 1;
      current.feesReturned += part.feeReturned;
      returnedByOrganizer.set(part.organizerId, current);
    }

    return {
      fee: {
        currentCents: fee?.cents ?? 0,
        scheduled: scheduled
          ? { cents: scheduled.cents, from: scheduled.from.toISOString() }
          : null,
      },
      breakdown: { paymentCount, refundCount: refunds.length },
      feeChange,
      volumeCents: groups.reduce((sum, g) => sum + g.volumeCents, 0),
      days: groupDays(
        days.map((d) => ({
          date: d.day,
          count: d.count,
          feesCents: d.feesCents,
        })),
        range,
        groupBy,
      ),
      groupBy,
      topOrganizers: organizers
        .map((org) => {
          const returned = returnedByOrganizer.get(org.organizerId);
          return {
            id: org.organizerId,
            name: org.name,
            owner: org.owner,
            payments: org.payments,
            volumeCents: org.volumeCents,
            refunds: returned?.refunds ?? 0,
            feesCents: org.feesCents - (returned?.feesReturned ?? 0),
          };
        })
        .sort(
          (a, b) => b.feesCents - a.feesCents || a.name.localeCompare(b.name),
        )
        .slice(0, TOP_ORGANIZERS),
    };
  }

  return { getOverview };
}

export type RevenueService = ReturnType<typeof createRevenueService>;

export const revenueService = createRevenueService({
  repository: revenueRepository,
});
