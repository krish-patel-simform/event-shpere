import type { AgendaEvent, AgendaSession } from "../types/agenda.types";
import { sortByTime } from "./agenda-plan";
import { addMonths, dayKey } from "./agenda-time";

// What the "Build your agenda" page may show: only sessions of events the person is registered
// for, from today to one month ahead. Pure functions, tested without a component.

/** How far ahead the programme can be planned. */
export const PLANNING_MONTHS = 1;

/** The first and last day the person can plan: today to one month ahead. */
export function planningWindow(now: string): { from: string; to: string } {
  const from = dayKey(now);
  return { from, to: addMonths(from, PLANNING_MONTHS) };
}

function inWindow(session: AgendaSession, from: string, to: string): boolean {
  const key = dayKey(session.startsAt);
  return key >= from && key <= to;
}

/** Sessions of the events the person is registered for, inside the window, in time order. */
export function plannableSessions(
  sessions: readonly AgendaSession[],
  events: readonly AgendaEvent[],
  window: { from: string; to: string },
): AgendaSession[] {
  const registered = new Set(
    events.filter((e) => e.registered).map((e) => e.id),
  );
  return sortByTime(
    sessions.filter(
      (s) => registered.has(s.eventId) && inWindow(s, window.from, window.to),
    ),
  );
}

/** The days of the window that have a session, for the dots on the calendar. */
export function daysWithSessions(
  plannable: readonly AgendaSession[],
): string[] {
  return [...new Set(plannable.map((s) => dayKey(s.startsAt)))].sort();
}

/**
 * Search matches the title, a speaker or the hall, ignoring case and the chosen date. An empty
 * query matches nothing (the page shows the chosen day instead).
 */
export function searchSessions(
  query: string,
  plannable: readonly AgendaSession[],
): AgendaSession[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  return plannable.filter((session) =>
    [session.title, session.hall ?? "", ...session.speakers].some((text) =>
      text.toLowerCase().includes(needle),
    ),
  );
}

/**
 * Registered events that start after the window: their sessions are not searchable yet, and the
 * page says from which day they will be (one month before the event starts).
 */
export function eventsBeyondWindow(
  events: readonly AgendaEvent[],
  window: { from: string; to: string },
): { event: AgendaEvent; appearsFrom: string }[] {
  return events
    .filter((event) => event.registered && dayKey(event.startsAt) > window.to)
    .map((event) => ({
      event,
      appearsFrom: addMonths(dayKey(event.startsAt), -PLANNING_MONTHS),
    }));
}
