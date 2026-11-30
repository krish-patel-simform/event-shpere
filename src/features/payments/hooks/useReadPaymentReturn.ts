"use client";

import {
  usePathname,
  useRouter,
  useSearchParams,
  type ReadonlyURLSearchParams,
} from "next/navigation";
import { useEffect, useState } from "react";

/** A PaymentIntent id (`pi_...`): what Stripe puts in the address, so it is checked before use. */
const PAYMENT_INTENT_ID = /^pi_[A-Za-z0-9_]{6,100}$/;

/**
 * How the bank's page ended, as the address says:
 * - `accepted`: Stripe took the payment (or is still checking). Wait for the webhook.
 * - `refused`: the bank said no. The form opens with a message and the buyer can try again.
 * - `none`: the buyer did not come back from a bank's page.
 *
 * This only decides which screen opens first. It is never proof of payment: the server's answer
 * about the payment is the only thing believed.
 */
export type PaymentReturn = "accepted" | "refused" | "none";

export function readPaymentReturn(params: {
  get(name: string): string | null;
}): PaymentReturn {
  const id = params.get("payment_intent");
  if (!id || !PAYMENT_INTENT_ID.test(id)) return "none";
  switch (params.get("redirect_status")) {
    case "succeeded":
    case "processing":
      return "accepted";
    case "failed":
      return "refused";
    default:
      return "none";
  }
}

function hasStripeParams(params: ReadonlyURLSearchParams): boolean {
  return (
    params.has("payment_intent") ||
    params.has("payment_intent_client_secret") ||
    params.has("redirect_status")
  );
}

/**
 * What Stripe sends the person back with when a bank's 3-D Secure needs a full page instead of the
 * usual pop-up: `?payment_intent=pi_...&payment_intent_client_secret=...&redirect_status=succeeded`.
 * The page was reloaded in between, so the card form that started the payment no longer exists.
 *
 * It answers once (read when the page opens) and then removes every parameter, the client secret
 * too, so a reload or a shared link does not carry it. Needs a <Suspense> boundary above it
 * (useSearchParams).
 */
export function useReadPaymentReturn(): PaymentReturn {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [result] = useState<PaymentReturn>(() => readPaymentReturn(params));
  const dirty = hasStripeParams(params);

  useEffect(() => {
    if (dirty) router.replace(pathname);
  }, [dirty, router, pathname]);

  return result;
}
