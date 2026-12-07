import type { AgendaSession } from "../types/agenda.types";
import { addMonths, dayKey } from "./agenda-time";

// What the "Build your agenda" page works out from the sessions the API sends: the planning
// window, the days that have sessions, and the search. (Which sessions may be planned at all,
// registered events that are not over, is decided by the server.) Pure functions.

/** How far ahead the programme can be planned. */
export const PLANNING_MONTHS = 1;

/** The first and last day the person can plan: today to one month ahead. */
export function planningWindow(now: string): { from: string; to: string } {
  const from = dayKey(now);
  return { from, to: addMonths(from, PLANNING_MONTHS) };
}

/** The days of the list that have a session, for the dots on the calendar. */
export function daysWithSessions(sessions: readonly AgendaSession[]): string[] {
  return [...new Set(sessions.map((s) => dayKey(s.startsAt)))].sort();
}

/**
 * Search matches the title, a speaker or the hall, ignoring case and the chosen date. An empty
 * query matches nothing (the page shows the chosen day instead).
 */
export function searchSessions(
  query: string,
  sessions: readonly AgendaSession[],
): AgendaSession[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  return sessions.filter((session) =>
    [session.title, session.hall ?? "", ...session.speakers].some((text) =>
      text.toLowerCase().includes(needle),
    ),
  );
}
