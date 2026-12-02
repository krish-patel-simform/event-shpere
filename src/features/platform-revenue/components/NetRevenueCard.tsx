import Link from "next/link";
import { formatLongDay, formatTime } from "@/src/core/format/format-india";
import { Card, cn, SourceBadge, type DataSource } from "@/src/core/ui";
import { formatMoney, PAYMENT_ROUTES } from "@/src/features/payments";
import { REVENUE_ROUTES } from "../routes";
import type { RevenueOverview } from "../types/revenue";
import {
  formatExact as exact,
  formatSigned as signed,
} from "../utils/revenue-view";

function Row({
  label,
  detail,
  value,
  strong = false,
  negative = false,
}: {
  label: string;
  detail?: string;
  value: string;
  strong?: boolean;
  negative?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-baseline justify-between gap-3 py-2",
        strong
          ? "border-t border-line font-semibold"
          : "border-t border-line first:border-t-0",
      )}
    >
      <span>
        {label}
        {detail && <span className="font-normal text-muted"> · {detail}</span>}
      </span>
      <span className={cn("tabular-nums", negative && "text-danger")}>
        {value}
      </span>
    </div>
  );
}

/**
 * Net revenue and how it adds up: the fees collected, the fees returned on refunds and Stripe's
 * processing cost, which the platform pays. A negative net is shown as it is, never hidden.
 */
export function NetRevenueCard({
  overview,
  source = "static",
  stripeSource = "static",
}: {
  overview: RevenueOverview;
  /** `live` once the fees come from our records, `static` while they are sample data. */
  source?: DataSource;
  /** `live` once Stripe's cost and the net come from Stripe's ledger. */
  stripeSource?: DataSource;
}) {
  const { breakdown, rangeLabel, fee, feeChange, stripeFigures, stripeLedger } =
    overview;
  const net = breakdown.netCents;
  // Live: the fees and counts are STRIPE's (a dash until it has answered). The sample has none.
  const live = stripeFigures !== undefined;
  const collected = live
    ? (stripeLedger?.feesCollectedCents ?? null)
    : breakdown.feesCollectedCents;
  const returned = live
    ? (stripeLedger?.feesReturnedCents ?? null)
    : breakdown.feesReturnedCents;
  const paymentCount = live
    ? (stripeLedger?.paymentCount ?? null)
    : breakdown.paymentCount;
  const refundCount = live
    ? (stripeLedger?.refundCount ?? null)
    : breakdown.refundCount;
  /** Why the net is a dash, in words. */
  const missing =
    stripeFigures === "unavailable"
      ? "Stripe is not answering, so its processing cost and the net are not shown."
      : stripeFigures === "too_large"
        ? "This range has too many Stripe lines to add up. Pick a shorter range to see Stripe's cost and the net."
        : "Waiting for Stripe's processing cost.";

  return (
    <Card>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <p className="text-sm text-muted">Net revenue · {rangeLabel}</p>
          <p
            className={cn(
              "mt-1 text-4xl font-semibold tabular-nums",
              net !== null && net < 0 && "text-danger",
            )}
          >
            {net === null ? "—" : signed(net)}
          </p>
          <p className="mt-1 text-muted">
            {net === null
              ? missing
              : live
                ? "After refunds and Stripe's processing cost, as Stripe reports it"
                : "After refunds and Stripe's processing cost"}
          </p>
        </div>

        <div>
          <h2 className="mb-1 flex flex-wrap items-center gap-2 font-semibold">
            How it adds up
            <SourceBadge source={live ? stripeSource : source} />
          </h2>
          <Row
            label="Fees collected"
            detail={
              paymentCount === null
                ? "not shown"
                : feeChange || live
                  ? `${paymentCount} payments`
                  : `${paymentCount} payments × ${exact(breakdown.feePerPaymentCents)}`
            }
            value={collected === null ? "—" : exact(collected)}
          />
          <Row
            label="Fees returned on refunds"
            detail={
              refundCount === null ? "not shown" : `${refundCount} refunds`
            }
            value={returned === null ? "—" : signed(-returned)}
            negative={(returned ?? 0) > 0}
          />
          <Row
            label="Stripe processing cost"
            detail={
              breakdown.stripeCostCents === null
                ? "not shown"
                : "paid by the platform, from Stripe"
            }
            value={
              breakdown.stripeCostCents === null
                ? "—"
                : signed(-breakdown.stripeCostCents)
            }
            negative={(breakdown.stripeCostCents ?? 0) > 0}
          />
          <Row
            label="Net revenue"
            detail="from Stripe"
            value={net === null ? "—" : signed(net)}
            strong
            negative={net !== null && net < 0}
          />
          {live && (
            <p className="mt-1 text-xs text-muted">
              Every figure above is Stripe&apos;s, from the platform&apos;s own
              ledger.
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-1 border-t border-line pt-3 text-sm text-muted">
        <p>
          Fee in force: {formatMoney(fee.currentCents)} per payment.
          {fee.scheduled && (
            <>
              {" "}
              A change to {formatMoney(fee.scheduled.cents)} starts on{" "}
              {formatLongDay(fee.scheduled.from)},{" "}
              {formatTime(fee.scheduled.from)}. Payments before then keep{" "}
              {formatMoney(fee.currentCents)}.
            </>
          )}{" "}
          <Link
            href={PAYMENT_ROUTES.platformFee}
            className="font-semibold text-link hover:underline"
          >
            Platform fee
          </Link>
        </p>
        <p>
          <Link
            href={REVENUE_ROUTES.moneyFlow}
            className="font-semibold text-link hover:underline"
          >
            How the money moves
          </Link>
        </p>
      </div>
    </Card>
  );
}
