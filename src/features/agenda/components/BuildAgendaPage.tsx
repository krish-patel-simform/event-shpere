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
  Alert,
  Button,
  buttonStyles,
  SearchBox,
  StateMessage,
} from "@/src/core/ui";
import { useAddSessionToAgenda } from "../hooks/useAddSessionToAgenda";
import { useGetMyAgenda } from "../hooks/useGetMyAgenda";
import { useGetPlannableSessions } from "../hooks/useGetPlannableSessions";
import { useRemoveSessionFromAgenda } from "../hooks/useRemoveSessionFromAgenda";
import { AGENDA_ROUTES } from "../routes";
import type { AgendaLinks, AgendaSession } from "../types/agenda.types";
import { toAgendaSession } from "../utils/agenda-mapping";
import {
  bookedSeatBlocking,
  buildDayBlocks,
  clashGroups,
  overlapsInAgenda,
  sessionsOnDay,
  sortByTime,
} from "../utils/agenda-plan";
import {
  daysWithSessions,
  planningWindow,
  searchSessions,
} from "../utils/agenda-search";
import {
  dayKey,
  dayStart,
  formatClock,
  formatDayLong,
  formatDayShort,
  formatRange,
} from "../utils/agenda-time";
import {
  AgendaError,
  AgendaNoEvents,
  AgendaSkeleton,
  SavingNotice,
} from "./AgendaStates";
import { DateBar } from "./DateBar";
import { OverlapDialog } from "./OverlapDialog";
import { ProgrammeRow } from "./ProgrammeRow";
import { AGENDA_DROP_ID, YourAgendaPanel } from "./YourAgendaPanel";

/**
 * "Build your agenda": reads the sessions the person can plan (route GET /me/sessions: events
 * they are registered for, from today to a month ahead) and their agenda, and hands both to the
 * view. Add and remove go to the API; both lists are read again after each.
 */
export function BuildAgendaPage({ links }: { links: AgendaLinks }) {
  const plannable = useGetPlannableSessions();
  const agenda = useGetMyAgenda();
  const add = useAddSessionToAgenda();
  const remove = useRemoveSessionFromAgenda();
  // Fixed for the visit: the calendar's range does not move under the person.
  const [now] = useState(() => new Date().toISOString());

  // Covers the request and the read of the lists after it, so the screen is not left half done.
  const isSaving = add.isPending || remove.isPending;
  const actionError = add.error?.message ?? remove.error?.message;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Build your agenda</h1>
          <p className="text-muted">
            Sessions from the events you are registered for. Book a seat in a
            session first, then add it with a button or drag it into your
            agenda.
          </p>
        </div>
        <Link
          href={AGENDA_ROUTES.mine}
          className={buttonStyles({ variant: "secondary" })}
        >
          Done, view my agenda
        </Link>
      </div>

      {plannable.isPending || agenda.isPending ? (
        <AgendaSkeleton />
      ) : plannable.isError || agenda.isError ? (
        <AgendaError
          onRetry={() => {
            void plannable.refetch();
            void agenda.refetch();
          }}
        />
      ) : plannable.data.length === 0 ? (
        <AgendaNoEvents browseHref={links.browseEvents} />
      ) : (
        <BuildAgendaView
          plannable={plannable.data.map(toAgendaSession)}
          agenda={agenda.data.map(toAgendaSession)}
          now={now}
          isSaving={isSaving}
          actionError={actionError}
          onAdd={(id) => add.mutate(id)}
          onRemove={(id) => remove.mutate(id)}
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

function seatBlockedReason(
  session: AgendaSession,
  all: readonly AgendaSession[],
): string | undefined {
  const blocker = bookedSeatBlocking(session, all);
  return blocker
    ? `You cannot book a seat: it overlaps your seat in ${blocker.title} (${formatRange(blocker.startsAt, blocker.endsAt)}).`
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

/**
 * The programme of the events the person is registered for on the left, the agenda for the chosen
 * day on the right. A session is added with its button or dragged across. Search ignores the
 * date. It only shows what it is given and asks its parent to change the agenda.
 */
export function BuildAgendaView({
  plannable,
  agenda,
  now,
  isSaving = false,
  actionError,
  onAdd,
  onRemove,
}: {
  /** A change is on its way to the server: a notice shows and every change is paused. */
  isSaving?: boolean;
  /** The sessions that can still be planned, in time order. */
  plannable: AgendaSession[];
  /** The whole agenda, in agenda order. */
  agenda: AgendaSession[];
  /** The current time (ISO). */
  now: string;
  /** Why the last change failed; shown above the programme. */
  actionError?: string;
  onAdd: (sessionId: string) => void;
  onRemove: (sessionId: string) => void;
}) {
  const dndId = useId();
  const range = planningWindow(now);
  const sorted = sortByTime(plannable);
  const marked = daysWithSessions(sorted);

  const [date, setDate] = useState(marked[0] ?? range.from);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<AgendaSession | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const searching = query.trim() !== "";
  const agendaIds = agenda.map((s) => s.id);
  const inAgenda = new Set(agendaIds);
  // Every session either list knows, so a seat that overlaps one the person holds is found.
  const known = [
    ...new Map([...sorted, ...agenda].map((s) => [s.id, s])).values(),
  ];
  const byId = new Map(known.map((s) => [s.id, s]));
  const backups = new Set(
    clashGroups(agenda, agendaIds).flatMap((group) =>
      group.slice(1).map((s) => s.id),
    ),
  );

  const shown = searching
    ? searchSessions(query, sorted)
    : sorted.filter((s) => dayKey(s.startsAt) === date);
  const eventOrder = [...new Set(shown.map((s) => s.eventId))];

  const dayAgenda = sessionsOnDay(agenda, date);
  const dayBlocks = buildDayBlocks(dayAgenda, agendaIds);

  function addNow(session: AgendaSession) {
    onAdd(session.id);
    setAnnouncement(`Added ${session.title} to your agenda.`);
  }

  function remove(id: string) {
    const session = byId.get(id);
    onRemove(id);
    if (session) setAnnouncement(`Removed ${session.title} from your agenda.`);
  }

  /** The button: ask first when it would overlap something already planned. */
  function add(session: AgendaSession) {
    if (overlapsInAgenda(session, agenda).length > 0) setPending(session);
    else addNow(session);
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
    if (session && over?.id === AGENDA_DROP_ID && !inAgenda.has(session.id)) {
      // Dropping is a clear choice, so no question: the panel already warned about the overlap.
      addNow(session);
      // A search result from another day than the panel's would land out of sight: follow it.
      if (searching) setDate(dayKey(session.startsAt));
    }
  }

  const dragging = activeId ? byId.get(activeId) : undefined;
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

      {actionError && (
        <Alert tone="error" title="We could not save that change">
          {actionError}
        </Alert>
      )}
      {isSaving && <SavingNotice />}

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
                Seat required sessions are booked on their own page and then
                show here · Times in IST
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
                const rows = shown.filter((s) => s.eventId === eventId);
                const eventTitle = rows[0].eventTitle;
                return (
                  <section
                    key={eventId}
                    aria-label={eventTitle}
                    className="overflow-hidden rounded-lg border border-line bg-surface"
                  >
                    <h2 className="border-b border-line px-4 py-3 font-semibold">
                      {eventTitle} ·{" "}
                      {searching
                        ? `${rows.length} ${rows.length === 1 ? "result" : "results"}`
                        : `${rows.length} ${rows.length === 1 ? "session" : "sessions"} on ${dayLabel}`}
                    </h2>
                    <ul>
                      {rows.map((session) => (
                        <ProgrammeRow
                          key={session.id}
                          session={session}
                          inAgenda={inAgenda.has(session.id)}
                          backup={backups.has(session.id)}
                          overlapNote={overlapNote(session, agenda)}
                          seatBlockedReason={seatBlockedReason(session, known)}
                          showDate={searching}
                          disabled={isSaving}
                          onAdd={add}
                          onRemove={remove}
                        />
                      ))}
                    </ul>
                  </section>
                );
              })
            )}
          </div>

          <YourAgendaPanel
            dayLabel={dayLabel}
            blocks={dayBlocks}
            disabled={isSaving}
            planned={dayAgenda.length}
            dragging={dragging}
            draggingNote={
              dragging ? dropNote(dragging, agenda, known) : undefined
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
