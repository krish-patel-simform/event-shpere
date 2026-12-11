"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { showsStoredCopy } from "@/src/core/api-client/network-error";
import { useIsOffline } from "@/src/core/network/use-is-offline";
import { Alert, Button, buttonStyles } from "@/src/core/ui";
import { GoogleCalendarSection } from "../../calendar";
import { useAddSessionToAgenda } from "../hooks/useAddSessionToAgenda";
import { useGetMyAgenda } from "../hooks/useGetMyAgenda";
import { useRemoveSessionFromAgenda } from "../hooks/useRemoveSessionFromAgenda";
import { useReorderAgenda } from "../hooks/useReorderAgenda";
import { AGENDA_ROUTES } from "../routes";
import type { AgendaLinks, AgendaSession } from "../types/agenda.types";
import { buildIcs, downloadIcs } from "../utils/agenda-ics";
import { toAgendaSession } from "../utils/agenda-mapping";
import {
  bookedSeatBlocking,
  buildDayBlocks,
  changedClashGroups,
  clashGroups,
  exportableSessions,
  overlapsInAgenda,
  planStats,
  reorderGroup,
  sessionsOnDay,
} from "../utils/agenda-plan";
import { PLANNING_MONTHS } from "../utils/agenda-search";
import {
  addMonths,
  dayKey,
  dayStart,
  formatDayLong,
  formatDayShort,
  formatRange,
  formatSavedAt,
} from "../utils/agenda-time";
import type { CardActions } from "./AgendaCard";
import { AgendaSidebar } from "./AgendaSidebar";
import {
  AgendaEmpty,
  AgendaEmptyDay,
  AgendaError,
  AgendaSkeleton,
  EndedBanner,
  NoSeatBanner,
  OfflineBanner,
  SavingNotice,
} from "./AgendaStates";
import { AgendaStatsBar } from "./AgendaStatsBar";
import { AgendaTimeline, clashElementId } from "./AgendaTimeline";
import { DateBar } from "./DateBar";

/** How long "Removed" offers Undo. */
const UNDO_MS = 8_000;

/**
 * "My agenda" (route GET /me/agenda): reads the whole agenda once and hands it to the view, which
 * works out the days, the totals, the clashes and the export from it. Add, remove and reorder go to
 * the API; the lists are read again after each.
 */
export function MyAgendaPage({
  links,
  onExport = downloadIcs,
}: {
  links: AgendaLinks;
  /** Called with the .ics text when the person exports. Default: the browser downloads the file. */
  onExport?: (ics: string) => void;
}) {
  const agenda = useGetMyAgenda();
  const remove = useRemoveSessionFromAgenda();
  const add = useAddSessionToAgenda();
  const reorder = useReorderAgenda();
  // The same fact as the app-wide offline banner and every disabled write button: the browser says
  // offline, or the shell found the server unreachable.
  const offline = useIsOffline();
  // Fixed for the visit: the default day and the calendar's range do not move under the person.
  const [now] = useState(() => new Date().toISOString());

  // Covers the request and the read of the lists after it, so the screen is not left half done.
  const isSaving = remove.isPending || add.isPending || reorder.isPending;
  const actionError =
    remove.error?.message ?? add.error?.message ?? reorder.error?.message;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">My agenda</h1>
        <p className="text-muted">
          The sessions you plan to attend, one date at a time, from all your
          events. Times are in IST. Only you can see it.
        </p>
      </div>

      {agenda.isPending ? (
        <AgendaSkeleton />
      ) : agenda.data === undefined ||
        (agenda.isError && !showsStoredCopy(agenda)) ? (
        // No data, or a failed refresh that is not just "no connection" (a 500, a 403...): show the
        // error. With no connection the copy kept on the device is shown instead (see below).
        <AgendaError onRetry={() => void agenda.refetch()} />
      ) : (
        <MyAgendaView
          links={links}
          sessions={agenda.data.map(toAgendaSession)}
          now={now}
          // When this copy of the agenda was fetched from the server: a stored one, opened offline
          // days later, says so (it is not "now").
          savedAt={new Date(agenda.dataUpdatedAt).toISOString()}
          offline={offline}
          isSaving={isSaving}
          actionError={actionError}
          onRemove={(id) => remove.mutate(id)}
          onRestore={(id) => add.mutate(id)}
          onSaveOrder={async (groups) => {
            // One request per clash that changed, one after the other.
            for (const ids of groups) await reorder.mutateAsync(ids);
          }}
          onExport={onExport}
          googleCalendar={<GoogleCalendarSection />}
        />
      )}
    </div>
  );
}

type Removed = { session: AgendaSession };

/** The date to open: today if something is planned, else the next planned day, else the last. */
function defaultDate(plannedDays: readonly string[], today: string): string {
  if (plannedDays.includes(today)) return today;
  return plannedDays.find((key) => key > today) ?? plannedDays.at(-1) ?? today;
}

/**
 * The agenda as a page: one date at a time across all events, with the numbers, the clash banner
 * and the export of the whole agenda. It only shows what it is given and asks its parent to change
 * it, so it is tested without the network.
 */
export function MyAgendaView({
  links,
  sessions: agenda,
  now,
  savedAt,
  offline = false,
  isSaving = false,
  actionError,
  onRemove,
  onRestore,
  onSaveOrder,
  onExport,
  googleCalendar,
}: {
  links: AgendaLinks;
  /** The whole agenda, in agenda order (a clash's first choice first). */
  sessions: AgendaSession[];
  /** The current time (ISO). */
  now: string;
  /** When this agenda was last fetched from the server (ISO). Default: `now`. */
  savedAt?: string;
  offline?: boolean;
  /** A change is on its way to the server: a notice shows and every change is paused. */
  isSaving?: boolean;
  /** Why the last change failed; shown above the agenda. */
  actionError?: string;
  onRemove: (sessionId: string) => void;
  /** Undo of a removal: puts the session back. */
  onRestore: (sessionId: string) => void;
  /** The ids of one clash group in their new order. */
  /** Saves the re-ranked clash groups (each: the ids of a whole group, first choice first). */
  onSaveOrder: (groups: string[][]) => Promise<void>;
  onExport: (ics: string) => void;
  /** The Google Calendar controls for the export card (they call the API on their own). */
  googleCalendar?: ReactNode;
}) {
  const [selectedDate, setSelectedDate] = useState<string>();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [exported, setExported] = useState<number | null>(null);

  // Re-ranking is a draft: drags and "Make first choice" only change what is shown, and nothing is
  // sent until the person presses Save order (so many changes cost one go, and can be discarded).
  const [draft, setDraft] = useState<string[] | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const savedIds = agenda.map((s) => s.id);
  // The draft follows the agenda when sessions are added or removed meanwhile.
  const agendaIds = draft
    ? [
        ...draft.filter((id) => savedIds.includes(id)),
        ...savedIds.filter((id) => !draft.includes(id)),
      ]
    : savedIds;
  const pendingGroups = draft
    ? changedClashGroups(agenda, savedIds, agendaIds)
    : [];
  const hasDraft = pendingGroups.length > 0;

  useEffect(() => {
    if (!hasDraft) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasDraft]);

  function rankGroup(nextIds: string[]) {
    setDraft(reorderGroup(agendaIds, nextIds));
  }

  async function saveOrder() {
    setSavingOrder(true);
    try {
      await onSaveOrder(pendingGroups);
      setDraft(null);
    } catch {
      // The page shows the error; the draft stays so the person can try again.
    } finally {
      setSavingOrder(false);
    }
  }
  const today = dayKey(now);
  const plannedDays = [
    ...new Set(agenda.map((s) => dayKey(s.startsAt))),
  ].sort();
  const date = selectedDate ?? defaultDate(plannedDays, today);
  // Any day from today (or the first planned day, if earlier) to a month ahead (or the last
  // planned day, if later) can be looked at.
  const range = {
    min: [today, ...plannedDays].sort()[0],
    max: [addMonths(today, PLANNING_MONTHS), ...plannedDays].sort().at(-1)!,
  };

  const dayAgenda = sessionsOnDay(agenda, date);
  const dayBlocks = buildDayBlocks(dayAgenda, agendaIds);
  const stats = planStats(agenda, agendaIds);
  const exportable = exportableSessions(agenda, agendaIds);
  const clashes = clashGroups(agenda, agendaIds).filter((g) => g.length > 1);

  // Nothing changes while offline, while another change is on its way, or once the event is over.
  const isPaused = (session: AgendaSession) =>
    offline || isSaving || savingOrder || session.eventEnded;
  // Ranking and moving need a seat in the session (the server checks the same). Removing does
  // not: a session whose seat is gone must stay removable, or it would sit in its clash group and
  // make every reorder of that group fail.
  const isReadOnly = (session: AgendaSession) =>
    isPaused(session) || session.seat !== "booked";
  const endedTitles = [
    ...new Set(dayAgenda.filter((s) => s.eventEnded).map((s) => s.eventTitle)),
  ];
  const noSeatTitles = agenda
    .filter((s) => s.seat !== "booked" && !s.eventEnded && !s.cancelled)
    .map((s) => s.title);

  // Undo is offered for a few seconds, then the removal is final.
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  function remove(id: string) {
    const session = agenda.find((s) => s.id === id);
    if (!session) return;
    setRemoved({ session });
    onRemove(id);
  }

  function undo() {
    if (!removed) return;
    onRestore(removed.session.id);
    setRemoved(null);
  }

  function goToClash() {
    const first = clashes[0];
    if (!first) return;
    setSelectedDate(dayKey(first[0].startsAt));
    // The group is only on the page once its date is open.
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
    registered: (session) => session.eventRegistered,
    readOnly: isReadOnly,
    removeDisabled: isPaused,
    bookSeatPaused: (session) => offline || isSaving || session.eventEnded,
    eventTitle: (session) => session.eventTitle,
    onRemove: remove,
    seatBlockedReason: (session) => {
      const blocker = bookedSeatBlocking(session, agenda);
      return blocker
        ? `Heads up: it overlaps your seat in ${blocker.title} (${formatRange(blocker.startsAt, blocker.endsAt)}).`
        : undefined;
    },
    overlapsWith: (session) => overlapsInAgenda(session, agenda)[0]?.title,
  };

  const clashDay = clashes[0] ? formatDayShort(clashes[0][0].startsAt) : "";
  const dayLabel = formatDayShort(dayStart(date));
  const canChange = dayBlocks.some((b) => b.kind === "clash") && !offline;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <DateBar
          value={date}
          min={range.min}
          max={range.max}
          today={today}
          markedDays={plannedDays}
          markedLabel="Has sessions in your agenda"
          open={calendarOpen}
          onOpenChange={setCalendarOpen}
          onChange={setSelectedDate}
        />
        {offline ? (
          <Button disabled>Add sessions</Button>
        ) : (
          <Link href={AGENDA_ROUTES.build} className={buttonStyles()}>
            Add sessions
          </Link>
        )}
      </div>

      {actionError && (
        <Alert tone="error" title="We could not save that change">
          {actionError}
        </Alert>
      )}
      {offline && (
        <OfflineBanner savedAt={formatSavedAt(savedAt ?? now, now)} />
      )}
      {endedTitles.length > 0 && <EndedBanner eventTitles={endedTitles} />}
      {noSeatTitles.length > 0 && <NoSeatBanner sessionTitles={noSeatTitles} />}
      {(isSaving || savingOrder) && <SavingNotice />}
      {hasDraft && !savingOrder && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning bg-warning-soft px-3 py-2 text-sm"
        >
          <span className="font-medium">
            Unsaved order: {pendingGroups.length}{" "}
            {pendingGroups.length === 1 ? "clash" : "clashes"} re-ranked. Keep
            changing, then save once.
          </span>
          <span className="flex gap-2">
            <Button
              variant="secondary"
              className="px-3 py-1.5"
              onClick={() => setDraft(null)}
            >
              Discard
            </Button>
            <Button
              className="px-3 py-1.5"
              disabled={offline || isSaving}
              onClick={() => void saveOrder()}
            >
              Save order
            </Button>
          </span>
        </div>
      )}

      {stats.planned === 0 ? (
        <AgendaEmpty buildHref={AGENDA_ROUTES.build} />
      ) : (
        <>
          <AgendaStatsBar stats={stats} />

          {clashes.length > 0 && (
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
            <section
              aria-label={`Agenda for ${formatDayLong(dayStart(date))}`}
              className="min-w-0 space-y-3"
            >
              <h2 className="text-lg font-semibold">
                {formatDayLong(dayStart(date))}
                <span className="ml-2 text-sm font-normal text-muted">
                  {dayAgenda.length}{" "}
                  {dayAgenda.length === 1 ? "session" : "sessions"} planned
                </span>
              </h2>
              {dayBlocks.length === 0 ? (
                <AgendaEmptyDay
                  dayLabel={dayLabel}
                  buildHref={AGENDA_ROUTES.build}
                />
              ) : (
                <AgendaTimeline
                  blocks={dayBlocks}
                  actions={actions}
                  onReorderClash={rankGroup}
                />
              )}
              {canChange && (
                <p className="text-sm text-muted">
                  Keyboard: focus a handle, press{" "}
                  <kbd className="rounded border border-field px-1.5">
                    Space
                  </kbd>{" "}
                  to pick up,{" "}
                  <kbd className="rounded border border-field px-1.5">↑</kbd>{" "}
                  <kbd className="rounded border border-field px-1.5">↓</kbd> to
                  move,{" "}
                  <kbd className="rounded border border-field px-1.5">
                    Space
                  </kbd>{" "}
                  to drop.
                </p>
              )}
            </section>

            <AgendaSidebar
              stats={stats}
              exportCount={exportable.length}
              exported={exported}
              lastSynced={formatSavedAt(savedAt ?? now, now)}
              onDownloadIcs={exportAgenda}
              ticketsHref={links.tickets}
              googleCalendar={googleCalendar}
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
