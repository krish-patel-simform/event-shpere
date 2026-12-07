"use client";

import { useDraggable } from "@dnd-kit/core";
import { Check, GripVertical, MapPin, TriangleAlert, User } from "lucide-react";
import Link from "next/link";
import { Badge, Button, buttonStyles, cn } from "@/src/core/ui";
import type { AgendaSession } from "../types/agenda.types";
import { formatClock, formatDayLong } from "../utils/agenda-time";

type ProgrammeRowProps = {
  session: AgendaSession;
  /** The session is already in the agenda. */
  inAgenda: boolean;
  /** In the agenda, but not the first choice of its clash. */
  backup: boolean;
  /** "Overlaps Opening Keynote (until 10:30)": shown when adding it would make a clash. */
  overlapNote?: string;
  /** Why the seat cannot be booked; disables Book seat. */
  seatBlockedReason?: string;
  /** Search results are not tied to a day, so each one says its own date. */
  showDate?: boolean;
  /** A change is on its way: nothing can be added, removed or dragged meanwhile. */
  disabled?: boolean;
  onAdd: (session: AgendaSession) => void;
  onRemove: (id: string) => void;
};

function SeatBadge({ session }: { session: AgendaSession }) {
  if (session.cancelled) return <Badge tone="danger">Cancelled</Badge>;
  switch (session.seat) {
    case "booked":
      return <Badge tone="success">Seat booked</Badge>;
    case "open":
      return <Badge tone="warning">Seat required</Badge>;
    case "full":
      return <Badge tone="danger">Full</Badge>;
    case "none":
      return null;
  }
}

/**
 * One session of the programme. It can be added with the button or dragged into "Your agenda"
 * with the handle (mouse, finger, or Space then arrows). A session that needs a seat can be
 * booked here, which also adds it. An overlap is written out, not only coloured.
 */
export function ProgrammeRow({
  session,
  inAgenda,
  backup,
  overlapNote,
  seatBlockedReason,
  showDate = false,
  disabled = false,
  onAdd,
  onRemove,
}: ProgrammeRowProps) {
  // Only a session the person holds a seat in can go to the agenda; the server checks it too.
  const canAdd = session.seat === "booked";
  const needSeatId = `${session.id}-need-seat`;
  const canDrag = !inAgenda && !session.cancelled && !disabled && canAdd;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } =
    useDraggable({ id: session.id, disabled: !canDrag });
  const needsSeat = session.seat === "open" && !session.cancelled;
  const blockedId = `${session.id}-blocked`;

  return (
    <li
      ref={setNodeRef}
      className={cn(
        "grid grid-cols-[28px_64px_minmax(0,1fr)] items-start gap-x-3 gap-y-2 border-t border-line px-3 py-3.5 first:border-t-0 sm:grid-cols-[28px_64px_minmax(0,1fr)_auto]",
        inAgenda && "bg-success-soft/40",
        session.cancelled && "bg-surface-subtle",
        isDragging && "opacity-50",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        disabled={!canDrag}
        aria-label={`Drag ${session.title} into your agenda`}
        {...attributes}
        {...listeners}
        className="flex h-8 w-7 cursor-grab touch-none items-center justify-center rounded text-muted hover:bg-surface-subtle hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        <GripVertical aria-hidden="true" className="size-5" />
      </button>

      <div className="text-right text-sm tabular-nums leading-tight">
        <p className="font-semibold">
          <time dateTime={session.startsAt}>
            {formatClock(session.startsAt)}
          </time>
        </p>
        <p className="text-muted">
          <time dateTime={session.endsAt}>{formatClock(session.endsAt)}</time>
        </p>
      </div>

      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {showDate && (
            <Badge tone="brand">
              {formatDayLong(session.startsAt)} · Starts{" "}
              {formatClock(session.startsAt)}
            </Badge>
          )}
          <Badge>{session.format}</Badge>
          <SeatBadge session={session} />
          {backup && <Badge>Backup</Badge>}
        </div>
        <p
          className={cn(
            "font-semibold leading-snug",
            session.cancelled && "text-muted line-through",
          )}
        >
          {session.title}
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
        {overlapNote && !inAgenda && (
          <p className="flex w-fit max-w-full items-start gap-1.5 rounded bg-warning-soft px-2 py-1 text-sm text-warning">
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            {overlapNote}
          </p>
        )}
        {needsSeat && seatBlockedReason && !inAgenda && (
          <p id={blockedId} className="text-sm text-warning">
            {seatBlockedReason}
          </p>
        )}
        {!canAdd && !inAgenda && !session.cancelled && (
          <p id={needSeatId} className="text-sm text-muted">
            {session.seat === "full"
              ? "All seats are taken, so it cannot be added."
              : "Book a seat first, then add it to your agenda."}
          </p>
        )}
      </div>

      <div className="col-span-3 flex flex-wrap items-center gap-2 pl-[calc(28px+64px+1.5rem)] sm:col-span-1 sm:pl-0">
        {session.cancelled ? (
          <span className="text-sm font-semibold text-muted">Cancelled</span>
        ) : inAgenda ? (
          <button
            type="button"
            aria-label={`Added: ${session.title}. Remove from my agenda`}
            disabled={disabled}
            onClick={() => onRemove(session.id)}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-semibold text-success hover:bg-success-soft disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Check aria-hidden="true" className="size-4" />
            Added
          </button>
        ) : (
          <>
            {needsSeat &&
              session.href &&
              (seatBlockedReason ? (
                <Button
                  variant="secondary"
                  className="px-3 py-1.5"
                  disabled
                  aria-describedby={blockedId}
                >
                  Book seat
                </Button>
              ) : (
                // Booking lives on the session's page (the registrations feature).
                <Link
                  href={session.href}
                  className={cn(
                    buttonStyles({ variant: "secondary" }),
                    "px-3 py-1.5",
                  )}
                >
                  Book seat
                </Link>
              ))}
            {/* A seat comes first: the agenda only takes sessions the person holds a seat in. */}
            <Button
              variant={needsSeat ? "secondary" : "primary"}
              className="px-3 py-1.5"
              aria-label={`Add: ${session.title}`}
              disabled={disabled || !canAdd}
              aria-describedby={canAdd ? undefined : needSeatId}
              onClick={() => onAdd(session)}
            >
              Add
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
