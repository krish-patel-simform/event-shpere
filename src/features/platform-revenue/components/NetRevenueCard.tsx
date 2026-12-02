import Link from "next/link";
import { formatLongDay, formatTime } from "@/src/core/format/format-india";
import { Card, cn } from "@/src/core/ui";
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
export function NetRevenueCard({ overview }: { overview: RevenueOverview }) {
  const { breakdown, rangeLabel, fee, feeChange } = overview;
  const net = breakdown.netCents;

  return (
    <Card>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <p className="text-sm text-muted">Net revenue · {rangeLabel}</p>
          <p
            className={cn(
              "mt-1 text-4xl font-semibold tabular-nums",
              net < 0 && "text-danger",
            )}
          >
            {signed(net)}
          </p>
          <p className="mt-1 text-muted">
            After refunds and Stripe&apos;s processing cost
          </p>
        </div>

        <div>
          <h2 className="mb-1 font-semibold">How it adds up</h2>
          <Row
            label="Fees collected"
            detail={
              feeChange
                ? `${breakdown.paymentCount} payments`
                : `${breakdown.paymentCount} payments × ${exact(breakdown.feePerPaymentCents)}`
            }
            value={exact(breakdown.feesCollectedCents)}
          />
          <Row
            label="Fees returned on refunds"
            detail={`${breakdown.refundCount} refunds`}
            value={signed(-breakdown.feesReturnedCents)}
            negative={breakdown.feesReturnedCents > 0}
          />
          <Row
            label="Stripe processing cost"
            detail="paid by the platform"
            value={signed(-breakdown.stripeCostCents)}
            negative={breakdown.stripeCostCents > 0}
          />
          <Row
            label="Net revenue"
            value={signed(net)}
            strong
            negative={net < 0}
          />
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
