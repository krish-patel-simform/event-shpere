import { CalendarCheck, CalendarX, Lock, SearchX, WifiOff } from "lucide-react";
import Link from "next/link";
import { Alert, Button, buttonStyles, StateMessage } from "@/src/core/ui";

/** Grey blocks where the agenda will be, while it loads. */
export function AgendaSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading your agenda"
      className="animate-pulse space-y-4 motion-reduce:animate-none"
    >
      <div className="h-20 rounded-lg bg-surface-subtle" />
      <div className="h-11 rounded-lg bg-surface-subtle" />
      <div className="h-28 rounded-lg bg-surface-subtle" />
      <div className="h-28 rounded-lg bg-surface-subtle" />
    </div>
  );
}

export function AgendaError({ onRetry }: { onRetry?: () => void }) {
  return (
    <Alert tone="error" title="We could not load your agenda">
      Nothing is lost. Check your connection and try again.
      {onRetry && (
        <Button variant="secondary" onClick={onRetry} className="mt-3">
          Try again
        </Button>
      )}
    </Alert>
  );
}

/** Signed out: the programme can be browsed, a plan needs an account. */
export function AgendaGuest({
  signInHref,
  signUpHref,
}: {
  signInHref: string;
  signUpHref: string;
}) {
  return (
    <StateMessage
      icon={Lock}
      title="Sign in to build your agenda"
      text="You can browse the programme without an account. Sign in to save sessions and plan your days."
      className="rounded-lg border border-line bg-surface"
      action={
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          <Link href={signInHref} className={buttonStyles()}>
            Sign in
          </Link>
          <Link
            href={signUpHref}
            className={buttonStyles({ variant: "secondary" })}
          >
            Create account
          </Link>
        </div>
      }
    />
  );
}

/** Nothing planned for the event yet. */
export function AgendaEmpty({ buildHref }: { buildHref: string }) {
  return (
    <StateMessage
      icon={CalendarCheck}
      title="Your agenda is empty"
      text="Add sessions from the programme to plan your days. Adding a session does not book a seat."
      className="rounded-lg border border-line bg-surface"
      action={
        <Link href={buildHref} className={`${buttonStyles()} mt-2`}>
          Add sessions
        </Link>
      }
    />
  );
}

/** A day with nothing planned, while the programme has sessions that day. */
export function AgendaEmptyDay({
  dayLabel,
  available,
  buildHref,
}: {
  dayLabel: string;
  /** How many sessions the programme holds that day. */
  available: number;
  buildHref: string;
}) {
  return (
    <StateMessage
      icon={CalendarX}
      title={`Nothing planned for ${dayLabel}`}
      text={
        available === 0
          ? "There are no sessions this day."
          : `${available} ${available === 1 ? "session is" : "sessions are"} scheduled this day. Add the ones you want to attend.`
      }
      className="rounded-lg border border-line bg-surface"
      action={
        available > 0 ? (
          <Link
            href={buildHref}
            className={`${buttonStyles({ variant: "secondary" })} mt-2`}
          >
            Add sessions for this day
          </Link>
        ) : undefined
      }
    />
  );
}

/** The person is registered for no event, so there is no programme to plan from. */
export function AgendaNoEvents({ browseHref }: { browseHref: string }) {
  return (
    <StateMessage
      icon={SearchX}
      title="Nothing to plan yet"
      text="You can only add sessions from events you are registered for. Register for an event and its sessions appear here."
      className="rounded-lg border border-line bg-surface"
      action={
        <Link href={browseHref} className={`${buttonStyles()} mt-2`}>
          Browse events
        </Link>
      }
    />
  );
}

export function OfflineBanner({ savedAt }: { savedAt: string }) {
  return (
    <Alert tone="warning" title="You are offline">
      <span className="inline-flex items-start gap-1.5">
        <WifiOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Showing your agenda saved at {savedAt}. Adding, removing and reordering
        are paused until you are back online.
      </span>
    </Alert>
  );
}

export function EndedBanner() {
  return (
    <Alert tone="info" title="This event has ended">
      Your agenda is kept for reference. Sessions can no longer be added,
      removed or reordered.
    </Alert>
  );
}

/** Signed in but not registered: a plan is possible, a seat is not. */
export function NotRegisteredBanner({
  registerHref,
}: {
  registerHref: string;
}) {
  return (
    <Alert tone="info" title="You can plan now and register later">
      Seats can only be booked once you are registered for the event.
      <Link
        href={registerHref}
        className={`${buttonStyles({ variant: "secondary" })} mt-3`}
      >
        Register
      </Link>
    </Alert>
  );
}
