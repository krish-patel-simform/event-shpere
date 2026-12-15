import { Check, CircleAlert } from "lucide-react";
import Link from "next/link";
import {
  Alert,
  Badge,
  Button,
  buttonStyles,
  Card,
  ListSkeleton,
} from "@/src/core/ui";
import {
  eventHref,
  type PublishChecklistItemDto,
  type PublishReadinessDto,
} from "@/src/features/events";
import { EmptyState } from "../EmptyState";
import { ProgressBar } from "../ProgressBar";

function ChecklistItem({ item }: { item: PublishChecklistItemDto }) {
  return (
    <li className="flex items-start gap-3 border-b border-line py-2.5 text-sm last:border-b-0">
      {item.ok ? (
        <Check
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 rounded-full bg-success p-0.5 text-surface"
        />
      ) : (
        <CircleAlert
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 text-warning"
        />
      )}
      <div className="min-w-0 flex-1">
        <p>
          <span className="sr-only">{item.ok ? "Done: " : "Missing: "}</span>
          {item.title}
        </p>
        {/* A done item needs no explanation; one that is not done says what is missing. */}
        {!item.ok && <p className="text-xs text-muted">{item.description}</p>}
      </div>
      {!item.ok && item.action && (
        <Link
          href={item.action.href}
          className="font-semibold text-link hover:underline"
        >
          {item.action.label}
        </Link>
      )}
    </li>
  );
}

type PublishReadinessCardProps = {
  /** null = no draft is waiting; undefined until the first answer arrives. */
  readiness: PublishReadinessDto | null | undefined;
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/**
 * What the draft closest to launch still needs before it can be published: the same checklist the
 * Publish action enforces. Publishing itself happens on the event's page (it asks for the
 * registration window there), so once everything is done the button leads there.
 */
export function PublishReadinessCard({
  readiness,
  isLoading = false,
  error = null,
  onRetry,
}: PublishReadinessCardProps) {
  if (isLoading) {
    return (
      <Card title="Ready to publish?" flush>
        <ListSkeleton
          label="Loading the publish checklist"
          rows={4}
          cells={["size-5 rounded-full", "h-5 w-2/3"]}
        />
      </Card>
    );
  }
  if (error) {
    return (
      <Card title="Ready to publish?">
        <Alert tone="error" title="We couldn't load the checklist">
          {error}
          {onRetry && (
            <Button variant="secondary" onClick={onRetry} className="mt-3">
              Try again
            </Button>
          )}
        </Alert>
      </Card>
    );
  }
  if (!readiness) {
    return (
      <Card title="Ready to publish?" flush>
        <EmptyState>No drafts waiting to be published.</EmptyState>
      </Card>
    );
  }

  const done = readiness.items.filter((item) => item.ok).length;

  return (
    <Card
      title="Ready to publish?"
      description={
        <>
          {readiness.event.title} <Badge>Draft</Badge>
        </>
      }
      action={
        <span className="text-sm font-semibold">
          {done} / {readiness.items.length}
        </span>
      }
    >
      <ProgressBar
        value={done}
        max={readiness.items.length}
        label="Publishing checklist"
        tone="success"
      />
      <ul className="mb-3 mt-1">
        {readiness.items.map((item) => (
          <ChecklistItem key={item.key} item={item} />
        ))}
      </ul>
      {readiness.canPublish ? (
        <Link
          href={eventHref(readiness.event.id)}
          className={buttonStyles({ variant: "primary", fullWidth: true })}
        >
          Review and publish
        </Link>
      ) : (
        <>
          <Button fullWidth disabled>
            Publish event
          </Button>
          {readiness.summary && (
            <p className="mt-1.5 text-center text-xs text-muted">
              {readiness.summary}
            </p>
          )}
        </>
      )}
    </Card>
  );
}
