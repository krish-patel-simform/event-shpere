import { Landmark } from "lucide-react";
import { Button, Card, SourceBadge } from "@/src/core/ui";

/** The "Recent payouts" card while Stripe has not answered yet. */
export function RecentPayoutsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading your payouts"
      className="h-32 animate-pulse rounded-lg bg-surface-subtle motion-reduce:animate-none"
    >
      <p className="sr-only">Loading your payouts…</p>
    </div>
  );
}

/**
 * The "Recent payouts" card when the payouts could not be read. Never an empty list: "No payouts
 * yet" would say nothing was sent when the truth is "we could not ask".
 */
export function RecentPayoutsUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <Card title="Recent payouts" action={<SourceBadge source="live" />}>
      <div className="flex flex-col items-center gap-2 px-2 py-4 text-center">
        <Landmark aria-hidden="true" className="size-6 text-muted" />
        <p className="font-semibold">We could not load your payouts</p>
        <p className="max-w-md text-muted">
          Your money is not affected. Stripe may be slow to answer.
        </p>
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </Card>
  );
}
