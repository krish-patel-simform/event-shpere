"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, TriangleAlert } from "lucide-react";
import { useId } from "react";
import type { AgendaSession } from "../types/agenda.types";
import { formatRange } from "../utils/agenda-time";
import { AgendaCard, AgendaTime, type CardActions } from "./AgendaCard";

const INSTRUCTIONS =
  "To pick up a session, press Space or Enter. Use the up and down arrow keys to move it, Space or Enter to drop it, and Escape to cancel.";

function SortableRow({
  session,
  rank,
  actions,
  onMakeFirstChoice,
}: {
  session: AgendaSession;
  rank: number;
  actions: CardActions;
  onMakeFirstChoice: (id: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: session.id, disabled: actions.readOnly?.(session) });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex gap-3.5 motion-reduce:transition-none ${isDragging ? "relative z-10 opacity-80" : ""}`}
    >
      <AgendaTime session={session} />
      <div className="min-w-0 flex-1">
        <AgendaCard
          session={session}
          rank={rank}
          grip={
            <button
              ref={setActivatorNodeRef}
              type="button"
              disabled={actions.readOnly?.(session)}
              aria-label={`Reorder ${session.title}`}
              {...attributes}
              {...listeners}
              className="flex h-9 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted hover:bg-surface-subtle hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              <GripVertical aria-hidden="true" className="size-5" />
            </button>
          }
          actions={actions}
          onMakeFirstChoice={onMakeFirstChoice}
        />
      </div>
    </li>
  );
}

/**
 * Sessions that overlap. The person picks which one comes first: the first is the first choice
 * (and goes into the calendar export), the others are backups. Reordering works with the mouse,
 * a finger and the keyboard (Space to pick up, arrows to move, Space to drop), and a backup also
 * has a "Make first choice" button for anyone who cannot drag.
 */
export function ClashGroup({
  id,
  sessions,
  startsAt,
  endsAt,
  actions,
  onReorder,
}: {
  /** For the "Go to clash" link of the banner. */
  id: string;
  /** In the person's order: the first is the first choice. */
  sessions: AgendaSession[];
  startsAt: string;
  endsAt: string;
  actions: CardActions;
  /** Called with the group's session ids in their new order. */
  onReorder: (nextIds: string[]) => void;
}) {
  const contextId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const ids = sessions.map((session) => session.id);
  const title = (sessionId: string | number) =>
    sessions.find((session) => session.id === sessionId)?.title ?? "session";
  const place = (sessionId: string | number) =>
    `position ${ids.indexOf(String(sessionId)) + 1} of ${ids.length}`;

  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${title(active.id)}. ${place(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${title(active.id)} is over ${place(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `Dropped ${title(active.id)} at ${place(over.id)}.`
        : `Dropped ${title(active.id)}. Nothing changed.`,
    onDragCancel: ({ active }) =>
      `Cancelled. ${title(active.id)} is back at ${place(active.id)}.`,
  };

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onReorder(
      arrayMove(
        ids,
        ids.indexOf(String(active.id)),
        ids.indexOf(String(over.id)),
      ),
    );
  }

  function makeFirst(sessionId: string) {
    onReorder([sessionId, ...ids.filter((other) => other !== sessionId)]);
  }

  return (
    <section
      id={id}
      tabIndex={-1}
      aria-label={`Clash ${formatRange(startsAt, endsAt)}`}
      className="space-y-3 rounded-lg border border-warning/40 bg-warning-soft/60 p-3"
    >
      <p className="flex items-start gap-2 text-sm text-warning">
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          <strong>Clash · {formatRange(startsAt, endsAt)}</strong>
          <br />
          Drag to choose which comes first. Your first choice is used for your
          calendar export.
        </span>
      </p>
      <DndContext
        id={contextId}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{
          announcements,
          screenReaderInstructions: { draggable: INSTRUCTIONS },
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul className="space-y-2.5">
            {sessions.map((session, index) => (
              <SortableRow
                key={session.id}
                session={session}
                rank={index + 1}
                actions={actions}
                onMakeFirstChoice={makeFirst}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </section>
  );
}
