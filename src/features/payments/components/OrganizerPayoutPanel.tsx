"use client";

import { Check, ExternalLink, RefreshCw, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Alert, Badge, Button, Card, DescriptionList } from "@/src/core/ui";
import { DisconnectPayoutDialog } from "./DisconnectPayoutDialog";
import { HowYouGetPaidCard } from "./OrganizerPayoutExtras";
import { ReplacePayoutDialog } from "./ReplacePayoutDialog";
import type { PayoutAccountDto } from "../schemas/stripe-payout-account.schema";
import type { OrganizerPayoutView } from "../types/organizer-payout-view";
import {
  canDisconnect,
  canReplace,
  ORGANIZER_PAYOUT_CONTENT,
  organizerPayoutStateOf,
  payoutReasonText,
  type OrganizerPayoutAction,
} from "../utils/organizer-payout-state";

type Props = {
  view: OrganizerPayoutView;
  /** A button was pressed. Nothing is wired yet (8a), so the container leaves it out. */
  onAction?: (action: OrganizerPayoutAction) => void;
  onRetry?: () => void;
  /** The action that is running: its button shows a spinner and every button is disabled. */
  pendingAction?: OrganizerPayoutAction | null;
  /** Switches every button off (the controls have no API behind them yet). */
  actionsDisabled?: boolean;
};

/** Yes / No with an icon, so the answer is not told by colour alone. */
function YesNo({ value }: { value: boolean }) {
  return value ? (
    <span className="inline-flex items-center gap-1.5 text-success">
      <Check aria-hidden="true" className="size-4" /> Yes
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-muted">
      <X aria-hidden="true" className="size-4" /> No
    </span>
  );
}

function PayoutSkeleton() {
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">Loading your payout account</span>
      <div className="h-44 animate-pulse rounded-lg border border-line bg-surface-subtle" />
      <div className="h-32 animate-pulse rounded-lg border border-line bg-surface-subtle" />
    </div>
  );
}

/**
 * The organizer's Payouts page for one state of the data. Presentation only: it is told what to
 * show and which buttons are busy, and it never fetches. The container decides where `view` comes
 * from (sample data now, the API in step 8b).
 */
export function OrganizerPayoutPanel({
  view,
  onAction,
  onRetry,
  pendingAction = null,
  actionsDisabled = false,
}: Props) {
  switch (view.kind) {
    case "loading":
      return <PayoutSkeleton />;

    case "error":
      return (
        <div className="space-y-3">
          <Alert tone="error" title="We could not load your payout account">
            Check your connection and try again. Nothing was changed.
          </Alert>
          <Button
            variant="secondary"
            onClick={onRetry}
            disabled={actionsDisabled}
          >
            Try again
          </Button>
        </div>
      );

    case "unverified":
      return (
        <Alert
          tone="info"
          title="Your organizer account is waiting for verification"
        >
          You can connect your Stripe account as soon as an admin has verified
          you. We will let you know by email.
        </Alert>
      );

    case "account":
      return (
        <AccountPanel
          account={view.account}
          onAction={onAction}
          pendingAction={pendingAction}
          actionsDisabled={actionsDisabled}
        />
      );
  }
}

function AccountPanel({
  account,
  onAction,
  pendingAction,
  actionsDisabled,
}: {
  account: PayoutAccountDto | null;
  onAction: Props["onAction"];
  pendingAction: OrganizerPayoutAction | null;
  actionsDisabled: boolean;
}) {
  const state = organizerPayoutStateOf(account);
  const content = ORGANIZER_PAYOUT_CONTENT[state];
  const reason =
    state === "restricted" || state === "not_ready"
      ? payoutReasonText(account?.disabledReason ?? null)
      : null;
  const busy = pendingAction !== null;
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const [confirmingReplace, setConfirmingReplace] = useState(false);

  const button = (
    spec: { action: OrganizerPayoutAction; label: string },
    variant: "primary" | "secondary",
  ): ReactNode => {
    const goesToStripe =
      spec.action === "connect" ||
      spec.action === "continue" ||
      spec.action === "fix" ||
      spec.action === "dashboard";
    return (
      <Button
        key={spec.action}
        variant={variant}
        isPending={pendingAction === spec.action}
        disabled={actionsDisabled || busy}
        onClick={() => onAction?.(spec.action)}
      >
        {spec.action === "refresh" ? (
          <RefreshCw aria-hidden="true" className="size-4" />
        ) : null}
        {spec.label}
        {goesToStripe ? (
          <ExternalLink aria-hidden="true" className="size-4" />
        ) : null}
      </Button>
    );
  };

  return (
    <div className="space-y-4">
      <Card
        title="Stripe payout account"
        action={<Badge tone={content.tone}>{content.label}</Badge>}
      >
        <div className="space-y-3">
          <p className="text-base font-semibold">{content.headline}</p>
          <p className="max-w-2xl text-muted">{content.body}</p>
          {reason && (
            <Alert tone={state === "restricted" ? "error" : "warning"}>
              {reason}
            </Alert>
          )}
          {(content.primary || content.secondary) && (
            <div className="flex flex-wrap gap-3 pt-1">
              {content.primary && button(content.primary, "primary")}
              {content.secondary && button(content.secondary, "secondary")}
            </div>
          )}
        </div>
      </Card>

      <Card
        title="What Stripe has on file"
        description="Read from Stripe each time this page refreshes. EventSphere keeps only these three answers and a masked account id."
      >
        <DescriptionList
          items={[
            {
              label: "Stripe account",
              value: account?.stripeAccountId ?? "Not connected yet",
            },
            {
              label: "Details submitted",
              value: <YesNo value={account?.detailsSubmitted ?? false} />,
            },
            {
              label: "Can receive money",
              value: <YesNo value={account?.transfersEnabled ?? false} />,
            },
            {
              label: "Payouts to your bank",
              value: <YesNo value={account?.payoutsEnabled ?? false} />,
            },
          ]}
        />
      </Card>

      <HowYouGetPaidCard />

      {canReplace(state) && account?.stripeAccountId && (
        <Card
          title="Use a different Stripe account"
          description="Close this Stripe account for good and set up a new one, for example for another bank or business. This cannot be undone."
        >
          <Button
            variant="secondary"
            isPending={pendingAction === "replace"}
            disabled={busy}
            onClick={() => setConfirmingReplace(true)}
          >
            Replace account
          </Button>
          <ReplacePayoutDialog
            open={confirmingReplace}
            onClose={() => setConfirmingReplace(false)}
            accountId={account.stripeAccountId}
            confirmDisabled={actionsDisabled || busy}
            onConfirm={() => {
              // Close first: the spinner shows on the card's button and an error shows on the
              // page, neither of which a modal would leave visible.
              setConfirmingReplace(false);
              onAction?.("replace");
            }}
          />
        </Card>
      )}

      {canDisconnect(state) && account?.stripeAccountId && (
        <Card
          title="Disconnect Stripe"
          description="Stop using this Stripe account on EventSphere. Paid events stop taking new payments until you connect again. Tickets already sold stay valid."
        >
          {/* Opens the confirmation even in the preview; only the confirm button waits for the API. */}
          <Button
            variant="danger"
            isPending={pendingAction === "disconnect"}
            disabled={busy}
            onClick={() => setConfirmingDisconnect(true)}
          >
            Disconnect Stripe
          </Button>
          <DisconnectPayoutDialog
            open={confirmingDisconnect}
            onClose={() => setConfirmingDisconnect(false)}
            accountId={account.stripeAccountId}
            confirmDisabled={actionsDisabled || busy}
            onConfirm={() => {
              setConfirmingDisconnect(false);
              onAction?.("disconnect");
            }}
          />
        </Card>
      )}
    </div>
  );
}
