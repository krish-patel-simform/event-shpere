"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * What Stripe's hosted page sent the organizer back with (`?stripe=return` after they finished or
 * left, `?stripe=refresh` when the single-use link expired).
 *
 * - `return`: runs `onReturn` once (the page syncs with Stripe) and removes the parameter, so a
 *   reload does not repeat it. The ref guards React's double effect in development.
 * - `refresh`: nothing runs by itself, because opening Stripe unasked would be a surprise.
 *   `linkExpired` is true so the page can offer a "get a new link" button.
 *
 * Needs a <Suspense> boundary above it (useSearchParams).
 */
export function useStripeReturn(onReturn: () => void): {
  linkExpired: boolean;
  /** True while the URL still says `return`: the page must not show the old state yet. */
  returning: boolean;
} {
  const router = useRouter();
  const pathname = usePathname();
  const stripeParam = useSearchParams().get("stripe");
  const handled = useRef(false);

  useEffect(() => {
    if (stripeParam !== "return" || handled.current) return;
    handled.current = true;
    onReturn();
    router.replace(pathname);
  }, [stripeParam, onReturn, router, pathname]);

  return {
    linkExpired: stripeParam === "refresh",
    returning: stripeParam === "return",
  };
}
