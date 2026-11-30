"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { Alert, Breadcrumb, Button, Card } from "@/src/core/ui";
import { paymentQueryKeys } from "../hooks/payment-cache";
import { useCompleteAddingCard } from "../hooks/useCompleteAddingCard";
import { useGetSavedCardList } from "../hooks/useGetSavedCardList";
import { useRemoveSavedCard } from "../hooks/useRemoveSavedCard";
import { useSetupReturn } from "../hooks/useSetupReturn";
import { useStartAddingCard } from "../hooks/useStartAddingCard";
import {
  MAX_SAVED_CARDS,
  type SavedCardDto,
} from "../schemas/payment-method.schema";
import { AddCardPanel } from "./AddCardPanel";
import { RemoveCardDialog } from "./RemoveCardDialog";
import { SavedCardRow } from "./SavedCardRow";

/**
 * "Saved cards": its own page for the cards a user keeps for checkout. The list comes from our
 * server (which asks Stripe), so it never shows more than brand, last four digits and expiry.
 * Adding opens Stripe's card form inline; removing asks first. A saved card is only charged when
 * the person confirms a payment. There is no default card. Needs a <Suspense> boundary above it:
 * it reads the address a bank's full-page 3-D Secure sends the person back with.
 */
export function SavedCards() {
  const queryClient = useQueryClient();
  const cards = useGetSavedCardList();
  const start = useStartAddingCard();
  const complete = useCompleteAddingCard();
  const remove = useRemoveSavedCard();
  const [adding, setAdding] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [cardToRemove, setCardToRemove] = useState<SavedCardDto | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const count = cards.data?.length ?? 0;
  const atLimit = count >= MAX_SAVED_CARDS;

  function reloadCards() {
    return queryClient.invalidateQueries({
      queryKey: paymentQueryKeys.savedCards,
    });
  }

  function handleAdd() {
    setNotice(null);
    setAdding(true);
    setClientSecret(null);
    start.reset();
    start.mutate(undefined, {
      onSuccess: (setup) => setClientSecret(setup.clientSecret),
      // The list may be out of date (a card added elsewhere): reload it.
      onError: () => reloadCards(),
    });
  }

  function closePanel() {
    setAdding(false);
    setClientSecret(null);
    start.reset();
  }

  /**
   * Stripe saved the card. The server now checks it is not a copy of a card already saved, and
   * the person hears the result. Every branch closes the panel (the setup is finished, it cannot
   * be retried) and reloads the list, which is the truth.
   */
  async function handleConfirmed(setupIntentId: string) {
    try {
      const { outcome } = await complete.mutateAsync(setupIntentId);
      setNotice({
        tone: "success",
        text:
          outcome === "renewed"
            ? "Card updated. The new expiry replaced the old one."
            : "Card saved.",
      });
    } catch (error) {
      setNotice(
        error instanceof ApiError && error.code === "CARD_ALREADY_SAVED"
          ? { tone: "info", text: "This card is already saved." }
          : {
              tone: "error",
              text: "We could not finish saving your card. Check your list below, then try again if it is missing.",
            },
      );
    } finally {
      closePanel();
      reloadCards();
    }
  }

  // Back from a bank's full-page 3-D Secure: this page was reloaded, so finish the save here.
  useSetupReturn(({ setupIntentId, status }) => {
    if (status === "succeeded") {
      void handleConfirmed(setupIntentId);
    } else if (status === "failed") {
      setNotice({
        tone: "error",
        text: "Your bank could not verify this card, so it was not saved. Try again or use another card.",
      });
    } else {
      setNotice({
        tone: "info",
        text: "Your bank is still checking this card. It will appear in your list once it is verified.",
      });
      reloadCards();
    }
  });

  function handleConfirmRemove(card: SavedCardDto) {
    remove.mutate(card.id, {
      onSuccess: () => {
        setCardToRemove(null);
        setNotice({ tone: "success", text: "Card removed." });
      },
    });
  }

  function closeRemoveDialog() {
    setCardToRemove(null);
    remove.reset();
  }

  const addButton = (
    <Button
      onClick={handleAdd}
      disabled={adding || cards.isPending || cards.isError || atLimit}
    >
      <Plus aria-hidden="true" className="size-4" />
      Add card
    </Button>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Breadcrumb
        items={[
          // "My payments" is not built yet (REG-7), so it is a label, not a link.
          { label: "My payments" },
          { label: "Saved cards" },
        ]}
      />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Saved cards</h1>
          <p className="mt-1 max-w-2xl text-muted">
            Cards you saved for faster checkout. Card numbers are stored by
            Stripe, not by EventSphere.
          </p>
        </div>
        {addButton}
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {atLimit && (
        <Alert tone="info">
          You have saved {MAX_SAVED_CARDS} cards, the most you can keep. Remove
          one to add another.
        </Alert>
      )}

      {adding && (
        <AddCardPanel
          clientSecret={clientSecret}
          errorMessage={start.isError ? start.error.message : undefined}
          onClose={closePanel}
          onConfirmed={handleConfirmed}
        />
      )}

      <Card
        title="Your cards"
        description={
          cards.isSuccess
            ? `${count} ${count === 1 ? "card" : "cards"}`
            : undefined
        }
      >
        {cards.isPending && <CardListSkeleton />}

        {cards.isError && (
          <Alert tone="error" title="We could not load your cards">
            <Button variant="secondary" onClick={() => cards.refetch()}>
              Try again
            </Button>
          </Alert>
        )}

        {cards.isSuccess && count === 0 && (
          <div className="space-y-3 py-6 text-center">
            <p className="font-semibold">No saved cards</p>
            <p className="text-sm text-muted">
              Save a card to pay faster next time.
            </p>
            {!adding && addButton}
          </div>
        )}

        {cards.isSuccess && count > 0 && (
          <ul className="space-y-3">
            {cards.data.map((card) => (
              <SavedCardRow
                key={card.id}
                card={card}
                onRemove={setCardToRemove}
              />
            ))}
          </ul>
        )}
      </Card>

      <p className="max-w-3xl text-sm text-muted">
        Removing a card does not change payments you already made. Expired cards
        cannot be used and can be removed.
      </p>

      <RemoveCardDialog
        card={cardToRemove}
        onClose={closeRemoveDialog}
        onConfirm={handleConfirmRemove}
        isPending={remove.isPending}
        errorMessage={remove.isError ? remove.error.message : undefined}
      />
    </div>
  );
}

/** Two grey rows while the first answer is on its way. */
function CardListSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading your cards">
      <ul className="space-y-3">
        {[0, 1].map((row) => (
          <li
            key={row}
            className="flex items-center gap-3 rounded-md border border-line px-3.5 py-3"
          >
            <div className="h-7 w-11 animate-pulse rounded bg-surface-subtle" />
            <div className="space-y-2">
              <div className="h-4 w-44 animate-pulse rounded bg-surface-subtle" />
              <div className="h-3 w-28 animate-pulse rounded bg-surface-subtle" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
