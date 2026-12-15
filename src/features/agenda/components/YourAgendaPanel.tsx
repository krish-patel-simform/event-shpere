"use client";

import { useDroppable } from "@dnd-kit/core";
import { TriangleAlert, X } from "lucide-react";
import { Badge, cn } from "@/src/core/ui";
import type { AgendaBlock, AgendaSession } from "../types/agenda.types";
import { formatClock, formatRange } from "../utils/agenda-time";

/** The id of the drop target, so the page can tell where a dragged session was dropped. */
export const AGENDA_DROP_ID = "agenda-drop";

function seatText(session: AgendaSession): string | null {
  if (session.cancelled) return "Cancelled";
  if (session.seat === "booked") return "Seat booked";
  return null;
}

function PanelItem({
  session,
  rank,
  disabled,
  onRemove,
}: {
  session: AgendaSession;
  rank?: number;
  disabled: boolean;
  onRemove: (id: string) => void;
}) {
  const meta = [session.hall, seatText(session)].filter(Boolean).join(" · ");
  return (
    <li className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-start gap-2.5 border-b border-line bg-surface px-3 py-2.5 last:border-b-0">
      <p className="text-sm font-semibold tabular-nums leading-tight">
        <time dateTime={session.startsAt}>{formatClock(session.startsAt)}</time>
        <span className="block text-xs font-normal text-muted">
          <time dateTime={session.endsAt}>{formatClock(session.endsAt)}</time>
        </span>
      </p>
      <div className="min-w-0">
        <p
          className={cn(
            "text-sm font-semibold leading-snug",
            session.cancelled && "text-muted line-through",
          )}
        >
          {session.title}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          {meta}
          {rank !== undefined && (
            <Badge tone={rank === 1 ? "brand" : "neutral"}>
              {rank === 1 ? "1st choice" : "Backup"}
            </Badge>
          )}
        </p>
      </div>
      <button
        type="button"
        aria-label={`Remove ${session.title} from my agenda`}
        disabled={disabled}
        onClick={() => onRemove(session.id)}
        className="flex size-7 items-center justify-center rounded text-muted hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}

/**
 * "Your agenda" for the chosen day, next to the programme. It is the drop target: while a
 * session is dragged it shows where it would land and says if it overlaps, so the person sees
 * the effect before letting go.
 */
export function YourAgendaPanel({
  dayLabel,
  blocks,
  planned,
  dragging,
  draggingNote,
  disabled = false,
  onRemove,
}: {
  /** A change is on its way: nothing can be removed meanwhile. */
  disabled?: boolean;
  dayLabel: string;
  blocks: readonly AgendaBlock[];
  /** How many sessions the day holds (backups included). */
  planned: number;
  /** The session being dragged now, if any. */
  dragging?: AgendaSession;
  /** What the dragged session would overlap, in words. */
  draggingNote?: string;
  onRemove: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: AGENDA_DROP_ID });
  const items = blocks.filter((block) => block.kind !== "gap");

  return (
    <section
      ref={setNodeRef}
      aria-label={`Your agenda, ${dayLabel}`}
      className={cn(
        "overflow-hidden rounded-lg border bg-surface lg:sticky lg:top-20",
        isOver ? "border-brand ring-4 ring-brand/20" : "border-line",
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5">
        <h2 className="font-semibold">Your agenda · {dayLabel}</h2>
        <Badge tone="brand">{planned} planned</Badge>
      </div>

      {items.length === 0 && !dragging ? (
        <p className="m-3 rounded-md border-2 border-dashed border-field bg-surface-subtle px-3 py-4 text-center text-sm text-muted">
          Nothing planned for this day. Add a session, or drag one here.
        </p>
      ) : (
        <ul>
          {items.map((block) =>
            block.kind === "clash" ? (
              <li
                key={block.sessions.map((s) => s.id).join("-")}
                className="m-3 overflow-hidden rounded-md border border-warning/40 bg-warning-soft/60"
              >
                <p className="flex items-center gap-1.5 border-b border-warning/30 px-3 py-1.5 text-xs font-semibold text-warning">
                  <TriangleAlert aria-hidden="true" className="size-4" />
                  Clash · {formatRange(block.startsAt, block.endsAt)}
                </p>
                <ul>
                  {block.sessions.map((session, index) => (
                    <PanelItem
                      key={session.id}
                      session={session}
                      rank={index + 1}
                      onRemove={onRemove}
                      disabled={disabled}
                    />
                  ))}
                </ul>
              </li>
            ) : block.kind === "session" ? (
              <PanelItem
                key={block.session.id}
                session={block.session}
                onRemove={onRemove}
                disabled={disabled}
              />
            ) : null,
          )}
        </ul>
      )}

      {dragging && (
        <div
          className={cn(
            "m-3 rounded-md border-2 border-dashed p-3 text-sm",
            isOver
              ? "border-brand bg-brand-soft text-brand-soft-foreground"
              : "border-field bg-surface-subtle text-muted",
          )}
        >
          <p className="font-semibold">Drop here</p>
          <p>
            {formatRange(dragging.startsAt, dragging.endsAt)} · {dragging.title}
          </p>
          <p className="mt-1">
            {draggingNote
              ? `Adds to your agenda only. ${draggingNote}`
              : "Adds to your agenda."}
          </p>
        </div>
      )}

      <p className="border-t border-line bg-surface-subtle px-4 py-3 text-xs text-muted">
        Adding to your agenda does not hold a seat. Use Book seat on sessions
        marked Seat required. Booking also adds the session to your agenda.
      </p>
    </section>
  );
}
