"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CalendarSearch, SearchX } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import {
  Button,
  buttonStyles,
  SearchBox,
  StateMessage,
  StaticPreviewPicker,
} from "@/src/core/ui";
import { AGENDA_ROUTES } from "../routes";
import type {
  AgendaEvent,
  AgendaLinks,
  AgendaSession,
} from "../types/agenda.types";
import {
  addToOrder,
  bookedSeatBlocking,
  buildDayBlocks,
  clashGroups,
  overlapsInAgenda,
  removeFromOrder,
  sessionsOnDay,
} from "../utils/agenda-plan";
import {
  daysWithSessions,
  eventsBeyondWindow,
  planningWindow,
  plannableSessions,
  searchSessions,
} from "../utils/agenda-search";
import {
  AGENDA_SAMPLE_EVENTS,
  AGENDA_SAMPLE_NOW,
  AGENDA_SAMPLE_ORDER,
  AGENDA_SAMPLE_SESSIONS,
} from "../utils/agenda.sample";
import {
  dayStart,
  formatClock,
  formatDate,
  formatDayLong,
  formatDayShort,
  formatRange,
} from "../utils/agenda-time";
import {
  AgendaError,
  AgendaGuest,
  AgendaNoEvents,
  AgendaSkeleton,
} from "./AgendaStates";
import { DateBar } from "./DateBar";
import { OverlapDialog } from "./OverlapDialog";
import { ProgrammeRow } from "./ProgrammeRow";
import { AGENDA_DROP_ID, YourAgendaPanel } from "./YourAgendaPanel";

// Static only: what the Preview picker offers on this page.
const PREVIEW_LABELS = {
  agenda: "Build (sample)",
  loading: "Loading",
  error: "Could not load",
  guest: "Signed out",
  noEvents: "Registered for no event",
} as const;
type Preview = keyof typeof PREVIEW_LABELS;

type BuildAgendaPageProps = {
  links: AgendaLinks;
  events?: AgendaEvent[];
  sessions?: AgendaSession[];
  initialOrder?: string[];
  /** The current time (ISO). A fixed default keeps the page and its tests deterministic. */
  now?: string;
  initialPreview?: Preview;
};

/**
 * "Build your agenda": the programme of the events the person is registered for on the left, the
 * agenda for the chosen day on the right. A session is added with its button or dragged across.
 * Search ignores the date. UI only: sample data, and every change stays in local state.
 */
export function BuildAgendaPage({
  links,
  events = AGENDA_SAMPLE_EVENTS,
  sessions = AGENDA_SAMPLE_SESSIONS,
  initialOrder = AGENDA_SAMPLE_ORDER,
  now = AGENDA_SAMPLE_NOW,
  initialPreview = "agenda",
}: BuildAgendaPageProps) {
  const [preview, setPreview] = useState<Preview>(initialPreview);
  const registered = events.filter((event) => event.registered);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Build your agenda</h1>
          <p className="text-muted">
            Sessions from the events you are registered for. Add with a button
            or drag into your agenda.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <StaticPreviewPicker
            value={preview}
            options={PREVIEW_LABELS}
            onChange={setPreview}
          />
          <Link
            href={AGENDA_ROUTES.mine}
            className={buttonStyles({ variant: "secondary" })}
          >
            Done, view my agenda
          </Link>
        </div>
      </div>

      {preview === "loading" ? (
        <AgendaSkeleton />
      ) : preview === "error" ? (
        <AgendaError onRetry={() => setPreview("agenda")} />
      ) : preview === "guest" ? (
        <AgendaGuest signInHref={links.signIn} signUpHref={links.signUp} />
      ) : preview === "noEvents" || registered.length === 0 ? (
        <AgendaNoEvents browseHref={links.browseEvents} />
      ) : (
        <BuildWorkspace
          events={events}
          initialSessions={sessions}
          initialOrder={initialOrder}
          now={now}
        />
      )}
    </div>
  );
}

/** "Overlaps Opening Keynote (until 10:30)", or "(from 14:00)" when the other one starts later. */
function overlapNote(
  session: AgendaSession,
  agenda: readonly AgendaSession[],
): string | undefined {
  const other = overlapsInAgenda(session, agenda)[0];
  if (!other) return undefined;
  const when =
    new Date(other.startsAt).getTime() <= new Date(session.startsAt).getTime()
      ? `until ${formatClock(other.endsAt)}`
      : `from ${formatClock(other.startsAt)}`;
  return `Overlaps ${other.title} (${when})`;
}

function BuildWorkspace({
  events,
  initialSessions,
  initialOrder,
  now,
}: {
  events: AgendaEvent[];
  initialSessions: AgendaSession[];
  initialOrder: string[];
  now: string;
}) {
  const dndId = useId();
  const range = planningWindow(now);
  const [sessions, setSessions] = useState(initialSessions);
  const [order, setOrder] = useState(initialOrder);
  const plannable = plannableSessions(sessions, events, range);
  const marked = daysWithSessions(plannable);

  const [date, setDate] = useState(marked[0] ?? range.from);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<AgendaSession | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const searching = query.trim() !== "";
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const agenda = order
    .map((id) => byId.get(id))
    .filter((s): s is AgendaSession => s !== undefined);
  const agendaIds = agenda.map((s) => s.id);
  const backups = new Set(
    clashGroups(agenda, agendaIds).flatMap((group) =>
      group.slice(1).map((s) => s.id),
    ),
  );

  const shown = searching
    ? searchSessions(query, plannable)
    : plannable.filter((s) => s.startsAt.slice(0, 10) === date);
  const eventOrder = [...new Set(shown.map((s) => s.eventId))];

  const dayAgenda = sessionsOnDay(agenda, date);
  const dayBlocks = buildDayBlocks(dayAgenda, agendaIds);

  function addNow(session: AgendaSession) {
    setOrder((current) => addToOrder(current, session.id));
    setAnnouncement(`Added ${session.title} to your agenda.`);
  }

  function remove(id: string) {
    const session = byId.get(id);
    setOrder((current) => removeFromOrder(current, id));
    if (session) setAnnouncement(`Removed ${session.title} from your agenda.`);
  }

  /** The button: ask first when it would overlap something already planned. */
  function add(session: AgendaSession) {
    if (overlapsInAgenda(session, agenda).length > 0) setPending(session);
    else addNow(session);
  }

  function bookSeat(id: string) {
    setSessions((current) =>
      current.map((s) => (s.id === id ? { ...s, seat: "booked" } : s)),
    );
    setOrder((current) => addToOrder(current, id));
    const session = byId.get(id);
    if (session) setAnnouncement(`Seat booked and ${session.title} added.`);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    useSensor(KeyboardSensor),
  );
  const titleOf = (id: string | number) =>
    byId.get(String(id))?.title ?? "session";
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${titleOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${titleOf(active.id)} is over your agenda.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `Dropped ${titleOf(active.id)} into your agenda.`
        : `Dropped ${titleOf(active.id)} outside your agenda. Nothing changed.`,
    onDragCancel: ({ active }) =>
      `Cancelled. ${titleOf(active.id)} was not added.`,
  };

  function onDragStart({ active }: DragStartEvent) {
    setActiveId(String(active.id));
  }
  function onDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null);
    const session = byId.get(String(active.id));
    if (session && over?.id === AGENDA_DROP_ID && !order.includes(session.id)) {
      // Dropping is a clear choice, so no question: the panel already warned about the overlap.
      addNow(session);
      // A search result from another day than the panel's would land out of sight: follow it.
      if (searching) setDate(session.startsAt.slice(0, 10));
    }
  }

  const dragging = activeId ? byId.get(activeId) : undefined;
  const beyond = eventsBeyondWindow(events, range);
  const dayLabel = formatDayShort(dayStart(date));

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <DateBar
          value={date}
          min={range.from}
          max={range.to}
          markedDays={marked}
          open={calendarOpen}
          onOpenChange={setCalendarOpen}
          onChange={(key) => {
            setDate(key);
            // Choosing a day goes back to the day's programme.
            setQuery("");
          }}
        />
        <SearchBox
          label="Search my events"
          placeholder="Search title, speaker or hall"
          value={query}
          onChange={setQuery}
        />
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>

      <DndContext
        id={dndId}
        sensors={sensors}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "To pick up a session, press Space or Enter, then move it to your agenda with the arrow keys and press Space or Enter to drop it. Escape cancels. You can also use the Add button.",
          },
        }}
      >
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0 space-y-4">
            {searching ? (
              <p className="text-sm text-muted">
                {shown.length === 0
                  ? ""
                  : `${shown.length} ${shown.length === 1 ? "result" : "results"} from your events. Matches title, speaker and hall.`}
              </p>
            ) : (
              <p className="text-sm text-muted">
                Seat required sessions can be booked here and are added for you
                · Times in UTC
              </p>
            )}

            {shown.length === 0 ? (
              searching ? (
                <StateMessage
                  icon={SearchX}
                  title={`No sessions match “${query.trim()}”`}
                  text="Only sessions from events you are registered for are searched. Try a different word, or check a speaker or hall name."
                  className="rounded-lg border border-line bg-surface"
                  action={
                    <Button
                      variant="secondary"
                      onClick={() => setQuery("")}
                      className="mt-2"
                    >
                      Clear search
                    </Button>
                  }
                />
              ) : (
                <StateMessage
                  icon={CalendarSearch}
                  title={`No sessions on ${dayLabel}`}
                  text="Your registered events have no sessions this day. Pick another day or search across your events."
                  className="rounded-lg border border-line bg-surface"
                  action={
                    <Button
                      variant="secondary"
                      onClick={() => setCalendarOpen(true)}
                      className="mt-2"
                    >
                      Open calendar
                    </Button>
                  }
                />
              )
            ) : (
              eventOrder.map((eventId) => {
                const event = events.find((e) => e.id === eventId);
                const rows = shown.filter((s) => s.eventId === eventId);
                return (
                  <section
                    key={eventId}
                    aria-label={event?.title}
                    className="overflow-hidden rounded-lg border border-line bg-surface"
                  >
                    <h2 className="border-b border-line px-4 py-3 font-semibold">
                      {event?.title} ·{" "}
                      {searching
                        ? `${rows.length} ${rows.length === 1 ? "result" : "results"}`
                        : `${rows.length} ${rows.length === 1 ? "session" : "sessions"} on ${dayLabel}`}
                    </h2>
                    <ul>
                      {rows.map((session) => (
                        <ProgrammeRow
                          key={session.id}
                          session={session}
                          inAgenda={order.includes(session.id)}
                          backup={backups.has(session.id)}
                          overlapNote={overlapNote(session, agenda)}
                          seatBlockedReason={seatBlockedReason(
                            session,
                            sessions,
                          )}
                          showDate={searching}
                          onAdd={add}
                          onRemove={remove}
                          onBookSeat={bookSeat}
                        />
                      ))}
                    </ul>
                  </section>
                );
              })
            )}

            {searching && beyond.length > 0 && (
              <p className="text-sm text-muted">
                Only sessions from {formatDate(dayStart(range.from))} to{" "}
                {formatDate(dayStart(range.to))} are searched.{" "}
                {beyond
                  .map(
                    ({ event, appearsFrom }) =>
                      `${event.title} starts on ${formatDate(event.startsAt)}, so its sessions appear from ${formatDate(dayStart(appearsFrom))}.`,
                  )
                  .join(" ")}
              </p>
            )}
          </div>

          <YourAgendaPanel
            dayLabel={dayLabel}
            blocks={dayBlocks}
            planned={dayAgenda.length}
            dragging={dragging}
            draggingNote={
              dragging ? dropNote(dragging, agenda, sessions) : undefined
            }
            onRemove={remove}
          />
        </div>

        <DragOverlay>
          {dragging && (
            <div className="rotate-[-1.5deg] rounded-lg border border-brand bg-surface p-3 text-sm shadow-xl">
              <p className="font-semibold">{dragging.title}</p>
              <p className="text-muted">
                {formatDayLong(dragging.startsAt)} ·{" "}
                {formatRange(dragging.startsAt, dragging.endsAt)}
              </p>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <OverlapDialog
        session={pending}
        overlapped={pending ? overlapsInAgenda(pending, agenda) : []}
        onCancel={() => setPending(null)}
        onConfirm={(session) => {
          addNow(session);
          setPending(null);
        }}
      />
    </>
  );
}

function seatBlockedReason(
  session: AgendaSession,
  all: readonly AgendaSession[],
): string | undefined {
  const blocker = bookedSeatBlocking(session, all);
  return blocker
    ? `You cannot book a seat: it overlaps your seat in ${blocker.title} (${formatRange(blocker.startsAt, blocker.endsAt)}). You can still add it to your agenda.`
    : undefined;
}

/** What the drop target tells the person about the session being dragged. */
function dropNote(
  session: AgendaSession,
  agenda: readonly AgendaSession[],
  all: readonly AgendaSession[],
): string | undefined {
  const other = overlapsInAgenda(session, agenda)[0];
  if (session.seat === "open" && bookedSeatBlocking(session, all) && other) {
    return `A seat cannot be booked: it overlaps ${other.title}.`;
  }
  return other ? `It overlaps ${other.title}.` : undefined;
}
