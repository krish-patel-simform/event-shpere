"use client";

import { useState } from "react";
import { Alert } from "@/src/core/ui";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { useDisconnectPayoutAccount } from "../hooks/useDisconnectPayoutAccount";
import { useGetMyPayoutAccount } from "../hooks/useGetMyPayoutAccount";
import { useOpenDashboardTab } from "../hooks/useOpenDashboardTab";
import { useReconnectPayoutAccount } from "../hooks/useReconnectPayoutAccount";
import { useReplacePayoutAccount } from "../hooks/useReplacePayoutAccount";
import { useStartPayoutOnboarding } from "../hooks/useStartPayoutOnboarding";
import { useStripeReturn } from "../hooks/useStripeReturn";
import { useSyncMyPayoutAccount } from "../hooks/useSyncMyPayoutAccount";
import type { OrganizerPayoutView } from "../types/organizer-payout-view";
import { goToStripe } from "../utils/go-to-stripe";
import type { OrganizerPayoutAction } from "../utils/organizer-payout-state";
import {
  LINK_REFUSED,
  payoutActionErrorText,
} from "../utils/payout-action-error";
import { OrganizerPayoutPanel } from "./OrganizerPayoutPanel";

/**
 * The organizer's Payout account page: reads the account, sends each button to its API call and
 * handles what Stripe's pages send the browser back with. OrganizerPayoutPanel draws one state;
 * this decides which one. Needs a <Suspense> boundary above it (the return handling reads the URL).
 */
export function OrganizerPayout() {
  const account = useGetMyPayoutAccount();
  const start = useStartPayoutOnboarding();
  const sync = useSyncMyPayoutAccount();
  const dashboard = useOpenDashboardTab();
  const disconnect = useDisconnectPayoutAccount();
  const reconnect = useReconnectPayoutAccount();
  const replace = useReplacePayoutAccount();

  const [pending, setPending] = useState<OrganizerPayoutAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { mutate: syncNow } = sync;
  const { linkExpired, returning } = useStripeReturn(() => syncNow());

  const fail = (error: ApiError) => {
    setPending(null);
    setActionError(payoutActionErrorText(error));
  };
  // Success of a link: the browser leaves for Stripe, so the buttons stay off until it does.
  const followLink = ({ url }: { url: string }) => {
    if (!goToStripe(url)) {
      setPending(null);
      setActionError(LINK_REFUSED);
    }
  };
  const settled = () => setPending(null);

  const run = (action: OrganizerPayoutAction) => {
    setActionError(null);
    setPending(action);
    const current = account.data;

    switch (action) {
      case "connect":
        // A disconnected account is connected again (same account); otherwise start onboarding.
        if (current?.disconnectedAt) {
          reconnect.mutate(undefined, { onError: fail, onSuccess: settled });
        } else {
          start.mutate(undefined, { onError: fail, onSuccess: followLink });
        }
        return;
      case "continue":
      case "fix":
        start.mutate(undefined, { onError: fail, onSuccess: followLink });
        return;
      case "refresh":
        sync.mutate(undefined, { onError: fail, onSuccess: settled });
        return;
      case "dashboard":
        // Opens in a new tab so this page stays open (the shared hook explains how). This page
        // stays, so its buttons come back on once the tab is showing.
        dashboard.open({
          onError: fail,
          onOpened: settled,
          onRefused: () => {
            setPending(null);
            setActionError(LINK_REFUSED);
          },
        });
        return;
      case "disconnect":
        disconnect.mutate(undefined, { onError: fail, onSuccess: settled });
        return;
      case "replace":
        replace.mutate(undefined, { onError: fail, onSuccess: followLink });
        return;
    }
  };

  // While Stripe is being read (just back from Stripe, or "Refresh status") the saved account is
  // out of date: show the skeleton, never the old state. `returning` covers the first render
  // after the return, before the sync has started.
  const syncing = sync.isPending || returning;
  const view: OrganizerPayoutView = syncing
    ? { kind: "loading" }
    : toView(account);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Payout account</h1>
        <p className="max-w-2xl text-muted">
          Ticket payments go straight to your Stripe account.
        </p>
      </header>

      {linkExpired && (
        <Alert tone="warning" title="Your setup link expired">
          Stripe setup links work once and for a short time. Use the button
          below to get a new one and carry on where you stopped.
        </Alert>
      )}
      {sync.isError && pending === null && (
        <Alert tone="error">{payoutActionErrorText(sync.error)}</Alert>
      )}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      <OrganizerPayoutPanel
        view={view}
        onAction={run}
        onRetry={() => void account.refetch()}
        pendingAction={pending}
      />
    </div>
  );
}

/** The query's state as a view of the page; a 403 "not verified" is an answer, not an error. */
function toView(
  query: ReturnType<typeof useGetMyPayoutAccount>,
): OrganizerPayoutView {
  if (query.isPending) return { kind: "loading" };
  if (query.isError) {
    return query.error.code === "ORGANIZER_NOT_VERIFIED"
      ? { kind: "unverified" }
      : { kind: "error" };
  }
  return { kind: "account", account: query.data };
}
