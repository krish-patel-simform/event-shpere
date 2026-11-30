"use client";

import { Badge, Button, cn } from "@/src/core/ui";
import type { SavedCardDto } from "../schemas/payment-method.schema";
import {
  cardBrandName,
  formatCardExpiry,
  isCardExpired,
} from "../utils/saved-card";
import { CardBrandMark } from "./CardBrandMark";

type Props = {
  card: SavedCardDto;
  onRemove: (card: SavedCardDto) => void;
};

/**
 * One saved card: the brand logo, the masked number ("•••• •••• •••• 4242") with the expiry
 * under it, and a Remove button. An expired card is
 * dimmed with an Expired badge; it can still be removed. There is no default card: at checkout
 * the person picks the card they want.
 */
export function SavedCardRow({ card, onRemove }: Props) {
  const name = cardBrandName(card.brand);
  const expired = isCardExpired(card.expMonth, card.expYear);

  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-md border border-line px-3.5 py-3",
        expired ? "bg-surface-subtle" : "bg-surface",
      )}
    >
      <div
        className={cn(
          "flex min-w-0 items-center gap-3",
          expired && "opacity-60",
        )}
      >
        <CardBrandMark brand={card.brand} />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            {/* The logo carries the brand for the eye; screen readers get it as words. */}
            <span className="sr-only">
              {name} card ending in {card.last4}
            </span>
            <span aria-hidden="true" className="tabular-nums tracking-wide">
              •••• •••• •••• {card.last4}
            </span>
            {expired && <Badge tone="danger">Expired</Badge>}
          </p>
          <p className="text-sm text-muted">
            Expires {formatCardExpiry(card.expMonth, card.expYear)}
          </p>
        </div>
      </div>
      <Button
        variant="secondary"
        onClick={() => onRemove(card)}
        aria-label={`Remove ${name} ending ${card.last4}`}
        className="ml-auto border-danger/40 px-3 py-1.5 text-danger hover:bg-danger-soft"
      >
        Remove
      </Button>
    </li>
  );
}
