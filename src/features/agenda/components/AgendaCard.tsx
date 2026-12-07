import { MapPin, TriangleAlert, User, X } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, cn } from "@/src/core/ui";
import type { AgendaSession } from "../types/agenda.types";
import {
  durationMinutes,
  formatClock,
  formatDuration,
  formatRange,
} from "../utils/agenda-time";

/** What the agenda lets the person do with a card, and why something is not allowed. */
export type CardActions = {
  /** The person is registered for the event: only then can a seat be booked. */
  registered: boolean;
  /** Nothing can change (the event is over, or the device is offline). */
  readOnly?: boolean;
  /** Why the seat cannot be booked (an overlap with a booked seat); disables the button. */
  seatBlockedReason?: (session: AgendaSession) => string | undefined;
  /** The title of the session this one now overlaps (shown with a time change). */
  overlapsWith?: (session: AgendaSession) => string | undefined;
  onRemove?: (id: string) => void;
  onBookSeat?: (id: string) => void;
};

type AgendaCardProps = {
  session: AgendaSession;
  /** Inside a clash: 1 is the first choice, anything else is a backup. */
  rank?: number;
  actions: CardActions;
  /** The drag handle (see `ClashGroup`), shown at the left edge. */
  grip?: ReactNode;
  onMakeFirstChoice?: (id: string) => void;
};

function seatBadge(session: AgendaSession): ReactNode {
  if (session.cancelled) return <Badge tone="danger">Cancelled</Badge>;
  if (session.attended) return <Badge tone="success">Attended</Badge>;
  switch (session.seat) {
    case "booked":
      return <Badge tone="success">Seat booked</Badge>;
    case "open":
      return <Badge>Seat not booked</Badge>;
    case "full":
      return <Badge tone="danger">Full</Badge>;
    case "none":
      return <Badge>No seat needed</Badge>;
  }
}

/** The border colour on the left says the state at a glance; the badges say it in words. */
function edge(session: AgendaSession): string {
  if (session.cancelled) return "border-l-danger";
  if (session.previous) return "border-l-warning";
  if (session.seat === "booked") return "border-l-success";
  return "border-l-brand";
}

/**
 * One session of the agenda: format and seat badges, the title, who and where, and the actions
 * that make sense for it (book a seat, make it the first choice, remove). Every state is written
 * in words as well as coloured.
 */
export function AgendaCard({
  session,
  rank,
  actions,
  grip,
  onMakeFirstChoice,
}: AgendaCardProps) {
  const { registered, readOnly = false, onRemove, onBookSeat } = actions;
  const seatBlockedReason = actions.seatBlockedReason?.(session);
  const overlapsWith = actions.overlapsWith?.(session);
  const needsSeat = session.seat === "open" && !session.cancelled;
  const blockedId = `${session.id}-seat-blocked`;

  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-lg border border-l-4 border-line bg-surface p-3.5",
        edge(session),
        session.cancelled && "bg-surface-subtle",
        !grip && "pl-4",
      )}
    >
      {grip}

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {rank !== undefined && (
            <Badge tone={rank === 1 ? "brand" : "neutral"}>
              {rank === 1 ? "1st choice" : "Backup"}
            </Badge>
          )}
          <Badge>{session.format}</Badge>
          {seatBadge(session)}
        </div>

        <p
          className={cn(
            "font-semibold leading-snug",
            session.cancelled && "text-muted line-through",
          )}
        >
          {session.href && !session.cancelled ? (
            <a href={session.href} className="text-link hover:underline">
              {session.title}
            </a>
          ) : (
            session.title
          )}
        </p>

        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          {session.speakers.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <User aria-hidden="true" className="size-4" />
              {session.speakers.join(", ")}
            </span>
          )}
          {session.hall && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin aria-hidden="true" className="size-4" />
              {session.hall}
            </span>
          )}
        </p>

        {session.previous && !session.cancelled && (
          <p className="flex items-start gap-1.5 text-sm font-medium text-warning">
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <span>
              Time changed. Was{" "}
              {formatRange(session.previous.startsAt, session.previous.endsAt)}.
              {overlapsWith ? ` It now overlaps ${overlapsWith}.` : ""}
            </span>
          </p>
        )}
        {session.cancelled && (
          <p className="text-sm text-danger">
            Cancelled by the organiser. It is left out of your calendar export.
          </p>
        )}
        {session.seat === "full" && !session.cancelled && (
          <p className="text-sm text-danger">
            This session needs a seat and all {session.capacity ?? ""} are
            taken. It stays in your agenda as a plan only.
          </p>
        )}
        {needsSeat && !registered && (
          <p className="text-sm text-muted">
            Register for the event to book a seat.
          </p>
        )}
        {needsSeat && seatBlockedReason && (
          <p id={blockedId} className="text-sm text-warning">
            {seatBlockedReason}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {needsSeat && registered && onBookSeat && (
          <Button
            variant="secondary"
            className="px-3 py-1.5"
            disabled={readOnly || Boolean(seatBlockedReason)}
            aria-describedby={seatBlockedReason ? blockedId : undefined}
            onClick={() => onBookSeat(session.id)}
          >
            Book seat
          </Button>
        )}
        {rank !== undefined && rank > 1 && onMakeFirstChoice && (
          <Button
            variant="secondary"
            className="px-3 py-1.5"
            disabled={readOnly}
            onClick={() => onMakeFirstChoice(session.id)}
          >
            Make first choice
          </Button>
        )}
        {onRemove && (
          <button
            type="button"
            disabled={readOnly}
            aria-label={`Remove ${session.title} from my agenda`}
            onClick={() => onRemove(session.id)}
            className="flex size-8 items-center justify-center rounded text-muted hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        )}
      </div>
    </div>
  );
}

/** The time column to the left of a card: start, end and how long. */
export function AgendaTime({ session }: { session: AgendaSession }) {
  return (
    <div className="w-16 shrink-0 pt-3.5 text-right text-sm tabular-nums leading-tight">
      <p className="font-semibold">
        <time dateTime={session.startsAt}>{formatClock(session.startsAt)}</time>
      </p>
      <p className="text-muted">
        <time dateTime={session.endsAt}>{formatClock(session.endsAt)}</time>
      </p>
      <p className="mt-1 text-xs text-muted">
        {formatDuration(durationMinutes(session.startsAt, session.endsAt))}
      </p>
    </div>
  );
}
