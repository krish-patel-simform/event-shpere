"use client";

import type { ApiError } from "../../../core/api-client/base-api.service";
import { goToStripe, openStripeTab } from "../utils/go-to-stripe";
import { useOpenPayoutDashboard } from "./useOpenPayoutDashboard";

export type OpenDashboardHandlers = {
  /** The API refused or failed (for example 409 ONBOARDING_INCOMPLETE). No tab is left open. */
  onError: (error: ApiError) => void;
  /** The dashboard is showing in its own tab; the page the click came from stays open. */
  onOpened: () => void;
  /** The link was not a safe https URL, so nothing was opened. */
  onRefused: () => void;
};

/**
 * Opens the organizer's own Stripe dashboard in a new tab, with the one API every screen uses
 * (POST /api/me/payout-account/dashboard-link): the Payout account page and the Earnings pages.
 * The tab is opened now, straight from the click, because a tab opened after the API answers
 * would be blocked like a pop-up; a blocked tab falls back to this tab.
 */
export function useOpenDashboardTab() {
  const dashboard = useOpenPayoutDashboard();

  function open({ onError, onOpened, onRefused }: OpenDashboardHandlers) {
    const tab = openStripeTab();
    dashboard.mutate(undefined, {
      onError: (error) => {
        tab?.close();
        onError(error);
      },
      onSuccess: ({ url }) => {
        if (!tab) {
          // No tab: this one leaves for Stripe, so there is nothing to say unless it is refused.
          if (!goToStripe(url)) onRefused();
          return;
        }
        if (tab.show(url)) onOpened();
        else onRefused();
      },
    });
  }

  return { open, isPending: dashboard.isPending };
}
