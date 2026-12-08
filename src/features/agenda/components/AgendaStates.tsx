import { CalendarCheck, CalendarX, SearchX, WifiOff } from "lucide-react";
import Link from "next/link";
import {
  Alert,
  Button,
  buttonStyles,
  Spinner,
  StateMessage,
} from "@/src/core/ui";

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

/** A day with nothing planned. */
export function AgendaEmptyDay({
  dayLabel,
  buildHref,
}: {
  dayLabel: string;
  buildHref: string;
}) {
  return (
    <StateMessage
      icon={CalendarX}
      title={`Nothing planned for ${dayLabel}`}
      text="Add the sessions you want to attend on this day."
      className="rounded-lg border border-line bg-surface"
      action={
        <Link
          href={buildHref}
          className={`${buttonStyles({ variant: "secondary" })} mt-2`}
        >
          Add sessions
        </Link>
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
      text="You can only plan sessions of events you are registered for, and only after you book a seat in them. Register for an event and its sessions appear here."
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

/** Events of the shown day that are over: their sessions are kept for reference only. */
export function EndedBanner({ eventTitles }: { eventTitles: string[] }) {
  return (
    <Alert
      tone="info"
      title={
        eventTitles.length === 1
          ? "This event has ended"
          : "These events have ended"
      }
    >
      {eventTitles.join(", ")}: the sessions are kept for reference. They can no
      longer be added, removed or reordered.
    </Alert>
  );
}

/** Shown while a change goes to the server (and the agenda is read again). */
export function SavingNotice() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2 text-sm font-medium"
    >
      <Spinner />
      Saving your change…
    </div>
  );
}

/**
 * Sessions of the agenda the person holds no seat in (the seat was cancelled): they stay visible.
 * Ranking and moving need a seat; removing does not, so the banner says both ways out.
 */
export function NoSeatBanner({ sessionTitles }: { sessionTitles: string[] }) {
  return (
    <Alert tone="info" title="No seat in these sessions">
      You hold no seat in {sessionTitles.join(", ")}. Book a seat to rank them,
      or remove them from your agenda.
    </Alert>
  );
}
