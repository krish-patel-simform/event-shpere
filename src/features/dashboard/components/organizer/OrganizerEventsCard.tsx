import Link from "next/link";
import { formatCount } from "@/src/core/format/format-number";
import { formatEventDates } from "@/src/core/format/format-zoned";
import {
  Alert,
  Badge,
  Button,
  buttonStyles,
  Card,
  cn,
  ListSkeleton,
} from "@/src/core/ui";
import { eventHref, EVENT_ROUTES } from "@/src/features/events";
import { formatMoney } from "@/src/features/payments";
import type {
  OrganizerEventStatus,
  OrganizerTopEventDto,
} from "../../schemas/organizer-dashboard.schemas";
import { EmptyState } from "../EmptyState";
import { ProgressBar } from "../ProgressBar";

const STATUSES: Record<
  OrganizerEventStatus,
  {
    label: string;
    tone: "success" | "neutral" | "danger" | "brand";
    action: string;
  }
> = {
  published: { label: "Published", tone: "success", action: "Manage" },
  draft: { label: "Draft", tone: "neutral", action: "Continue" },
  completed: { label: "Completed", tone: "brand", action: "View" },
  cancelled: { label: "Cancelled", tone: "danger", action: "View" },
};

/** A bar turns amber from this share of the seats. */
const ALMOST_FULL = 0.9;

/** What the Registrations column says, by what the event is. */
function RegistrationsCell({ event }: { event: OrganizerTopEventDto }) {
  // A draft is not open for registration; a cancelled event no longer takes any.
  if (event.status === "draft") {
    return <span className="text-muted">Not open yet</span>;
  }
  if (event.status === "cancelled") {
    return <span className="text-muted">Cancelled</span>;
  }
  // Over, or with no seat limit: the count in words (there is no seat bar to fill).
  if (event.status === "completed" || event.capacity === null) {
    return (
      <span>
        {formatCount(event.registered)} registered
        {event.status === "published" && (
          <span className="text-muted"> · no limit</span>
        )}
      </span>
    );
  }
  const almostFull = event.registered / event.capacity >= ALMOST_FULL;

  return (
    <div className="min-w-36">
      <p className="mb-1">
        {formatCount(event.registered)} / {formatCount(event.capacity)}
      </p>
      <ProgressBar
        value={Math.min(event.registered, event.capacity)}
        max={event.capacity}
        label={`Seats taken for ${event.title}`}
        tone={almostFull ? "warning" : "brand"}
      />
    </div>
  );
}

function EventRow({ event }: { event: OrganizerTopEventDto }) {
  const status = STATUSES[event.status];

  return (
    <tr className="border-t border-line align-middle">
      <td className="px-4 py-3">
        <p
          className={cn(
            "font-semibold",
            event.status === "cancelled" && "text-muted line-through",
          )}
        >
          {event.title}
        </p>
        <p className="text-muted">
          {formatEventDates(event.startAt, event.endAt, event.timezone)} ·{" "}
          {event.city ?? "No venue yet"} ·{" "}
          {event.ticketPrice === 0 ? "Free" : formatMoney(event.ticketPrice)}
        </p>
      </td>
      <td className="px-4 py-3">
        <Badge tone={status.tone}>{status.label}</Badge>
      </td>
      <td className="px-4 py-3">
        <RegistrationsCell event={event} />
      </td>
      <td className="px-4 py-3">{event.sessionCount}</td>
      <td className="px-4 py-3 text-right">
        <Link
          href={eventHref(event.id)}
          aria-label={`${status.action} ${event.title}`}
          className={buttonStyles({ variant: "secondary" })}
        >
          {status.action}
        </Link>
      </td>
    </tr>
  );
}

type OrganizerEventsCardProps = {
  events: readonly OrganizerTopEventDto[];
  /** The first load is running: a skeleton shows instead of the rows. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/**
 * The organizer's events with the most registrations (most first): status, seats taken and a link
 * to manage each.
 */
export function OrganizerEventsCard({
  events,
  isLoading = false,
  error = null,
  onRetry,
}: OrganizerEventsCardProps) {
  return (
    <Card
      title="My events"
      description="Most registrations first"
      flush
      action={
        <Link
          href={EVENT_ROUTES.list}
          className="text-sm font-semibold text-link"
        >
          View all
        </Link>
      }
    >
      {isLoading ? (
        <ListSkeleton
          label="Loading your events"
          rows={3}
          cells={["h-5 w-1/3", "h-5 w-1/6", "h-5 w-1/5", "h-5 w-1/12"]}
        />
      ) : error ? (
        <div className="p-5">
          <Alert tone="error" title="We couldn't load your events">
            {error}
            {onRetry && (
              <Button variant="secondary" onClick={onRetry} className="mt-3">
                Try again
              </Button>
            )}
          </Alert>
        </div>
      ) : events.length === 0 ? (
        <EmptyState>No events yet. Create your first event.</EmptyState>
      ) : (
        // Wide table: it scrolls inside the card on phones, not the whole page. `relative`, so the
        // sr-only header cell (position:absolute) stays inside this box instead of widening the page.
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Your events</caption>
            <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Event
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Status
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Registrations
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Sessions
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-right font-semibold"
                >
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <EventRow key={event.id} event={event} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
