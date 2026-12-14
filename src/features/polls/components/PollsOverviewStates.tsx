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

const EMPTY_TEXT: Record<OverviewRole, string> = {
  organizer:
    "No session of your events has a poll yet. Open a session of a published event and use its Polls tab to create one.",
  admin:
    "No session on the platform has a poll yet. Sessions appear here once a speaker, an organizer or an admin creates a poll in one.",
  speaker:
    "Polls belong to a session. They appear here once a session you present is scheduled in a published event.",
};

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
      title={
        role === "speaker" ? "No events with sessions yet" : "No polls yet"
      }
      text={EMPTY_TEXT[role]}
      action={link}
      className="rounded-lg border border-line bg-surface"
    />
  );
}
