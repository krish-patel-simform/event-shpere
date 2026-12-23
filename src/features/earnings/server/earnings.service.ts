import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ConflictError, ForbiddenError } from "../../../core/http/errors";
import { reportFailure } from "../../../core/http/report-failure";
import { splitRefund } from "../../../core/money/refund-split";
import { changeScheduleOrExplain } from "../../../core/stripe/payout-schedule-errors";
import {
  toPayoutScheduleDto,
  type PayoutScheduleDto,
  type UpdatePayoutScheduleBody,
  type UpdatePayoutScheduleResponse,
} from "../../../core/stripe/payout-schedule.schemas";
import type { EarningsBalanceDto } from "../schemas/earnings-balance.schemas";
import type {
  EarningsEventsMeta,
  EarningsEventsQuery,
  EventEarningsDto,
  EventEarningsTotalsDto,
} from "../schemas/earnings-events.schemas";
import type {
  EarningsOverviewDto,
  EarningsOverviewQuery,
} from "../schemas/earnings-overview.schemas";
import { fillDays, indiaDay, periodStart } from "../utils/earnings-range";
import { payoutAccountState } from "../utils/payout-account-state";
import { payoutScheduleLabel } from "../../../core/stripe/payout-schedule-label";
import {
  earningsRepository,
  type EarningsRepository,
} from "./earnings.repository";
import * as stripeEarningsGateway from "./stripe-earnings.gateway";

type Actor = Pick<CurrentUser, "id">;

export type EarningsServiceDeps = {
  repository: Pick<
    EarningsRepository,
    | "findOrganizerId"
    | "listSalesByDay"
    | "listSalesByEvent"
    | "listRefunds"
    | "listPayoutAccounts"
  >;
  gateway: Pick<
    typeof stripeEarningsGateway,
    | "retrieveBalance"
    | "listPayoutsSummary"
    | "retrievePayoutSchedule"
    | "updatePayoutSchedule"
  >;
  now?: () => Date;
};

export function createEarningsService({
  repository,
  gateway,
  now = () => new Date(),
}: EarningsServiceDeps) {
  /**
   * What the signed-in organizer sold and refunded in a period, in total and per day, from OUR
   * payments and refunds (the per-event table is `listEventEarnings`). The organizer is found from the session, never from the request, so the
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

    const [salesByDay, refunds] = await Promise.all([
      repository.listSalesByDay(organizerId, from, null),
      repository.listRefunds(organizerId, from, null),
    ]);

    // Each refund: its India day and only the price part.
    const refundParts = refunds.map((refund) => ({
      day: indiaDay(refund.refundedAt),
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
    };
  }

  /**
   * One page of "Earnings by event" for a period, from OUR payments and refunds, with the totals of
   * every event that matches the search. The organizer is found from the session, never from the
   * request; a user who has the permission but no organizer profile gets 403.
   *
   * What each event earned: what was sold, what was refunded (the price part only, `splitRefund`)
   * and the net. An event with only refunds in the period (sold earlier) still gets a row, so the
   * table adds up to the overview's summary. The search narrows both database reads by title.
   *
   * The page is cut here, after the two reads are merged, and not in SQL: the net (and so the order)
   * depends on both reads, and the rule that splits a refund into price and fee lives in code, once
   * for the whole app, not repeated in a query. The total and the totals row need every matching
   * event anyway. A page past the end is simply empty.
   */
  async function listEventEarnings(
    actor: Actor,
    query: EarningsEventsQuery,
  ): Promise<{ items: EventEarningsDto[]; meta: EarningsEventsMeta }> {
    const organizerId = await repository.findOrganizerId(actor.id);
    if (!organizerId) throw new ForbiddenError();

    const from = periodStart(query.period, now());
    const search = query.search || undefined;

    const [salesByEvent, refunds] = await Promise.all([
      repository.listSalesByEvent(organizerId, from, null, search),
      repository.listRefunds(organizerId, from, null, search),
    ]);

    const eventMap = new Map<string, EventEarningsDto>();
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
    for (const refund of refunds) {
      const price = splitRefund(
        refund.amount,
        refund.itemAmount,
        refund.feeAmount,
      ).priceRefunded;
      const event = eventMap.get(refund.eventId) ?? {
        id: refund.eventId,
        title: refund.eventTitle,
        tickets: 0,
        seats: 0,
        salesCents: 0,
        refundedCents: 0,
        netCents: 0,
      };
      event.refundedCents += price;
      event.netCents -= price;
      eventMap.set(refund.eventId, event);
    }

    const events = [...eventMap.values()].sort(
      (a, b) =>
        b.netCents - a.netCents ||
        a.title.localeCompare(b.title) ||
        a.id.localeCompare(b.id),
    );
    const totals = events.reduce<EventEarningsTotalsDto>(
      (sum, event) => ({
        tickets: sum.tickets + event.tickets,
        seats: sum.seats + event.seats,
        salesCents: sum.salesCents + event.salesCents,
        refundedCents: sum.refundedCents + event.refundedCents,
        netCents: sum.netCents + event.netCents,
      }),
      { tickets: 0, seats: 0, salesCents: 0, refundedCents: 0, netCents: 0 },
    );

    const start = (query.page - 1) * query.pageSize;
    return {
      items: events.slice(start, start + query.pageSize),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total: events.length,
        totals,
      },
    };
  }

  /** What one Stripe account answered (the open account also tells its schedule). */
  type AccountMoney = {
    availableCents: number;
    pendingCents: number;
    inTransitCents: number;
    bankLabel: string | null;
    scheduleLabel: string | null;
    schedule: PayoutScheduleDto | null;
  };

  /**
   * Asks Stripe about ONE account: balance, payouts and (for the open account only) the payout
   * schedule, in parallel. The balance and the payouts are required; the schedule is only a label,
   * so its failure leaves the label empty instead of failing the account. Returns null when Stripe
   * did not answer (logged without data), never a made-up zero.
   */
  async function readAccount(
    stripeAccountId: string,
    isOpen: boolean,
  ): Promise<AccountMoney | null> {
    try {
      const [balance, payouts, schedule] = await Promise.all([
        gateway.retrieveBalance(stripeAccountId),
        gateway.listPayoutsSummary(stripeAccountId),
        isOpen
          ? gateway.retrievePayoutSchedule(stripeAccountId).catch((error) => {
              reportFailure(
                "[earnings] Stripe balance settings failed:",
                error,
              );
              return null;
            })
          : Promise.resolve(null),
      ]);
      return {
        availableCents: balance.availableCents,
        pendingCents: balance.pendingCents,
        inTransitCents: payouts.inTransitCents,
        bankLabel: payouts.bankLabel,
        scheduleLabel: payoutScheduleLabel(schedule),
        schedule: toPayoutScheduleDto(schedule),
      };
    } catch (error) {
      reportFailure("[earnings] Stripe balance failed:", error);
      return null;
    }
  }

  /**
   * Where the signed-in organizer's money is, from Stripe. The account ids come from OUR
   * `organizer_payout_accounts` rows for this organizer (open and closed: a closed account can
   * still hold money), never from the request, so nobody can read another organizer's balance.
   *
   * - No payout account at all: nothing to ask, `stripe: "none"` and zeros.
   * - The OPEN account (or every account, when none is open) did not answer: `unavailable`, and
   *   `balance` is null. A closed account that cannot be read is skipped, because it must not
   *   hide the open account's real figures.
   * - Otherwise the figures of all readable accounts are added up. A balance below zero becomes
   *   "owed to the platform" (refunds that went out before enough sales cleared); the available
   *   and pending figures themselves never go below zero on screen.
   */
  async function getBalance(actor: Actor): Promise<EarningsBalanceDto> {
    const organizerId = await repository.findOrganizerId(actor.id);
    if (!organizerId) throw new ForbiddenError();

    const accounts = await repository.listPayoutAccounts(organizerId);
    const open = accounts.find((row) => row.closedAt === null) ?? null;
    const asOf = now().toISOString();

    const account = {
      state: payoutAccountState(open),
      disconnectedOn: open?.disconnectedAt?.toISOString() ?? null,
      scheduleLabel: null as string | null,
      schedule: null as PayoutScheduleDto | null,
      bankLabel: null as string | null,
    };

    if (accounts.length === 0) {
      return {
        account,
        stripe: "none",
        balance: {
          availableCents: 0,
          pendingCents: 0,
          inTransitCents: 0,
          owedToPlatformCents: 0,
          asOf,
        },
      };
    }

    const results = await Promise.all(
      accounts.map((row) => readAccount(row.stripeAccountId, row === open)),
    );
    const openResult = open ? (results[accounts.indexOf(open)] ?? null) : null;
    const readable = results.filter(
      (result): result is AccountMoney => result !== null,
    );
    if ((open && !openResult) || readable.length === 0) {
      return { account, stripe: "unavailable", balance: null };
    }

    const sum = (pick: (money: AccountMoney) => number) =>
      readable.reduce((total, money) => total + pick(money), 0);
    const available = sum((money) => money.availableCents);
    const pending = sum((money) => money.pendingCents);

    return {
      account: {
        ...account,
        scheduleLabel: openResult?.scheduleLabel ?? null,
        schedule: openResult?.schedule ?? null,
        bankLabel:
          openResult?.bankLabel ??
          readable.find((money) => money.bankLabel)?.bankLabel ??
          null,
      },
      stripe: "ok",
      balance: {
        availableCents: Math.max(0, available),
        pendingCents: Math.max(0, pending),
        inTransitCents: sum((money) => money.inTransitCents),
        owedToPlatformCents: Math.max(0, -available) + Math.max(0, -pending),
        asOf,
      },
    };
  }

  /**
   * Changes how often Stripe pays the signed-in organizer's money to their bank (daily, weekly on
   * one day, monthly on one day).
   *
   * - The account is the organizer's OPEN payout account from OUR rows, found from the session:
   *   the request carries no account id, so nobody can change another organizer's schedule.
   * - Only an `active` account can be changed. With no account, a paused one, or one Stripe still
   *   holds back, the answer is 409 and nothing is sent to Stripe.
   * - The answer is what Stripe says AFTER the change. If Stripe refuses or does not answer,
   *   nothing changed and the person is told so (`changeScheduleOrExplain`).
   */
  async function updatePayoutSchedule(
    actor: Actor,
    input: UpdatePayoutScheduleBody,
  ): Promise<UpdatePayoutScheduleResponse> {
    const organizerId = await repository.findOrganizerId(actor.id);
    if (!organizerId) throw new ForbiddenError();

    const accounts = await repository.listPayoutAccounts(organizerId);
    const open = accounts.find((row) => row.closedAt === null) ?? null;
    if (!open || payoutAccountState(open) !== "active") {
      throw new ConflictError(
        "PAYOUT_ACCOUNT_NOT_ACTIVE",
        "Connect your Stripe payout account, and finish its setup, before changing the payout interval.",
      );
    }

    const schedule = await changeScheduleOrExplain("[earnings]", () =>
      gateway.updatePayoutSchedule(open.stripeAccountId, input),
    );
    return {
      schedule: toPayoutScheduleDto(schedule),
      scheduleLabel: payoutScheduleLabel(schedule),
    };
  }

  return { getOverview, listEventEarnings, getBalance, updatePayoutSchedule };
}

export type EarningsService = ReturnType<typeof createEarningsService>;

export const earningsService = createEarningsService({
  repository: earningsRepository,
  gateway: stripeEarningsGateway,
});
