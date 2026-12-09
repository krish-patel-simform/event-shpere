"use client";

import {
  CalendarDays,
  CircleAlert,
  CircleCheck,
  Clock,
  MapPin,
  RotateCcw,
  ScanLine,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, cn, Spinner } from "@/src/core/ui";
import type { CheckInEntry } from "../hooks/useCheckInQueue";
import {
  checkInResult,
  type CheckInOutcome,
  type CheckInResult,
  type CheckInResultTone,
} from "../utils/check-in-result";

const TONES: Record<CheckInResultTone, { box: string; icon: LucideIcon }> = {
  success: {
    box: "border-success/30 bg-success-soft text-success",
    icon: CircleCheck,
  },
  warning: {
    box: "border-warning/40 bg-warning-soft text-warning",
    icon: TriangleAlert,
  },
  danger: {
    box: "border-danger/40 bg-danger-soft text-danger",
    icon: CircleAlert,
  },
};

/** An entry whose answer is in. */
type AnsweredEntry = CheckInEntry & {
  state: "done";
  outcome: CheckInOutcome;
};

function isAnswered(entry: CheckInEntry): entry is AnsweredEntry {
  return entry.state === "done" && entry.outcome !== null;
}

export type CheckInStatusProps = {
  /** Every entry of the door, newest first (the queue's order). */
  entries: CheckInEntry[];
  /** The event's zone, for the time of a check-in. */
  timezone: string;
  /** Where "check them in at the event door first" links to (session door only). */
  eventDoorHref?: string;
  onRetry: (id: number) => void;
  /** Stable (the queue's): a re-render must not restart an earlier row's auto-close timer. */
  onDismiss: (id: number) => void;
  /** After a × was pressed: give the focus back to the code box. */
  onClosed: () => void;
};

/**
 * The door's answers, kept apart from the form so the person typing or scanning can see the
 * result without looking down the page:
 * 1. BEING CHECKED: the codes still waiting or on their way, in the order they go out.
 * 2. THE LATEST ANSWER: one big card for the newest answer, green, amber or red. It stays until a
 *    newer answer takes its place (it never closes on a timer while it is the one to read).
 * 3. EARLIER: the answers before it, one line each. Green and amber ones clear themselves after a
 *    while; red ones and ones that need "Try again" stay until closed.
 */
export function CheckInStatus({
  entries,
  timezone,
  eventDoorHref,
  onRetry,
  onDismiss,
  onClosed,
}: CheckInStatusProps) {
  // Newest first: the first answered one is the latest answer. The line sends oldest first.
  const answered = entries.filter(isAnswered);
  const [latest, ...earlier] = answered;
  const inLine = entries.filter((entry) => !isAnswered(entry)).reverse();

  const rowProps = { timezone, eventDoorHref, onRetry, onDismiss, onClosed };

  return (
    <div aria-label="Check-in status" className="space-y-3">
      <div aria-live="polite" className="space-y-3">
        {inLine.length > 0 && (
          <div className="space-y-2">
            {inLine.length > 1 && (
              <p className="text-sm text-muted">
                {inLine.length} codes are being checked, in order.
              </p>
            )}
            <ul aria-label="Being checked" className="space-y-2">
              {inLine.map((entry) => (
                <InLineRow key={entry.id} entry={entry} />
              ))}
            </ul>
          </div>
        )}

        {latest ? (
          <LatestAnswer entry={latest} {...rowProps} />
        ) : (
          inLine.length === 0 && <NothingYet />
        )}
      </div>

      {earlier.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-muted">Earlier</h4>
          <ul aria-label="Earlier check-ins" className="space-y-2">
            {earlier.map((entry) => (
              <EarlierRow key={entry.id} entry={entry} {...rowProps} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function NothingYet() {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-line p-8 text-center">
      <ScanLine aria-hidden="true" className="size-8 text-muted" />
      <p className="font-semibold">Waiting for the first ticket</p>
      <p className="text-sm text-muted">
        Each answer shows here, big and clear, as soon as it comes.
      </p>
    </div>
  );
}

/** A code that has not been answered yet. */
function InLineRow({ entry }: { entry: CheckInEntry }) {
  const sending = entry.state === "sending";
  return (
    <li className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm text-muted">
      {sending ? <Spinner /> : <Clock aria-hidden="true" className="size-4" />}
      <span>
        <span className="font-mono">{entry.code}</span> ·{" "}
        {sending ? "Checking…" : "Waiting…"}
      </span>
    </li>
  );
}

type RowProps = Pick<
  CheckInStatusProps,
  "timezone" | "eventDoorHref" | "onRetry" | "onDismiss" | "onClosed"
>;

/** What to do with a row: try the code again, or send them to the event door. */
function RowActions({
  entry,
  result,
  eventDoorHref,
  onRetry,
}: {
  entry: CheckInEntry;
  result: CheckInResult;
  eventDoorHref?: string;
  onRetry: (id: number) => void;
}) {
  return (
    <>
      {result.needsEventDoor && eventDoorHref && (
        <Link
          href={eventDoorHref}
          className="inline-block font-semibold underline"
        >
          Check in at the event door
        </Link>
      )}
      {result.retryable && (
        <Button
          variant="secondary"
          onClick={() => onRetry(entry.id)}
          aria-label={`Try ${entry.code} again`}
          className="mt-1"
        >
          <RotateCcw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      )}
    </>
  );
}

/** The × of an answer. */
function CloseButton({
  entry,
  onDismiss,
  onClosed,
}: {
  entry: CheckInEntry;
  onDismiss: (id: number) => void;
  onClosed: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        onDismiss(entry.id);
        onClosed();
      }}
      aria-label={`Close the answer for ${entry.code}`}
      className="absolute right-2 top-2 rounded-md p-1 text-foreground/70 hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <X aria-hidden="true" className="size-4" />
    </button>
  );
}

/**
 * THE latest answer, large enough to read from the door: the answer, WHO (name, ticket, the day or
 * place, and whether the code was scanned or typed), what to do, and WHEN (a time the API gave).
 */
function LatestAnswer({
  entry,
  timezone,
  eventDoorHref,
  onRetry,
  onDismiss,
  onClosed,
}: RowProps & { entry: AnsweredEntry }) {
  const result = checkInResult(entry.outcome, entry.context, timezone);
  const { box, icon: Icon } = TONES[result.tone];
  const ChipIcon = entry.context.door === "event" ? CalendarDays : MapPin;

  return (
    <section
      aria-label="Latest answer"
      className={cn("relative space-y-3 rounded-lg border-2 p-5 pr-10", box)}
    >
      <p className="flex items-center gap-2 text-xl font-bold">
        <Icon aria-hidden="true" className="size-7 flex-none" />
        {result.title}
      </p>

      <div className="min-w-0 space-y-1">
        {result.person ? (
          <>
            <p className="break-words text-3xl font-bold text-foreground">
              {result.person.name}
            </p>
            <p className="font-mono text-lg font-semibold tracking-wider text-foreground/80">
              {result.person.ticketCode}
            </p>
          </>
        ) : (
          <>
            <p className="text-xs text-muted">Ticket code</p>
            <p className="break-all font-mono text-2xl font-bold tracking-wider text-foreground">
              {entry.code}
            </p>
          </>
        )}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {result.chip && (
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-foreground">
              <ChipIcon aria-hidden="true" className="size-3.5" />
              <span className="sr-only">
                {entry.context.door === "event" ? "For " : "At "}
              </span>
              {result.chip}
            </span>
          )}
          <Badge tone="neutral">
            {entry.method === "qr_scan" ? "Scanned" : "Typed"}
          </Badge>
        </div>
      </div>

      <div className="space-y-1 text-sm">
        <p className="text-base text-foreground">{result.detail}</p>
        <RowActions
          entry={entry}
          result={result}
          eventDoorHref={eventDoorHref}
          onRetry={onRetry}
        />
      </div>

      {result.when && (
        <div className="text-foreground">
          <p className="text-xs text-muted">{result.when.label}</p>
          <p className="text-2xl font-bold">{result.when.time}</p>
          <p className="text-sm">{result.when.date}</p>
        </div>
      )}

      <CloseButton entry={entry} onDismiss={onDismiss} onClosed={onClosed} />
    </section>
  );
}

/**
 * An answer before the latest one, on one line (it wraps on a phone). A green or amber row closes
 * by itself after a while, paused while the pointer or the keyboard focus is on it so it never
 * vanishes mid-read. Red rows and rows that need "Try again" stay until closed.
 */
function EarlierRow({
  entry,
  timezone,
  eventDoorHref,
  onRetry,
  onDismiss,
  onClosed,
}: RowProps & { entry: AnsweredEntry }) {
  const result = checkInResult(entry.outcome, entry.context, timezone);
  const { box, icon: Icon } = TONES[result.tone];
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const { id } = entry;

  useEffect(() => {
    if (result.autoCloseMs === null || paused) return;
    const timer = window.setTimeout(() => onDismiss(id), result.autoCloseMs);
    return () => window.clearTimeout(timer);
  }, [result.autoCloseMs, paused, onDismiss, id]);

  return (
    <li
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false);
        }
      }}
      className={cn("relative rounded-md border px-3 py-2 pr-9 text-sm", box)}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Icon aria-hidden="true" className="size-4 flex-none" />
        <span className="font-semibold text-foreground">
          {result.person ? result.person.name : entry.code}
        </span>
        {result.person && (
          <span className="font-mono text-xs text-foreground/80">
            {result.person.ticketCode}
          </span>
        )}
        <span className="font-semibold">{result.title}</span>
        {result.when && (
          <span className="text-foreground">
            {result.when.label} {result.when.time}
          </span>
        )}
      </div>
      <RowActions
        entry={entry}
        result={result}
        eventDoorHref={eventDoorHref}
        onRetry={onRetry}
      />
      <CloseButton entry={entry} onDismiss={onDismiss} onClosed={onClosed} />
    </li>
  );
}
