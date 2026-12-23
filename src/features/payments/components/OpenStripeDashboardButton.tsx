"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { Button } from "@/src/core/ui";
import { useOpenDashboardTab } from "../hooks/useOpenDashboardTab";
import {
  LINK_REFUSED,
  payoutActionErrorText,
} from "../utils/payout-action-error";

/**
 * "Open Stripe dashboard" for the organizer: the same API call and the same new-tab behaviour as
 * the Payout account page. A failure (for example, setup is not finished yet) is said under the
 * button in words, never with Stripe's own text.
 */
export function OpenStripeDashboardButton() {
  const dashboard = useOpenDashboardTab();
  const [error, setError] = useState<string | null>(null);

  const open = () => {
    setError(null);
    dashboard.open({
      onError: (failure) => setError(payoutActionErrorText(failure)),
      onOpened: () => undefined,
      onRefused: () => setError(LINK_REFUSED),
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="secondary"
        onClick={open}
        isPending={dashboard.isPending}
      >
        <ExternalLink aria-hidden="true" className="size-4" />
        Open Stripe dashboard
      </Button>
      {error && (
        <p role="alert" className="max-w-xs text-right text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
