import { z } from "zod";
import { CACHE_NAMES } from "./sw-routes";

// The events the user opened lately, kept in localStorage so the /offline page can list them.
//
// What is stored: only the public facts of a PUBLIC event (its link name and title). Nothing
// personal, so it needs no clearing on logout. It is the same kind of thing a browser's own history
// holds. It is a hint for navigation, not a copy of the event: the page itself is saved by the
// service worker (see sw-routes.ts), and the list only offers pages that really are saved.

export const RECENT_EVENTS_KEY = "eventsphere:recently-viewed-events";

/** The list keeps this many; older ones fall off. */
export const MAX_RECENT_EVENTS = 8;

const recentEventSchema = z.object({
  slug: z.string().min(1),
  title: z.string().min(1),
  viewedAt: z.number(),
});

export type RecentEvent = z.infer<typeof recentEventSchema>;

/** The saved page of an event. Must match the public page allow-list in sw-routes.ts. */
export function recentEventPath(slug: string): string {
  return `/events/${encodeURIComponent(slug)}`;
}

/**
 * Reads the stored text. Anything wrong with it (nothing stored, broken JSON, a shape from an
 * older version, a hand-edited value) gives an empty list: this is a convenience and must never
 * break a page.
 */
export function parseRecentEvents(stored: string | null): RecentEvent[] {
  if (!stored) return [];
  try {
    const parsed = z.array(recentEventSchema).safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** Puts the event first. An event already in the list moves up instead of appearing twice. */
export function addRecentEvent(
  list: readonly RecentEvent[],
  entry: RecentEvent,
): RecentEvent[] {
  return [entry, ...list.filter((item) => item.slug !== entry.slug)].slice(
    0,
    MAX_RECENT_EVENTS,
  );
}

/** Remembers that the user opened this event. Never throws (storage may be full or blocked). */
export function recordRecentEvent(event: { slug: string; title: string }) {
  try {
    const list = parseRecentEvents(localStorage.getItem(RECENT_EVENTS_KEY));
    const next = addRecentEvent(list, { ...event, viewedAt: Date.now() });
    localStorage.setItem(RECENT_EVENTS_KEY, JSON.stringify(next));
  } catch {
    // Private mode or a full disk: the list is a convenience, so do nothing.
  }
}

/**
 * Keeps only the events whose page is in the service worker's saved copies. A page can be missing
 * (the first visit, before the worker took control; or the browser cleared its storage), and a
 * link to it would only show the offline page again.
 *
 * Without the Cache API (an insecure page, an old browser) nothing can be checked, so the list is
 * left as it is.
 */
export async function onlySavedEvents(
  events: readonly RecentEvent[],
): Promise<RecentEvent[]> {
  if (typeof caches === "undefined") return [...events];
  try {
    const cache = await caches.open(CACHE_NAMES.publicPages);
    const found = await Promise.all(
      events.map(async (event) =>
        (await cache.match(recentEventPath(event.slug))) ? event : null,
      ),
    );
    return found.filter((event): event is RecentEvent => event !== null);
  } catch {
    return [...events];
  }
}
