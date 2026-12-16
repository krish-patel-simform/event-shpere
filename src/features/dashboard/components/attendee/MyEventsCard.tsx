import Link from "next/link";
import { formatEventDates, zoneLabel } from "@/src/core/format/format-zoned";
import {
  Alert,
  Badge,
  Button,
  buttonStyles,
  Card,
  cn,
  ListSkeleton,
} from "@/src/core/ui";
import { publicEventHref } from "@/src/features/events";
import { formatMoney } from "@/src/features/payments";
import type { MyTicketDto } from "@/src/features/registrations";
import { isHappeningNow } from "../../utils/attendee-event";
import { plural } from "../../utils/home-format";
import { DateTile } from "../DateTile";
import { EmptyState } from "../EmptyState";

function EventRow({ ticket, now }: { ticket: MyTicketDto; now: string }) {
  const { event, registration, bookedSessionCount } = ticket;
  const isCancelled = event.status === "cancelled";
  const live = !isCancelled && isHappeningNow(event, now);
  const href = publicEventHref(event.slug);
  const price =
    registration.amount === 0 ? "Free" : formatMoney(registration.amount);

  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-4 border-b border-line px-5 py-4 last:border-b-0",
        isCancelled && "bg-danger-soft",
      )}
    >
      <DateTile
        iso={event.startAt}
        timezone={event.timezone}
        muted={isCancelled}
      />
      <div className="min-w-0 flex-1 basis-60">
        {isCancelled ? (
          <>
            <p className="font-semibold text-muted line-through">
              {event.title}
            </p>
            <p className="text-sm text-danger">
              Cancelled by the organizer. Your registration and bookings were
              cancelled.
            </p>
          </>
        ) : (
          <>
            <Link href={href} className="font-semibold hover:underline">
              {event.title}
            </Link>
            <p className="text-sm text-muted">
              {formatEventDates(event.startAt, event.endAt, event.timezone)}{" "}
              {zoneLabel(event.timezone)} · {event.venueCity ?? "Online"} ·{" "}
              {price} · {plural(bookedSessionCount, "session")} booked
            </p>
          </>
        )}
      </div>
      {isCancelled ? (
        <Badge tone="danger">Event cancelled</Badge>
      ) : (
        <>
          <Badge tone="success">{live ? "Happening now" : "Registered"}</Badge>
          <Link
            href={href}
            aria-label={`Manage ${event.title}`}
            className={buttonStyles({ variant: "secondary" })}
          >
            Manage
          </Link>
        </>
      )}
    </li>
  );
}

type MyEventsCardProps = {
  /** Already narrowed to the ones to list (see eventsToList). */
  tickets: readonly MyTicketDto[];
  /** ISO date-time "now": an event that has started is marked Happening now. */
  now: string;
  /** The first load is running: a skeleton shows instead of the rows. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/** The events the attendee registered for, soonest first, with cancelled ones marked. */
export function MyEventsCard({
  tickets,
  now,
  isLoading = false,
  error = null,
  onRetry,
}: MyEventsCardProps) {
  return (
    <Card
      title="My events"
      flush
      fill
      action={
        <Link href="/events" className="text-sm font-semibold text-link">
          Browse events
        </Link>
      }
    >
      {isLoading ? (
        <ListSkeleton
          label="Loading your events"
          rows={3}
          cells={["h-12 w-14", "h-5 flex-1", "h-5 w-1/6"]}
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
      ) : tickets.length === 0 ? (
        <EmptyState>No upcoming events. Browse events to register.</EmptyState>
      ) : (
        <ul>
          {tickets.map((ticket) => (
            <EventRow key={ticket.registration.id} ticket={ticket} now={now} />
          ))}
        </ul>
      )}
    </Card>
  );
}
