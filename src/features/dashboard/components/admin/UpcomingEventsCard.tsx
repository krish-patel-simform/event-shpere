import Link from "next/link";
import { formatCount } from "@/src/core/format/format-number";
import { formatEventDates, zonedParts } from "@/src/core/format/format-zoned";
import { Alert, Badge, Button, ListSkeleton } from "@/src/core/ui";
import { eventHref } from "@/src/features/events";
import type { UpcomingEventDto } from "../../schemas/admin-dashboard.schemas";
import { EmptyState } from "../EmptyState";
import { ProgressBar } from "../ProgressBar";

/** A bar turns amber from this share of the seats. */
const ALMOST_FULL = 0.9;

const STATUSES = {
  published: { label: "Published", tone: "success" },
  draft: { label: "Draft", tone: "neutral" },
} as const;

type UpcomingEventsCardProps = {
  events: readonly UpcomingEventDto[];
  viewAllHref: string;
  /** The first load is running: a skeleton shows instead of the rows. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/** The next few events by start date, whoever organizes them. */
export function UpcomingEventsCard({
  events,
  viewAllHref,
  isLoading = false,
  error = null,
  onRetry,
}: UpcomingEventsCardProps) {
  return (
    <section
      aria-labelledby="upcoming-events-title"
      className="overflow-hidden rounded-lg border border-line bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 id="upcoming-events-title" className="font-semibold">
            Upcoming events
          </h2>
          <p className="text-sm text-muted">
            Live now and coming up, by start date
          </p>
        </div>
        <Link href={viewAllHref} className="text-sm font-semibold text-link">
          View all events
        </Link>
      </div>

      {isLoading ? (
        <ListSkeleton
          label="Loading upcoming events"
          rows={3}
          cells={["h-10 w-14", "h-5 w-1/3", "h-5 w-1/6", "h-5 w-1/6"]}
        />
      ) : error ? (
        <div className="p-5">
          <Alert tone="error" title="We couldn't load the upcoming events">
            {error}
            {onRetry && (
              <Button variant="secondary" onClick={onRetry} className="mt-3">
                Try again
              </Button>
            )}
          </Alert>
        </div>
      ) : events.length === 0 ? (
        <EmptyState>No upcoming events.</EmptyState>
      ) : (
        // Wide table: it scrolls inside the card on phones, not the whole page.
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Event
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Starts
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Status
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Registrations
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
    </section>
  );
}

function EventRow({ event }: { event: UpcomingEventDto }) {
  const status = STATUSES[event.status];
  const start = zonedParts(event.startAt, event.timezone);

  return (
    <tr className="border-t border-line align-middle">
      <td className="px-4 py-3.5">
        <div className="flex items-center gap-3">
          {/* Decorative: the full date is written in the next column. */}
          <div
            aria-hidden="true"
            className="w-14 shrink-0 overflow-hidden rounded-md border border-line text-center"
          >
            <span className="block bg-surface-subtle py-0.5 text-[11px] font-bold uppercase text-danger">
              {start.month}
            </span>
            <b className="block pb-1 pt-0.5 text-xl">{start.day}</b>
          </div>
          <div className="min-w-0">
            <Link
              href={eventHref(event.id)}
              className="font-semibold hover:underline"
            >
              {event.title}
            </Link>
            <p className="text-muted">
              {event.organizer.name} ·{" "}
              {event.venue ? event.venue.city : "No venue yet"}
            </p>
          </div>
        </div>
      </td>
      <td className="whitespace-nowrap px-4 py-3.5">
        {formatEventDates(event.startAt, event.endAt, event.timezone)}
      </td>
      <td className="px-4 py-3.5">
        <Badge tone={status.tone}>{status.label}</Badge>
      </td>
      <td className="px-4 py-3.5">
        <Registrations event={event} />
      </td>
    </tr>
  );
}

function Registrations({ event }: { event: UpcomingEventDto }) {
  // A draft is not open for registration yet.
  if (event.status === "draft") {
    return <span className="text-muted">Not open</span>;
  }
  if (event.capacity === null) {
    return (
      <span>
        {formatCount(event.registered)} registered{" "}
        <span className="text-muted">· no limit</span>
      </span>
    );
  }
  const almostFull = event.registered / event.capacity >= ALMOST_FULL;

  return (
    <div className="min-w-36">
      <p className="mb-1 font-semibold">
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
