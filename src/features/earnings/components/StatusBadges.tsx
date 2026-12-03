import { Badge } from "@/src/core/ui";
import type { BalanceStatus, PayoutStatus } from "../types/earnings";
import {
  BALANCE_LABEL,
  BALANCE_TONE,
  PAYOUT_STATUS_LABEL,
  PAYOUT_STATUS_TONE,
} from "../utils/earnings-view";

/** A payout's status in words and colour (the word carries the meaning, colour only helps). */
export function PayoutStatusBadge({ status }: { status: PayoutStatus }) {
  return (
    <Badge tone={PAYOUT_STATUS_TONE[status]}>
      {PAYOUT_STATUS_LABEL[status]}
    </Badge>
  );
}

/** Where a payment's money is: pending, available or paid out. */
export function BalanceBadge({ status }: { status: BalanceStatus }) {
  return <Badge tone={BALANCE_TONE[status]}>{BALANCE_LABEL[status]}</Badge>;
}
