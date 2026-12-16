import Link from "next/link";
import {
  Alert,
  Badge,
  Button,
  buttonStyles,
  Card,
  Timeline,
  type TimelineItem,
} from "@/src/core/ui";
import {
  AGENDA_ROUTES,
  agendaSessionHref,
  formatAgendaRange,
  type AgendaItemDto,
} from "@/src/features/agenda";
import { formatWeekdayDayMonth } from "../../utils/home-format";

/** What the badge next to a session says about the person's seat. A session that needs no seat has none. */
const SEAT_BADGES = {
  booked: { label: "Booked", tone: "success" },
  open: { label: "Seat needed", tone: "warning" },
  full: { label: "Full", tone: "danger" },
} as const;

function toTimelineItem(session: AgendaItemDto, now: string): TimelineItem {
  const badge = session.seat === "none" ? null : SEAT_BADGES[session.seat];
  const over = new Date(session.endsAt).getTime() <= new Date(now).getTime();
  const details = [
    session.hall ?? "Online",
    session.speakers.length > 0 ? session.speakers.join(", ") : null,
    session.eventTitle,
  ].filter(Boolean);

  return {
    // A filled dot for a session that is already over, an empty one for what is still to come.
    done: over,
    title: (
      <span className="flex flex-wrap items-start justify-between gap-2">
        <span>
          <span className="font-semibold">
            {formatAgendaRange(session.startsAt, session.endsAt)}
          </span>{" "}
          ·{" "}
          <Link
            href={agendaSessionHref(session.eventSlug, session.id)}
            className="font-semibold hover:underline"
          >
            {session.title}
          </Link>
        </span>
        {badge && <Badge tone={badge.tone}>{badge.label}</Badge>}
      </span>
    ),
    detail: details.join(" · "),
  };
}

type MyScheduleCardProps = {
  /** Today's sessions in time order (see todaysAgenda). */
  sessions: readonly AgendaItemDto[];
  /** ISO date-time "now": names the day and marks the sessions already over. */
  now: string;
  /** The first load is running: a skeleton shows instead of the timeline. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/** Today's sessions from the attendee's agenda, in time order (the first choice of each clash). */
export function MyScheduleCard({
  sessions,
  now,
  isLoading = false,
  error = null,
  onRetry,
}: MyScheduleCardProps) {
  return (
    <Card
      title="My schedule"
      description={`Today · ${formatWeekdayDayMonth(now)}`}
      fill
      // The empty state draws its own padding and centring; the other states use the card's.
      flush={!isLoading && !error && sessions.length === 0}
      action={
        <Link
          href={AGENDA_ROUTES.mine}
          className="text-sm font-semibold text-link"
        >
          Full schedule
        </Link>
      }
    >
      {isLoading ? (
        <div
          role="status"
          aria-label="Loading your schedule"
          className="h-40 animate-pulse rounded bg-surface-subtle motion-reduce:animate-none"
        />
      ) : error ? (
        <Alert tone="error" title="We couldn't load your schedule">
          {error}
          {onRetry && (
            <Button variant="secondary" onClick={onRetry} className="mt-3">
              Try again
            </Button>
          )}
        </Alert>
      ) : sessions.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-8 text-center">
          <p className="text-muted">Nothing planned for today.</p>
          <Link
            href={AGENDA_ROUTES.build}
            className={buttonStyles({ variant: "secondary" })}
          >
            Plan your agenda
          </Link>
        </div>
      ) : (
        <Timeline
          items={sessions.map((session) => toTimelineItem(session, now))}
        />
      )}
    </Card>
  );
}
