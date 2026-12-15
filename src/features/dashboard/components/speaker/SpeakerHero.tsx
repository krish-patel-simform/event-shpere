import { formatZonedDateTime, zoneLabel } from "@/src/core/format/format-zoned";
import { Alert, Button } from "@/src/core/ui";
import { AGENDA_ROUTES } from "@/src/features/agenda";
import { speakerSessionPollsHref } from "@/src/features/polls";
import { sessionHref, type MySessionDto } from "@/src/features/sessions";
import { formatFullDate } from "../../utils/home-format";
import { hasTimes } from "../../utils/speaker-session";
import { HomeHero } from "../HomeHero";
import { ProgressBar } from "../ProgressBar";

type SpeakerHeroProps = {
  /** The speaker's first name; null while it is not known (the greeting then has no name). */
  firstName: string | null;
  /** The speaker's soonest session that is not over, or null when they have none. */
  session: MySessionDto | null;
  /** ISO date-time "now", for the countdown and the date line. */
  now: string;
  /** The first load is running: a skeleton shows instead of the banner. */
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/**
 * The navy banner on the speaker's home: the next session, a countdown, its seats and the main
 * links. With no session coming up it is just a greeting.
 */
export function SpeakerHero({
  firstName,
  session,
  now,
  isLoading = false,
  error = null,
  onRetry,
}: SpeakerHeroProps) {
  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading your next session"
        className="h-44 animate-pulse rounded-xl bg-surface-subtle motion-reduce:animate-none"
      />
    );
  }
  if (error) {
    return (
      <Alert tone="error" title="We couldn't load your next session">
        {error}
        {onRetry && (
          <Button variant="secondary" onClick={onRetry} className="mt-3">
            Try again
          </Button>
        )}
      </Alert>
    );
  }

  const eyebrow = formatFullDate(now);
  const heading = firstName ? `Welcome back, ${firstName}` : "Welcome back";

  if (!session || !hasTimes(session)) {
    return (
      <HomeHero
        eyebrow={eyebrow}
        heading={heading}
        summary="You have no upcoming sessions."
        actions={[
          { label: "My sessions", href: "/speaker/sessions", style: "solid" },
          { label: "My schedule", href: AGENDA_ROUTES.mine, style: "outline" },
        ]}
      />
    );
  }

  const { timezone } = session.event;
  const live = new Date(session.startAt).getTime() <= new Date(now).getTime();
  const { registered, capacity } = session.registrations;

  return (
    <HomeHero
      eyebrow={eyebrow}
      heading={heading}
      summary={
        <>
          {live ? "Happening now: " : "Your next session is "}
          <strong className="text-panel-foreground">
            {session.title}
          </strong> · {formatZonedDateTime(session.startAt, timezone)}{" "}
          {zoneLabel(timezone)} · {session.hallName ?? "Online"}
        </>
      }
      actions={[
        {
          label: "View session",
          href: sessionHref(session.id),
          style: "solid",
        },
        {
          label: "Prepare polls",
          href: speakerSessionPollsHref(session.id),
          style: "outline",
        },
        { label: "My schedule", href: AGENDA_ROUTES.mine, style: "outline" },
      ]}
      countdown={{
        startsAt: session.startAt,
        now,
        label: "until your next session",
      }}
      aside={
        // An online session has no hall, so no seat limit: nothing to fill.
        capacity !== null && capacity > 0 ? (
          <div className="w-56">
            <p className="mb-1.5 flex justify-between text-xs">
              <span className="text-panel-muted">Seats filled</span>
              <span className="font-semibold">
                {registered} / {capacity}
              </span>
            </p>
            <ProgressBar
              onPanel
              value={Math.min(registered, capacity)}
              max={capacity}
              label={`Seats taken in ${session.title}`}
            />
          </div>
        ) : undefined
      }
    />
  );
}
