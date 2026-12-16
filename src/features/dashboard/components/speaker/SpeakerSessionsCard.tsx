import Link from "next/link";
import { Alert, Badge, Button, Card, ListSkeleton } from "@/src/core/ui";
import {
  SESSION_ROUTES,
  sessionHref,
  type MySessionDto,
} from "@/src/features/sessions";
import {
  formatSessionTimes,
  formatSessionType,
  hasTimes,
  type TimedSession,
} from "../../utils/speaker-session";
import { DateTile } from "../DateTile";
import { EmptyState } from "../EmptyState";
import { ProgressBar } from "../ProgressBar";

/** A session counts as "almost full" from this share of its seats. */
const ALMOST_FULL = 0.9;

function Seats({ session }: { session: TimedSession }) {
  const { registered, capacity } = session.registrations;
  // An online session has no hall, so no seat limit: the count in words, no bar.
  if (capacity === null || capacity === 0) {
    return <span className="text-xs text-muted">{registered} registered</span>;
  }
  const almostFull = registered / capacity >= ALMOST_FULL;

  return (
    <div className="w-44">
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-muted">Seats</span>
        <span
          className={
            almostFull ? "font-semibold text-warning" : "font-semibold"
          }
        >
          {registered} / {capacity}
          {almostFull && " · almost full"}
        </span>
      </div>
      <ProgressBar
        value={Math.min(registered, capacity)}
        max={capacity}
        label={`Seats taken in ${session.title}`}
        tone={almostFull ? "warning" : "brand"}
      />
    </div>
  );
}

function SessionRow({ session, now }: { session: TimedSession; now: string }) {
  const live = new Date(session.startAt).getTime() <= new Date(now).getTime();
  const meta = [
    formatSessionTimes(session),
    session.hallName ?? "Online",
    formatSessionType(session.type),
    session.event.title,
  ].join(" · ");

  return (
    <li className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-4 last:border-b-0">
      <DateTile iso={session.startAt} timezone={session.event.timezone} />
      <div className="min-w-0 flex-1 basis-60">
        <Link
          href={sessionHref(session.id)}
          className="font-semibold hover:underline"
        >
          {session.title}
        </Link>
        <p className="text-sm text-muted">{meta}</p>
      </div>
      <Seats session={session} />
      <Badge tone={live ? "success" : "brand"}>
        {live ? "Live now" : "Scheduled"}
      </Badge>
    </li>
  );
}

type SpeakerSessionsCardProps = {
  sessions: readonly MySessionDto[];
  /** ISO date-time "now": a session that has started is marked Live now. */
  now: string;
  /** The first load is running: a skeleton shows instead of the rows. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/** The speaker's next sessions (scheduled, not over) with their seats; "View all" opens My sessions. */
export function SpeakerSessionsCard({
  sessions,
  now,
  isLoading = false,
  error = null,
  onRetry,
}: SpeakerSessionsCardProps) {
  const timed = sessions.filter(hasTimes);

  return (
    <Card
      title="Your upcoming sessions"
      flush
      action={
        <Link
          href={SESSION_ROUTES.list}
          className="text-sm font-semibold text-link"
        >
          View all
        </Link>
      }
    >
      {isLoading ? (
        <ListSkeleton
          label="Loading your sessions"
          rows={3}
          cells={["h-12 w-14", "h-5 flex-1", "h-5 w-1/6"]}
        />
      ) : error ? (
        <div className="p-5">
          <Alert tone="error" title="We couldn't load your sessions">
            {error}
            {onRetry && (
              <Button variant="secondary" onClick={onRetry} className="mt-3">
                Try again
              </Button>
            )}
          </Alert>
        </div>
      ) : timed.length === 0 ? (
        <EmptyState>No upcoming sessions.</EmptyState>
      ) : (
        <ul>
          {timed.map((session) => (
            <SessionRow key={session.id} session={session} now={now} />
          ))}
        </ul>
      )}
    </Card>
  );
}
