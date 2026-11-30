"use client";

import { formatRupees } from "@/src/features/payments";
import type { RegistrationRefundDto } from "../schemas/registrations.schemas";

/**
 * Where the money of a cancelled ticket or seat stands: owed and on its way, or already refunded.
 * Nothing when nothing was paid. The amount is what Stripe is sending back (the price when the
 * buyer cancelled, price and platform fee when the organizer cancelled).
 */
export function RefundNote({
  refund,
}: {
  refund: RegistrationRefundDto | null | undefined;
}) {
  if (!refund) return null;
  const amount = formatRupees(refund.amount);
  return (
    <p role="status" className="text-sm text-muted">
      {refund.status === "pending"
        ? `Refund of ${amount} is on its way. Your bank may take a few days to show it.`
        : `${amount} was refunded to your card. Your bank may take a few days to show it.`}
    </p>
  );
}
