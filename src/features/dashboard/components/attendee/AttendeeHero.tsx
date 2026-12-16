import { formatEventDates } from "@/src/core/format/format-zoned";
import { Alert, Button } from "@/src/core/ui";
import { AGENDA_ROUTES } from "@/src/features/agenda";
import { publicEventHref } from "@/src/features/events";
import type { MyTicketDto } from "@/src/features/registrations";
import { eventDayProgress, isHappeningNow } from "../../utils/attendee-event";
import { plural } from "../../utils/home-format";
import { HomeHero } from "../HomeHero";

type AttendeeHeroProps = {
  /** The first name; null while it is not known (the greeting then has no name). */
  firstName: string | null;
  /** The event running now, else the next one (see currentOrNextTicket); null when there is none. */
  ticket: MyTicketDto | null;
  /** ISO date-time "now", for the countdown and for "happening now". */
  now: string;
  /** The first load is running: a skeleton shows instead of the banner. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/**
 * The navy banner on the attendee's home. It shows the event the person is at right now ("Happening
 * now", the day of the event, no countdown) or else the next one to come, with a countdown. With
 * neither it is a greeting and a link to browse events.
 */
export function AttendeeHero({
  firstName,
  ticket,
  now,
  isLoading = false,
  error = null,
  onRetry,
}: AttendeeHeroProps) {
  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading your next event"
        className="h-44 animate-pulse rounded-xl bg-surface-subtle motion-reduce:animate-none"
      />
    );
  }
  if (error) {
    return (
      <Alert tone="error" title="We couldn't load your events">
        {error}
        {onRetry && (
          <Button variant="secondary" onClick={onRetry} className="mt-3">
            Try again
          </Button>
        )}
      </Alert>
    );
  }

  const name = firstName ?? "there";

  if (!ticket) {
    return (
      <HomeHero
        eyebrow="Your next event"
        heading={`Hi ${name}, find your next event`}
        summary="You have no upcoming events yet."
        actions={[{ label: "Browse events", href: "/events", style: "solid" }]}
      />
    );
  }

  const { event, bookedSessionCount } = ticket;
  const live = isHappeningNow(event, now);
  const place = event.venueName
    ? [event.venueName, event.venueCity].filter(Boolean).join(", ")
    : "Online";
  const { day, total } = eventDayProgress(event, now);

  return (
    <HomeHero
      eyebrow={live ? "Happening now" : "Your next event"}
      heading={
        live
          ? `Hi ${name}, ${event.title} is on now`
          : `Hi ${name}, ${event.title} is coming up`
      }
      summary={
        <>
          {live && total > 1 && `Day ${day} of ${total} · `}
          {formatEventDates(event.startAt, event.endAt, event.timezone, {
            weekday: true,
          })}{" "}
          · {place} ·{" "}
          <strong className="text-panel-foreground">
            {plural(bookedSessionCount, "session")} booked
          </strong>
        </>
      }
      actions={[
        {
          label: "View event",
          href: publicEventHref(event.slug),
          style: "solid",
        },
        { label: "My schedule", href: AGENDA_ROUTES.mine, style: "outline" },
        { label: "Browse more events", href: "/events", style: "outline" },
      ]}
      // A running event has no countdown (the banner hides it once the start has passed).
      countdown={
        live
          ? undefined
          : {
              startsAt: event.startAt,
              now,
              label: "until your next event",
            }
      }
    />
  );
}
