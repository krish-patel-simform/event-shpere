import { Landmark } from "lucide-react";
import { Button, Card, SourceBadge } from "@/src/core/ui";

/** The balance area while Stripe has not answered yet. */
export function BalanceLoading() {
  return (
    <div
      role="status"
      aria-label="Loading your balance"
      className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] motion-reduce:animate-none"
    >
      <div className="h-36 animate-pulse rounded-lg bg-surface-subtle" />
      <div className="h-36 animate-pulse rounded-lg bg-surface-subtle" />
      <p className="sr-only">Loading your balance…</p>
    </div>
  );
}

/**
 * The balance area when the balance could not be read. Never a zero: a zero would say "you have no
 * money" when the truth is "we could not ask". The sales below come from our own records and are
 * unaffected.
 * - `stripe`: our server is fine, Stripe did not answer.
 * - `server`: our own server failed.
 */
export function BalanceUnavailable({
  reason,
  onRetry,
}: {
  reason: "stripe" | "server";
  onRetry: () => void;
}) {
  return (
    <Card title="Where your money is" action={<SourceBadge source="live" />}>
      <div className="flex flex-col items-center gap-2 px-2 py-6 text-center">
        <Landmark aria-hidden="true" className="size-8 text-muted" />
        <p className="text-base font-semibold">
          {reason === "stripe"
            ? "Stripe is not answering"
            : "We could not load your balance"}
        </p>
        <p className="max-w-md text-muted">
          Your balance is not shown until we can read it, so it is not a zero.
          Your money is not affected, and the sales below come from our own
          records.
        </p>
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </Card>
  );
}
