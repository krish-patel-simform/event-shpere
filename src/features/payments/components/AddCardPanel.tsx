"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import type { SetupIntentResult } from "@stripe/stripe-js";
import { Lock, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Alert, Button, Spinner } from "@/src/core/ui";
import {
  buildStripeAppearance,
  PAYMENT_ELEMENT_OPTIONS,
} from "../utils/stripe-appearance";
import { getStripe } from "../utils/stripe-js";

type Props = {
  /** The one-time key from the server; null while it is being fetched or if that failed. */
  clientSecret: string | null;
  /** The server could not start the setup (limit reached, Stripe down): shown in the panel. */
  errorMessage?: string;
  onClose: () => void;
  /**
   * Stripe confirmed the card. The page tells the server (which catches a card saved twice),
   * shows the outcome, reloads the list and closes the panel. The form keeps its button busy
   * until this finishes.
   */
  onConfirmed: (setupIntentId: string) => Promise<void>;
};

const GENERIC_ERROR = "We could not save this card. Please try again.";
const CONSENT =
  "By saving your card you allow EventSphere to charge it for payments you confirm. Your card is stored by Stripe and you can remove it at any time.";

/**
 * "Add a card", open inline above the list (not a dialog). Stripe's card form (the Payment Element)
 * sits inside it: the number is typed into Stripe's own iframe and goes straight to Stripe, we
 * never see it. While the server prepares the SetupIntent the panel says so; a fresh `clientSecret`
 * means a fresh form, so the form is keyed by it.
 */
export function AddCardPanel({
  clientSecret,
  errorMessage,
  onClose,
  onConfirmed,
}: Props) {
  // Read once per form, when it opens: the colours of the theme that is on screen.
  const appearance = useMemo(
    () => (clientSecret ? buildStripeAppearance() : undefined),
    [clientSecret],
  );

  return (
    <section
      aria-labelledby="add-card-title"
      className="space-y-3.5 rounded-lg border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="add-card-title" className="font-semibold">
          Add a card
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-muted hover:bg-surface-subtle hover:text-foreground"
        >
          <X aria-hidden="true" className="size-[18px]" />
        </button>
      </div>

      {clientSecret ? (
        <Elements
          key={clientSecret}
          stripe={getStripe()}
          options={{ clientSecret, appearance }}
        >
          <AddCardForm onClose={onClose} onConfirmed={onConfirmed} />
        </Elements>
      ) : (
        <>
          {errorMessage ? (
            <Alert tone="error">{errorMessage}</Alert>
          ) : (
            <p
              role="status"
              className="flex items-center gap-2 rounded-md border border-dashed border-line px-4 py-8 text-sm text-muted"
            >
              <Spinner /> Preparing the secure form…
            </p>
          )}
          <p className="text-xs text-muted">{CONSENT}</p>
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" disabled>
              <Lock aria-hidden="true" className="size-4" />
              Save card
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

function AddCardForm({
  onClose,
  onConfirmed,
}: {
  onClose: () => void;
  onConfirmed: (setupIntentId: string) => Promise<void>;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Stripe.js is still loading, or a click is already being processed.
    if (!stripe || !elements || pending) return;

    setPending(true);
    setError(null);
    let result: SetupIntentResult;
    try {
      result = await stripe.confirmSetup({
        elements,
        // Only used if the card's bank sends the person to its own page: they come back here.
        confirmParams: { return_url: `${window.location.origin}${pathname}` },
        redirect: "if_required",
      });
    } catch {
      // Stripe.js normally answers with `result.error`; it only throws when something is broken
      // (the library failed, the form was torn down). Without this the button would spin for good
      // and Cancel would stay disabled. Trying again is safe: a card saved twice is caught by the
      // server (CARD_ALREADY_SAVED).
      setError(GENERIC_ERROR);
      setPending(false);
      return;
    }

    if (result.error) {
      // A card or validation message is written for the person; anything else stays generic.
      const personal =
        result.error.type === "card_error" ||
        result.error.type === "validation_error";
      setError(
        personal && result.error.message ? result.error.message : GENERIC_ERROR,
      );
      setPending(false);
      return;
    }
    // The card is saved at Stripe. The page takes it from here and closes this panel.
    await onConfirmed(result.setupIntent.id);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
      <PaymentElement options={PAYMENT_ELEMENT_OPTIONS} />
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-xs text-muted">{CONSENT}</p>
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button
          type="button"
          variant="secondary"
          onClick={onClose}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" isPending={pending} disabled={!stripe}>
          {!pending && <Lock aria-hidden="true" className="size-4" />}
          {pending ? "Saving card…" : "Save card"}
        </Button>
      </div>
    </form>
  );
}
