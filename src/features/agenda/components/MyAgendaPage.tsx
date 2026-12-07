"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  buttonStyles,
  cn,
  StaticPreviewPicker,
  Tabs,
  tabId,
} from "@/src/core/ui";
import { AGENDA_ROUTES } from "../routes";
import type {
  AgendaEvent,
  AgendaLinks,
  AgendaSession,
} from "../types/agenda.types";
import { buildIcs, downloadIcs } from "../utils/agenda-ics";
import {
  addToOrder,
  bookedSeatBlocking,
  buildDayBlocks,
  clashGroups,
  exportableSessions,
  insertIntoOrder,
  overlapsInAgenda,
  planStats,
  removeFromOrder,
  reorderGroup,
  sessionsOnDay,
} from "../utils/agenda-plan";
import {
  AGENDA_PREVIEW_LABELS,
  applyPreview,
  type AgendaPreview,
} from "../utils/agenda.preview";
import {
  AGENDA_SAMPLE_EVENTS,
  AGENDA_SAMPLE_NOW,
  AGENDA_SAMPLE_ORDER,
  AGENDA_SAMPLE_SESSIONS,
} from "../utils/agenda.sample";
import {
  dayKey,
  dayStart,
  daysBetween,
  formatClock,
  formatDayShort,
  formatRange,
  formatSpan,
} from "../utils/agenda-time";
import { AgendaSidebar } from "./AgendaSidebar";
import {
  AgendaEmpty,
  AgendaEmptyDay,
  AgendaError,
  AgendaGuest,
  AgendaNoEvents,
  AgendaSkeleton,
  EndedBanner,
  NotRegisteredBanner,
  OfflineBanner,
} from "./AgendaStates";
import { AgendaStatsBar } from "./AgendaStatsBar";
import { AgendaTimeline, clashElementId } from "./AgendaTimeline";
import type { CardActions } from "./AgendaCard";

const PANEL_ID = "agenda-day-panel";
/** How long "Removed" offers Undo. */
const UNDO_MS = 8_000;

type MyAgendaPageProps = {
  links: AgendaLinks;
  events?: AgendaEvent[];
  sessions?: AgendaSession[];
  /** The agenda: session ids in the person's order. */
  initialOrder?: string[];
  /** The current time (ISO). A fixed default keeps the page and its tests deterministic. */
  now?: string;
  /** Which state the Static preview picker starts on. */
  initialPreview?: AgendaPreview;
  /** Called with the .ics text when the person exports. Default: the browser downloads the file. */
  onExport?: (ics: string) => void;
};

/**
 * "My agenda": the sessions the person plans to attend, one event at a time, by day. Overlapping
 * sessions are grouped as a clash and the person picks the first choice. UI only: sample data,
 * and every change stays in local state (nothing is sent). The Static "Preview" picker shows each
 * state of the page.
 */
export function MyAgendaPage({
  links,
  events = AGENDA_SAMPLE_EVENTS,
  sessions = AGENDA_SAMPLE_SESSIONS,
  initialOrder = AGENDA_SAMPLE_ORDER,
  now = AGENDA_SAMPLE_NOW,
  initialPreview = "agenda",
  onExport = downloadIcs,
}: MyAgendaPageProps) {
  const [preview, setPreview] = useState<AgendaPreview>(initialPreview);
  const data = applyPreview(preview, {
    events,
    sessions,
    order: initialOrder,
    now,
  });

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">My agenda</h1>
          <p className="text-muted">
            The sessions you plan to attend, by day. Times are in UTC. Only you
            can see it.
          </p>
        </div>
        <StaticPreviewPicker
          value={preview}
          options={AGENDA_PREVIEW_LABELS}
          onChange={setPreview}
        />
      </div>

      {preview === "loading" ? (
        <AgendaSkeleton />
      ) : preview === "error" ? (
        <AgendaError onRetry={() => setPreview("agenda")} />
      ) : preview === "guest" ? (
        <AgendaGuest signInHref={links.signIn} signUpHref={links.signUp} />
      ) : data.events.length === 0 ? (
        <AgendaNoEvents browseHref={links.browseEvents} />
      ) : (
        // A new preview starts from its own data: the key resets what the person changed.
        <AgendaWorkspace
          key={preview}
          links={links}
          events={data.events}
          initialSessions={data.sessions}
          initialOrder={data.order}
          now={data.now}
          offline={preview === "offline"}
          onExport={onExport}
        />
      )}
    </div>
  );
}

type Removed = { session: AgendaSession; index: number };

function AgendaWorkspace({
  links,
  events,
  initialSessions,
  initialOrder,
  now,
  offline,
  onExport,
}: {
  links: AgendaLinks;
  events: AgendaEvent[];
  initialSessions: AgendaSession[];
  initialOrder: string[];
  now: string;
  offline: boolean;
  onExport: (ics: string) => void;
}) {
  const [sessions, setSessions] = useState(initialSessions);
  const [order, setOrder] = useState(initialOrder);
  const [eventId, setEventId] = useState(events[0].id);
  const [selectedDay, setSelectedDay] = useState<string>();
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [exported, setExported] = useState<number | null>(null);

  const event = events.find((e) => e.id === eventId) ?? events[0];
  const ended = new Date(now).getTime() > new Date(event.endsAt).getTime();
  const readOnly = ended || offline;

  const byId = new Map(sessions.map((s) => [s.id, s]));
  const eventSessions = sessions.filter((s) => s.eventId === event.id);
  const agenda = order
    .map((id) => byId.get(id))
    .filter(
      (s): s is AgendaSession => s !== undefined && s.eventId === event.id,
    );
  const agendaIds = agenda.map((s) => s.id);

  const days = daysBetween(event.startsAt, event.endsAt);
  const today = dayKey(now);
  const activeDay =
    days.find((key) => key === selectedDay) ??
    days.find((key) => key >= today && sessionsOnDay(agenda, key).length > 0) ??
    days.find((key) => sessionsOnDay(agenda, key).length > 0) ??
    days[0];

  const stats = planStats(agenda, agendaIds);
  const exportable = exportableSessions(agenda, agendaIds);
  const clashes = clashGroups(agenda, agendaIds).filter((g) => g.length > 1);
  const dayBlocks = buildDayBlocks(sessionsOnDay(agenda, activeDay), agendaIds);
  const availableToday = eventSessions.filter(
    (s) => !s.cancelled && dayKey(s.startsAt) === activeDay,
  ).length;

  // Undo is offered for a few seconds, then the removal is final.
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  function remove(id: string) {
    const session = byId.get(id);
    if (!session) return;
    setRemoved({ session, index: order.indexOf(id) });
    setOrder((current) => removeFromOrder(current, id));
  }

  function undo() {
    if (!removed) return;
    setOrder((current) =>
      insertIntoOrder(current, removed.session.id, removed.index),
    );
    setRemoved(null);
  }

  function bookSeat(id: string) {
    setSessions((current) =>
      current.map((s) => (s.id === id ? { ...s, seat: "booked" } : s)),
    );
    // Booking also puts the session in the agenda.
    setOrder((current) => addToOrder(current, id));
  }

  function goToClash() {
    const first = clashes[0];
    if (!first) return;
    setSelectedDay(dayKey(first[0].startsAt));
    // The group is only on the page once its day tab is open.
    setTimeout(() => {
      const element = document.getElementById(clashElementId(first));
      element?.scrollIntoView?.({ block: "center" });
      element?.focus();
    }, 0);
  }

  function exportAgenda() {
    onExport(buildIcs(exportable, now));
    setExported(exportable.length);
  }

  const actions: CardActions = {
    registered: event.registered,
    readOnly,
    onRemove: remove,
    onBookSeat: bookSeat,
    seatBlockedReason: (session) => {
      const blocker = bookedSeatBlocking(session, sessions);
      return blocker
        ? `You cannot book a seat: it overlaps your seat in ${blocker.title} (${formatRange(blocker.startsAt, blocker.endsAt)}). You can still keep it in your agenda.`
        : undefined;
    },
    overlapsWith: (session) => overlapsInAgenda(session, agenda)[0]?.title,
  };

  const clashDay = clashes[0] ? formatDayShort(clashes[0][0].startsAt) : "";

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-muted">
            Your plan for{" "}
            <strong className="text-foreground">{event.title}</strong> ·{" "}
            {formatSpan(event.startsAt, event.endsAt)} · {event.venue}
          </p>
          {events.length > 1 && (
            <div
              role="group"
              aria-label="Event"
              className="flex flex-wrap gap-2"
            >
              {events.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={option.id === event.id}
                  onClick={() => {
                    setEventId(option.id);
                    setSelectedDay(undefined);
                  }}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-sm font-medium",
                    option.id === event.id
                      ? "border-brand bg-brand-soft font-semibold text-brand-soft-foreground"
                      : "border-field bg-surface hover:bg-surface-subtle",
                  )}
                >
                  {option.title}
                </button>
              ))}
            </div>
          )}
        </div>
        {readOnly ? (
          <Button disabled>Add sessions</Button>
        ) : (
          <Link href={AGENDA_ROUTES.build} className={buttonStyles()}>
            Add sessions
          </Link>
        )}
      </div>

      {offline && <OfflineBanner savedAt={formatClock(now)} />}
      {ended && <EndedBanner />}
      {!event.registered && !ended && (
        <NotRegisteredBanner registerHref={links.browseEvents} />
      )}

      {stats.planned === 0 && !ended ? (
        <AgendaEmpty buildHref={AGENDA_ROUTES.build} />
      ) : (
        <>
          <AgendaStatsBar stats={stats} />

          {clashes.length > 0 && !ended && (
            <Alert
              tone="warning"
              title={
                clashes.length === 1
                  ? `${clashes[0].length} sessions overlap on ${clashDay}`
                  : `${clashes.length} clashes to resolve`
              }
            >
              <span className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  {clashes.length === 1
                    ? `${clashes[0].map((s) => s.title).join(" and ")} run at the same time. Drag the handle to pick your first choice; the other stays as a backup.`
                    : "Some sessions run at the same time. Pick a first choice for each; the others stay as backups."}
                </span>
                <Button
                  variant="secondary"
                  className="px-3 py-1.5"
                  onClick={goToClash}
                >
                  <TriangleAlert aria-hidden="true" className="size-4" />
                  Go to clash
                </Button>
              </span>
            </Alert>
          )}

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-4">
              <Tabs
                label="Event day"
                tabs={days.map((key) => ({
                  key,
                  label: formatDayShort(dayStart(key)),
                }))}
                counts={Object.fromEntries(
                  days.map((key) => [key, sessionsOnDay(agenda, key).length]),
                )}
                value={activeDay}
                onChange={setSelectedDay}
                panelId={PANEL_ID}
              />
              <div
                id={PANEL_ID}
                role="tabpanel"
                aria-labelledby={tabId(PANEL_ID, activeDay)}
                className="space-y-3"
              >
                {dayBlocks.length === 0 ? (
                  <AgendaEmptyDay
                    dayLabel={formatDayShort(dayStart(activeDay))}
                    available={availableToday}
                    buildHref={AGENDA_ROUTES.build}
                  />
                ) : (
                  <AgendaTimeline
                    blocks={dayBlocks}
                    actions={actions}
                    onReorderClash={(nextIds) =>
                      setOrder((current) => reorderGroup(current, nextIds))
                    }
                  />
                )}
                {dayBlocks.some((b) => b.kind === "clash") && !readOnly && (
                  <p className="text-sm text-muted">
                    Keyboard: focus a handle, press{" "}
                    <kbd className="rounded border border-field px-1.5">
                      Space
                    </kbd>{" "}
                    to pick up,{" "}
                    <kbd className="rounded border border-field px-1.5">↑</kbd>{" "}
                    <kbd className="rounded border border-field px-1.5">↓</kbd>{" "}
                    to move,{" "}
                    <kbd className="rounded border border-field px-1.5">
                      Space
                    </kbd>{" "}
                    to drop.
                  </p>
                )}
              </div>
            </div>

            <AgendaSidebar
              stats={stats}
              exportCount={exportable.length}
              exported={exported}
              lastSynced={formatClock(now)}
              onDownloadIcs={exportAgenda}
              ticketsHref={links.tickets}
            />
          </div>
        </>
      )}

      {removed && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-md bg-foreground px-4 py-3 text-sm text-surface shadow-lg"
        >
          <span>
            Removed <strong>{removed.session.title}</strong> from your agenda.
          </span>
          <button
            type="button"
            onClick={undo}
            className="font-semibold underline underline-offset-2"
          >
            Undo
          </button>
        </div>
      )}
    </>
  );
}
