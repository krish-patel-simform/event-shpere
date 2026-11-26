"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/** A SetupIntent id (`seti_...`): what Stripe puts in the address, so it is checked before use. */
const SETUP_ID = /^seti_[A-Za-z0-9_]{6,100}$/;

/** How the bank's page ended. Stripe adds `redirect_status` to the address it sends the person back to. */
export type SetupReturn = {
  setupIntentId: string;
  /** `succeeded`, `failed`, or anything else Stripe may send (treated as "not finished"). */
  status: string;
};

/**
 * What Stripe sends the person back with when a bank's 3-D Secure needs a full page instead of the
 * usual pop-up: `?setup_intent=seti_...&setup_intent_client_secret=...&redirect_status=succeeded`.
 * The page was reloaded in between, so the form that started the save no longer exists: this is
 * the only place left to finish the job.
 *
 * Runs `onReturn` once and then removes every parameter (the client secret too), so a reload does
 * not repeat it. The ref guards React's double effect in development. An id that does not look like
 * a SetupIntent is ignored. The address says nothing about money or cards: the server checks the
 * setup itself and only its answer is believed.
 *
 * Needs a <Suspense> boundary above it (useSearchParams).
 */
export function useSetupReturn(onReturn: (result: SetupReturn) => void): void {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const setupIntentId = params.get("setup_intent");
  const status = params.get("redirect_status");
  const handled = useRef(false);

  useEffect(() => {
    if (!setupIntentId || handled.current) return;
    handled.current = true;
    if (SETUP_ID.test(setupIntentId)) {
      onReturn({ setupIntentId, status: status ?? "" });
    }
    router.replace(pathname);
  }, [setupIntentId, status, onReturn, router, pathname]);
}
