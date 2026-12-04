import "server-only";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import { reportFailure } from "../../../core/http/report-failure";
import {
  cursorPageMeta,
  readStripePage,
} from "../../../core/stripe/cursor-page";
import { changeScheduleOrExplain } from "../../../core/stripe/payout-schedule-errors";
import { payoutScheduleLabel } from "../../../core/stripe/payout-schedule-label";
import {
  toPayoutScheduleDto,
  type UpdatePayoutScheduleBody,
  type UpdatePayoutScheduleResponse,
} from "../../../core/stripe/payout-schedule.schemas";
import type { RevenueRangeQuery } from "../schemas/revenue-overview.schemas";
import type {
  PlatformPayoutDto,
  RevenueBalanceDto,
  RevenuePayoutsMeta,
  RevenuePayoutsQuery,
} from "../schemas/revenue-payouts.schemas";
import type { RevenueStripeSummaryDto } from "../schemas/revenue-stripe-summary.schemas";
import type {
  RevenueLedgerLineDto,
  RevenueTransactionsMeta,
  RevenueTransactionsQuery,
} from "../schemas/revenue-transactions.schemas";
import { rangeBounds } from "../utils/revenue-range";
import * as stripePlatformGateway from "./stripe-platform.gateway";
import type {
  LedgerLineView,
  PlatformPayoutView,
} from "./stripe-platform.gateway";

/** How many of the newest payouts the balance read looks at (for money in transit, a failed one). */
const RECENT_PAYOUTS = 50;
/**
 * The most ledger lines of ONE type added up for the summary (20 Stripe calls of 100). A range with
 * more is `too_large`: a total of only the newest lines would pass for the whole.
 */
export const MAX_LEDGER_LINES_PER_TYPE = 2000;

export type RevenueStripeServiceDeps = {
  gateway: Pick<
    typeof stripePlatformGateway,
    | "retrieveBalance"
    | "retrievePayoutSchedule"
    | "updatePayoutSchedule"
    | "listPayouts"
    | "listPayoutsPage"
    | "listLedgerPage"
    | "sumLedger"
  >;
  now?: () => Date;
};

/** One ledger line for the browser: Stripe's own fields, in our names. */
export function toLedgerLineRow(view: LedgerLineView): RevenueLedgerLineDto {
  return {
    id: view.id,
    type: view.type,
    amountCents: view.amountCents,
    stripeCostCents: view.feeCents,
    netCents: view.netCents,
    status: view.status,
    availableOn: view.availableOn.toISOString(),
    createdAt: view.createdAt.toISOString(),
  };
}

/** One payout for the browser: no Stripe object, no account or bank id. */
export function toPlatformPayoutRow(
  view: PlatformPayoutView,
): PlatformPayoutDto {
  return {
    id: view.id,
    sentAt: view.createdAt.toISOString(),
    arrivesAt: view.arrivesAt?.toISOString() ?? null,
    amountCents: view.amountCents,
    bankLabel: view.bankLabel ?? "Bank account",
    status: view.status,
  };
}

/**
 * The latest payout that failed, unless a newer payout is already pending, on its way or paid (then
 * the money went out again and there is nothing to warn about). `payouts` is newest first.
 */
function failedPayoutToWarnAbout(
  payouts: readonly PlatformPayoutView[],
): PlatformPayoutView | null {
  const failedIndex = payouts.findIndex((payout) => payout.status === "failed");
  if (failedIndex < 0) return null;
  const wentOutAgain = payouts
    .slice(0, failedIndex)
    .some((payout) =>
      ["pending", "in_transit", "paid"].includes(payout.status),
    );
  return wentOutAgain ? null : (payouts[failedIndex] ?? null);
}

export function createRevenueStripeService({
  gateway,
  now = () => new Date(),
}: RevenueStripeServiceDeps) {
  /**
   * Where the PLATFORM's money is, read from Stripe: available, pending, and what is on its way to
   * the bank (payouts still pending or in transit). Also the payout to warn about, if one failed.
   *
   * This never fails the page: if Stripe does not answer, the answer is `stripe: "unavailable"` with
   * no figures (never a made-up zero), so the fees from our own database still show. The failure is
   * logged without data.
   */
  async function getBalance(): Promise<RevenueBalanceDto> {
    const asOf = now().toISOString();
    try {
      const [balance, { payouts }, schedule] = await Promise.all([
        gateway.retrieveBalance(),
        gateway.listPayouts({ max: RECENT_PAYOUTS }),
        // Only a label: if it fails the balance is still shown, with a dash for the interval.
        gateway.retrievePayoutSchedule().catch((error) => {
          reportFailure(
            "[platform-revenue] Stripe balance settings failed:",
            error,
          );
          return null;
        }),
      ]);
      const onItsWay = payouts.filter(
        (payout) =>
          payout.status === "pending" || payout.status === "in_transit",
      );
      const arrivals = onItsWay.flatMap((payout) =>
        payout.arrivesAt ? [payout.arrivesAt] : [],
      );
      const failed = failedPayoutToWarnAbout(payouts);
      return {
        stripe: "ok",
        balances: {
          availableCents: balance.availableCents,
          pendingCents: balance.pendingCents,
          inTransitCents: onItsWay.reduce((sum, p) => sum + p.amountCents, 0),
          // The soonest arrival: when the first of the money on its way lands.
          inTransitArrivesAt:
            arrivals.length > 0
              ? new Date(
                  Math.min(...arrivals.map((date) => date.getTime())),
                ).toISOString()
              : null,
        },
        failedPayout: failed ? toPlatformPayoutRow(failed) : null,
        scheduleLabel: payoutScheduleLabel(schedule),
        schedule: toPayoutScheduleDto(schedule),
        asOf,
      };
    } catch (error) {
      reportFailure("[platform-revenue] Stripe balance failed:", error);
      return {
        stripe: "unavailable",
        balances: null,
        failedPayout: null,
        scheduleLabel: null,
        schedule: null,
        asOf,
      };
    }
  }

  /**
   * Changes how often Stripe pays the PLATFORM's balance to the platform bank (daily, weekly on one
   * day, monthly on one day). The caller is an admin: the route checked the permission, and nothing
   * of this call takes an account from the request (it is always EventSphere's own). The answer is
   * what Stripe says AFTER the change, never what was asked for. If Stripe refuses or does not
   * answer, nothing changed and the person is told so (`changeScheduleOrExplain`).
   */
  async function updatePayoutSchedule(
    input: UpdatePayoutScheduleBody,
  ): Promise<UpdatePayoutScheduleResponse> {
    const schedule = await changeScheduleOrExplain("[platform-revenue]", () =>
      gateway.updatePayoutSchedule(input),
    );
    return {
      schedule: toPayoutScheduleDto(schedule),
      scheduleLabel: payoutScheduleLabel(schedule),
    };
  }

  /**
   * One page of the payouts to the platform bank, newest first, with Stripe's own cursor paging
   * passed straight through (one Stripe call per page, nothing read in advance). The status and the
   * date range are filters Stripe applies; the cursor logic is the same as `listTransactions`:
   * - no cursor: the newest page; `hasNext` is Stripe's `has_more`;
   * - `after` (older payouts): there is a page before it, so `hasPrevious` is true, and `hasNext` is
   *   `has_more`;
   * - `before` (newer payouts): there is a page after it (the one we came from), so `hasNext` is
   *   true, and `hasPrevious` is `has_more`.
   * The cursors handed back are the page's last and first payouts. If Stripe does not answer the
   * answer is a 503: "no payouts" would be a lie.
   */
  async function listPayouts(query: RevenuePayoutsQuery): Promise<{
    items: PlatformPayoutDto[];
    meta: RevenuePayoutsMeta;
  }> {
    const { start, end } = rangeBounds(query);
    const page = await readStripePage(
      () =>
        gateway.listPayoutsPage({
          from: start,
          to: end,
          status: query.status === "all" ? undefined : query.status,
          limit: query.pageSize,
          startingAfter: query.after,
          endingBefore: query.before,
        }),
      "[platform-revenue] Stripe payouts failed:",
    );
    const items = page.payouts.map(toPlatformPayoutRow);
    return { items, meta: cursorPageMeta(items, page.hasMore, query) };
  }

  /**
   * One page of the platform's Stripe ledger, newest first, with Stripe's own cursor paging passed
   * straight through (one Stripe call per page, nothing read in advance):
   * - no cursor: the newest page; `hasNext` is Stripe's `has_more`;
   * - `after` (older lines): there is a page before it, so `hasPrevious` is true, and `hasNext` is
   *   `has_more`;
   * - `before` (newer lines): there is a page after it (the one we came from), so `hasNext` is
   *   true, and `hasPrevious` is `has_more`.
   * The cursors handed back are the page's last and first lines. If Stripe does not answer the
   * answer is a 503: "no transactions" would be a lie.
   */
  async function listTransactions(query: RevenueTransactionsQuery): Promise<{
    items: RevenueLedgerLineDto[];
    meta: RevenueTransactionsMeta;
  }> {
    const { start, end } = rangeBounds(query);
    const page = await readStripePage(
      () =>
        gateway.listLedgerPage({
          from: start,
          to: end,
          type: query.type === "all" ? undefined : query.type,
          limit: query.pageSize,
          startingAfter: query.after,
          endingBefore: query.before,
        }),
      "[platform-revenue] Stripe ledger failed:",
    );
    const items = page.lines.map(toLedgerLineRow);
    return { items, meta: cursorPageMeta(items, page.hasMore, query) };
  }

  /**
   * What Stripe says the platform earned in a range, from its ledger: the fee kept on each payment
   * (`application_fee`), the fee given back (`application_fee_refund`) and Stripe's cost (the `fee`
   * of the `charge` lines), plus how many payments and refunds there were (`charge` and `refund`
   * lines). Net = fees collected - fees returned - Stripe's cost. Four reads of one type each, in
   * parallel, never added up by guessing from another type. The screen shows THESE fees, not the
   * ones saved in our payments table.
   *
   * Never fails the page: if Stripe does not answer, the answer is `unavailable` with no figures; if a
   * type has more lines than `MAX_LEDGER_LINES_PER_TYPE`, it is `too_large` (a partial total would
   * pass for the whole). Neither gives a made-up zero. The failure is logged without data.
   */
  async function getSummary(
    range: RevenueRangeQuery,
  ): Promise<RevenueStripeSummaryDto> {
    const asOf = now().toISOString();
    const { start, end } = rangeBounds(range);
    const read = (type: string) =>
      gateway.sumLedger({
        from: start,
        to: end,
        type,
        max: MAX_LEDGER_LINES_PER_TYPE,
      });
    try {
      const [charges, refunds, fees, feeRefunds] = await Promise.all([
        read("charge"),
        read("refund"),
        read("application_fee"),
        read("application_fee_refund"),
      ]);
      if (
        charges.truncated ||
        refunds.truncated ||
        fees.truncated ||
        feeRefunds.truncated
      ) {
        return { stripe: "too_large", figures: null, asOf };
      }
      const feesCollectedCents = fees.amountCents;
      // A fee refund is a negative line: its size is the fee given back.
      const feesReturnedCents = 0 - feeRefunds.amountCents;
      const stripeCostCents = charges.feeCents;
      return {
        stripe: "ok",
        figures: {
          paymentCount: charges.count,
          refundCount: refunds.count,
          feesCollectedCents,
          feesReturnedCents,
          stripeCostCents,
          netCents: feesCollectedCents - feesReturnedCents - stripeCostCents,
        },
        asOf,
      };
    } catch (error) {
      reportFailure("[platform-revenue] Stripe ledger summary failed:", error);
      return { stripe: "unavailable", figures: null, asOf };
    }
  }

  return {
    getBalance,
    updatePayoutSchedule,
    listPayouts,
    listTransactions,
    getSummary,
  };
}

export type RevenueStripeService = ReturnType<
  typeof createRevenueStripeService
>;

export const revenueStripeService = createRevenueStripeService({
  gateway: stripePlatformGateway,
});
