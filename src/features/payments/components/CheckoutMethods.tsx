"use client";

import { CreditCard, Plus } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { Badge, cn, SourceBadge } from "@/src/core/ui";
import type { SavedCardDto } from "../schemas/payment-method.schema";
import {
  cardBrandName,
  formatCardExpiry,
  isCardExpired,
} from "../utils/saved-card";
import { CardBrandMark } from "./CardBrandMark";

/** What the buyer chose to pay with: one of their saved cards, or a card typed for this payment. */
export type CheckoutMethod =
  { kind: "saved"; cardId: string } | { kind: "new" };

type Props = {
  cards: SavedCardDto[];
  selected: CheckoutMethod | null;
  onSelect: (method: CheckoutMethod) => void;
  /** While a payment is in flight nothing can be changed. */
  disabled?: boolean;
  manageCardsHref: string;
};

const ROW =
  "flex items-center gap-3 rounded-md border px-3.5 py-3 focus-within:ring-2 focus-within:ring-brand";

/**
 * "Payment method": the saved cards (an expired one is shown but cannot be picked), then "Pay with
 * a new card" (used for this payment only, never saved). One radio group, so the arrow keys move
 * between the options. "Save a card for later" is in the design but needs Stripe's add-card form
 * inside this page: it stays here switched off, marked Static, until it is wired.
 */
export function CheckoutMethods({
  cards,
  selected,
  onSelect,
  disabled = false,
  manageCardsHref,
}: Props) {
  const headingId = useId();

  return (
    <div role="radiogroup" aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={headingId} className="font-semibold">
          Payment method
        </p>
        <Link
          href={manageCardsHref}
          className="text-sm font-semibold text-brand hover:underline"
        >
          Manage cards
        </Link>
      </div>

      {cards.map((card) => {
        const expired = isCardExpired(card.expMonth, card.expYear);
        const isSelected =
          selected?.kind === "saved" && selected.cardId === card.id;
        const name = cardBrandName(card.brand);
        return (
          <label
            key={card.id}
            className={cn(
              ROW,
              isSelected ? "border-brand bg-brand-soft" : "border-line",
              expired && "bg-surface-subtle opacity-70",
            )}
          >
            <input
              type="radio"
              name="checkout-method"
              className="size-4"
              checked={isSelected}
              disabled={disabled || expired}
              onChange={() => onSelect({ kind: "saved", cardId: card.id })}
            />
            <CardBrandMark brand={card.brand} />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2 font-semibold">
                <span className="sr-only">
                  {name} card ending in {card.last4}
                </span>
                <span aria-hidden="true" className="tabular-nums tracking-wide">
                  •••• {card.last4}
                </span>
                {expired && <Badge tone="danger">Expired</Badge>}
              </span>
              <span className="block text-sm text-muted">
                Expires {formatCardExpiry(card.expMonth, card.expYear)}
              </span>
            </span>
          </label>
        );
      })}

      <label
        className={cn(
          ROW,
          selected?.kind === "new"
            ? "border-brand bg-brand-soft"
            : "border-line",
        )}
      >
        <input
          type="radio"
          name="checkout-method"
          className="size-4"
          checked={selected?.kind === "new"}
          disabled={disabled}
          onChange={() => onSelect({ kind: "new" })}
        />
        <CreditCard aria-hidden="true" className="size-5 text-muted" />
        <span>
          <span className="block font-semibold">Pay with a new card</span>
          <span className="block text-sm text-muted">
            Use a card for this payment only. It is not saved.
          </span>
        </span>
      </label>

      <div
        aria-disabled="true"
        className={cn(ROW, "border-dashed border-line opacity-70")}
      >
        <Plus aria-hidden="true" className="size-5 text-muted" />
        <span className="flex-1">
          <span className="block font-semibold">Save a card for later</span>
          <span className="block text-sm text-muted">
            Add a card to use next time. No money is taken.
          </span>
        </span>
        <SourceBadge source="static" />
      </div>
    </div>
  );
}
