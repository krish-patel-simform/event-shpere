import type { AgendaItemDto } from "../schemas/agenda.schemas";
import { clashGroups, sortByTime } from "./agenda-plan";
import { dayKey } from "./agenda-time";

/**
 * The sessions of the person's agenda that start today, in time order, for the dashboard's "My
 * schedule". Today is the IST day (the zone every agenda screen uses), taken from `now`.
 *
 * Where sessions overlap only the first choice is kept (the same rule as the calendar export), and
 * a cancelled session is left out. `items` must be in agenda order, as the API returns them: that
 * order is what ranks a clash.
 */
export function todaysAgenda(
  items: readonly AgendaItemDto[],
  now: string,
): AgendaItemDto[] {
  const today = dayKey(now);
  const order = items.map((item) => item.id);
  const ofToday = items.filter((item) => dayKey(item.startsAt) === today);
  return sortByTime(clashGroups(ofToday, order).map((group) => group[0]));
}
