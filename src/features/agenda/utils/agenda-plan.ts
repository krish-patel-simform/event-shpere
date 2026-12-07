import type {
  AgendaBlock,
  AgendaSession,
  AgendaStats,
} from "../types/agenda.types";
import { dayKey, durationMinutes } from "./agenda-time";

// The rules of the agenda screens as pure functions, tested without a component.
// The agenda is an ordered list of session ids. That order only matters inside a clash (the
// sessions that overlap): the first of them is the person's first choice, the others are backups.
// Everything else is shown in time order.

const time = (iso: string) => new Date(iso).getTime();

/** Free time shorter than this is not worth showing as a gap. */
const MIN_GAP_MINUTES = 15;

/**
 * What the clash rule needs of a session. The screens' `AgendaSession` and the API's session
 * DTOs both fit, so the server groups clashes with the same code the screens use.
 */
export type Timed = {
  id: string;
  title: string;
  /** ISO. */
  startsAt: string;
  /** ISO. */
  endsAt: string;
  cancelled: boolean;
};

/** Earliest start first; the same start: the shorter first, then A-Z. Returns a new array. */
export function sortByTime<T extends Timed>(sessions: readonly T[]): T[] {
  return [...sessions].sort(
    (a, b) =>
      time(a.startsAt) - time(b.startsAt) ||
      time(a.endsAt) - time(b.endsAt) ||
      a.title.localeCompare(b.title),
  );
}

/** Two sessions overlap when they share some time. One that starts as the other ends does not. */
export function overlaps(a: AgendaSession, b: AgendaSession): boolean {
  return time(a.startsAt) < time(b.endsAt) && time(b.startsAt) < time(a.endsAt);
}

/**
 * The sessions of `agenda` that `session` overlaps. A cancelled session never clashes, and a
 * session never clashes with itself.
 */
export function overlapsInAgenda(
  session: AgendaSession,
  agenda: readonly AgendaSession[],
): AgendaSession[] {
  if (session.cancelled) return [];
  return agenda.filter(
    (other) =>
      other.id !== session.id && !other.cancelled && overlaps(session, other),
  );
}

/** The seat the person already holds that overlaps this session, if any: it blocks booking. */
export function bookedSeatBlocking(
  session: AgendaSession,
  all: readonly AgendaSession[],
): AgendaSession | undefined {
  return all.find(
    (other) =>
      other.id !== session.id &&
      other.seat === "booked" &&
      !other.cancelled &&
      overlaps(session, other),
  );
}

/**
 * Groups of sessions that overlap, in time order. A chain counts as one group (A overlaps B and B
 * overlaps C). Inside a group the sessions follow `order`: first choice first. Cancelled sessions
 * are left out.
 */
export function clashGroups<T extends Timed>(
  sessions: readonly T[],
  order: readonly string[],
): T[][] {
  const rank = new Map(order.map((id, index) => [id, index]));
  const byRank = (a: T, b: T) =>
    (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
    (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER);

  const groups: T[][] = [];
  let group: T[] = [];
  let groupEnd = Number.NEGATIVE_INFINITY;
  for (const session of sortByTime(sessions.filter((s) => !s.cancelled))) {
    if (group.length > 0 && time(session.startsAt) < groupEnd) {
      group.push(session);
      groupEnd = Math.max(groupEnd, time(session.endsAt));
    } else {
      if (group.length > 0) groups.push(group);
      group = [session];
      groupEnd = time(session.endsAt);
    }
  }
  if (group.length > 0) groups.push(group);
  return groups.map((members) => [...members].sort(byRank));
}

function blockStart(block: AgendaBlock): string {
  return block.kind === "session" ? block.session.startsAt : block.startsAt;
}

/** When the person is free again: a clash ends with the first choice. */
function blockFreeFrom(block: AgendaBlock): string {
  if (block.kind === "session") return block.session.endsAt;
  if (block.kind === "clash") return block.sessions[0].endsAt;
  return block.endsAt;
}

/**
 * One day of the agenda as lines: sessions, clash groups and the free time between them, in time
 * order. A cancelled session stays in its place as a line of its own but never makes a clash or a
 * gap.
 */
export function buildDayBlocks(
  sessions: readonly AgendaSession[],
  order: readonly string[],
): AgendaBlock[] {
  const content: AgendaBlock[] = clashGroups(sessions, order).map((group) =>
    group.length === 1
      ? { kind: "session", session: group[0] }
      : {
          kind: "clash",
          sessions: group,
          startsAt: sortByTime(group)[0].startsAt,
          endsAt: new Date(
            Math.max(...group.map((s) => time(s.endsAt))),
          ).toISOString(),
        },
  );
  for (const session of sessions) {
    if (session.cancelled) content.push({ kind: "session", session });
  }
  content.sort((a, b) => time(blockStart(a)) - time(blockStart(b)));

  const blocks: AgendaBlock[] = [];
  let freeFrom: string | undefined;
  for (const block of content) {
    const cancelled = block.kind === "session" && block.session.cancelled;
    if (!cancelled) {
      const start = blockStart(block);
      if (freeFrom !== undefined) {
        const minutes = durationMinutes(freeFrom, start);
        if (minutes >= MIN_GAP_MINUTES) {
          blocks.push({
            kind: "gap",
            startsAt: freeFrom,
            endsAt: start,
            minutes,
          });
        }
      }
      freeFrom = blockFreeFrom(block);
    }
    blocks.push(block);
  }
  return blocks;
}

/** The numbers above the agenda. A backup is planned, but its time and seat are not counted. */
export function planStats(
  sessions: readonly AgendaSession[],
  order: readonly string[],
): AgendaStats {
  const groups = clashGroups(sessions, order);
  const firstChoices = groups.map((group) => group[0]);
  return {
    planned: groups.reduce((total, group) => total + group.length, 0),
    plannedMinutes: firstChoices.reduce(
      (total, session) =>
        total + durationMinutes(session.startsAt, session.endsAt),
      0,
    ),
    seatsBooked: firstChoices.filter((s) => s.seat === "booked").length,
    seatsToBook: firstChoices.filter((s) => s.seat === "open").length,
    clashes: groups.filter((group) => group.length > 1).length,
  };
}

/**
 * What goes into the person's calendar: the first choice of every group, cancelled sessions and
 * backups left out, in time order.
 */
export function exportableSessions(
  sessions: readonly AgendaSession[],
  order: readonly string[],
): AgendaSession[] {
  return sortByTime(clashGroups(sessions, order).map((group) => group[0]));
}

/** The sessions on one IST day, in time order. */
export function sessionsOnDay(
  sessions: readonly AgendaSession[],
  key: string,
): AgendaSession[] {
  return sortByTime(sessions.filter((s) => dayKey(s.startsAt) === key));
}

/** Puts a session at the end of the agenda. A session already in it stays where it is. */
export function addToOrder(order: readonly string[], id: string): string[] {
  return order.includes(id) ? [...order] : [...order, id];
}

export function removeFromOrder(
  order: readonly string[],
  id: string,
): string[] {
  return order.filter((existing) => existing !== id);
}

/** Puts a session back at a place in the agenda (for Undo). A session already in it stays. */
export function insertIntoOrder(
  order: readonly string[],
  id: string,
  index: number,
): string[] {
  if (order.includes(id)) return [...order];
  const next = [...order];
  next.splice(Math.min(Math.max(index, 0), next.length), 0, id);
  return next;
}

/**
 * The new order after a clash group was re-ranked: `nextGroupIds` are the group's sessions in
 * their new order. The group's sessions keep the places they had in the whole list; only which
 * of them sits where changes. So a reorder in one clash never moves a session of another day or
 * another clash.
 */
export function reorderGroup(
  order: readonly string[],
  nextGroupIds: readonly string[],
): string[] {
  const next = [...order];
  const slots = order.flatMap((id, index) =>
    nextGroupIds.includes(id) ? [index] : [],
  );
  slots.forEach((slot, index) => {
    next[slot] = nextGroupIds[index];
  });
  return next;
}

/**
 * The clash groups whose ranking differs between the saved order and a draft order, each as the
 * ids of the whole group in the draft's order. Only these need to be sent when the person saves.
 */
export function changedClashGroups<T extends Timed & { id: string }>(
  sessions: readonly T[],
  savedOrder: readonly string[],
  draftOrder: readonly string[],
): string[][] {
  const saved = clashGroups(sessions, savedOrder).filter((g) => g.length > 1);
  const draft = clashGroups(sessions, draftOrder).filter((g) => g.length > 1);
  const members = (group: readonly T[]) =>
    group
      .map((s) => s.id)
      .sort()
      .join("|");
  return draft.flatMap((group) => {
    const before = saved.find((g) => members(g) === members(group));
    const ids = group.map((s) => s.id);
    return before && before.some((s, i) => s.id !== ids[i]) ? [ids] : [];
  });
}
