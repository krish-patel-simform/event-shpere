import { Vote } from "lucide-react";
import Link from "next/link";
import { Alert, Button, buttonStyles, StateMessage } from "@/src/core/ui";
import type { OverviewRole } from "../types/polls-overview.types";

/** Grey blocks where the page will be, while the overview loads. */
export function OverviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading polls"
      className="animate-pulse space-y-4 motion-reduce:animate-none"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((tile) => (
          <div key={tile} className="h-24 rounded-lg bg-surface-subtle" />
        ))}
      </div>
      <div className="h-11 rounded-lg bg-surface-subtle" />
      <div className="h-56 rounded-lg bg-surface-subtle" />
    </div>
  );
}

export function OverviewError({ onRetry }: { onRetry?: () => void }) {
  return (
    <Alert tone="error" title="We could not load your polls">
      Nothing is lost. Check your connection and try again.
      {onRetry && (
        <Button variant="secondary" onClick={onRetry} className="mt-3">
          Try again
        </Button>
      )}
    </Alert>
  );
}

/** There is nothing to list at all (not "nothing matches the filters"). */
export function OverviewEmpty({
  role,
  action,
}: {
  role: OverviewRole;
  action?: { href: string; label: string };
}) {
  const link = action && (
    <Link href={action.href} className={buttonStyles({ variant: "secondary" })}>
      {action.label}
    </Link>
  );

  return (
    <StateMessage
      icon={Vote}
      title="No events with sessions yet"
      text={
        role === "organizer"
          ? "Polls belong to a session. Create an event with a session, then use its Polls tab."
          : "Polls belong to a session. They appear here once an organizer schedules one."
      }
      action={link}
      className="rounded-lg border border-line bg-surface"
    />
  );
}
