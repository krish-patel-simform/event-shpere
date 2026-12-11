/** @jest-environment jsdom */
import {
  addRecentEvent,
  MAX_RECENT_EVENTS,
  onlySavedEvents,
  parseRecentEvents,
  recentEventPath,
  recordRecentEvent,
  RECENT_EVENTS_KEY,
  type RecentEvent,
} from "../recently-viewed";
import { CACHE_NAMES, isOfflinePagePath } from "../sw-routes";

const event = (slug: string, viewedAt = 1): RecentEvent => ({
  slug,
  title: `Title ${slug}`,
  viewedAt,
});

afterEach(() => {
  localStorage.clear();
  Reflect.deleteProperty(globalThis, "caches");
  jest.restoreAllMocks();
});

describe("recentEventPath", () => {
  it("is a page the service worker saves (the two lists must agree)", () => {
    expect(isOfflinePagePath(recentEventPath("devconf-2027"))).toBe(true);
  });

  it("encodes the slug so it cannot change the path", () => {
    expect(recentEventPath("a/b c")).toBe("/events/a%2Fb%20c");
  });
});

describe("parseRecentEvents", () => {
  it("is an empty list when nothing is stored", () => {
    expect(parseRecentEvents(null)).toEqual([]);
  });

  it("reads a stored list", () => {
    const list = [event("a"), event("b")];
    expect(parseRecentEvents(JSON.stringify(list))).toEqual(list);
  });

  it.each([
    ["broken JSON", "{not json"],
    ["not a list", '{"slug":"a"}'],
    ["a row with a missing field", '[{"slug":"a","viewedAt":1}]'],
    ["a row with the wrong type", '[{"slug":1,"title":"x","viewedAt":1}]'],
  ])("is an empty list for %s, never an error", (_name, stored) => {
    expect(parseRecentEvents(stored)).toEqual([]);
  });
});

describe("addRecentEvent", () => {
  it("puts the newest first", () => {
    const list = addRecentEvent([event("a")], event("b"));

    expect(list.map((item) => item.slug)).toEqual(["b", "a"]);
  });

  it("moves an event that is already there up, instead of listing it twice", () => {
    const list = addRecentEvent([event("a", 1), event("b", 2)], event("b", 3));

    expect(list).toEqual([event("b", 3), event("a", 1)]);
  });

  it("keeps the title and time of the newest visit", () => {
    const list = addRecentEvent([event("a", 1)], {
      slug: "a",
      title: "Renamed",
      viewedAt: 9,
    });

    expect(list).toEqual([{ slug: "a", title: "Renamed", viewedAt: 9 }]);
  });

  it("keeps only the most recent ones", () => {
    let list: RecentEvent[] = [];
    for (let i = 0; i < MAX_RECENT_EVENTS + 3; i++) {
      list = addRecentEvent(list, event(`e${i}`, i));
    }

    expect(list).toHaveLength(MAX_RECENT_EVENTS);
    expect(list[0].slug).toBe(`e${MAX_RECENT_EVENTS + 2}`);
    expect(list.map((item) => item.slug)).not.toContain("e0");
  });
});

describe("recordRecentEvent", () => {
  it("stores the event, newest first, across calls", () => {
    recordRecentEvent({ slug: "a", title: "A" });
    recordRecentEvent({ slug: "b", title: "B" });

    const stored = parseRecentEvents(localStorage.getItem(RECENT_EVENTS_KEY));
    expect(stored.map((item) => item.slug)).toEqual(["b", "a"]);
  });

  it("stores nothing but the public facts of the event", () => {
    recordRecentEvent({ slug: "a", title: "A" });

    const [stored] = parseRecentEvents(localStorage.getItem(RECENT_EVENTS_KEY));
    expect(Object.keys(stored).sort()).toEqual(["slug", "title", "viewedAt"]);
  });

  it("starts over from a damaged value instead of failing", () => {
    localStorage.setItem(RECENT_EVENTS_KEY, "{broken");

    recordRecentEvent({ slug: "a", title: "A" });

    expect(
      parseRecentEvents(localStorage.getItem(RECENT_EVENTS_KEY)),
    ).toHaveLength(1);
  });

  it("does not throw when the browser refuses to store (full disk, private mode)", () => {
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    expect(() => recordRecentEvent({ slug: "a", title: "A" })).not.toThrow();
  });
});

describe("onlySavedEvents", () => {
  function fakeCaches(savedPaths: string[]) {
    const open = jest.fn(async () => ({
      match: async (path: string) =>
        savedPaths.includes(path) ? ({} as Response) : undefined,
    }));
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: { open },
    });
    return open;
  }

  it("keeps the events whose page is saved and drops the others", async () => {
    const open = fakeCaches([recentEventPath("a")]);

    const result = await onlySavedEvents([event("a"), event("b")]);

    expect(result.map((item) => item.slug)).toEqual(["a"]);
    expect(open).toHaveBeenCalledWith(CACHE_NAMES.publicPages);
  });

  it("keeps the order it was given", async () => {
    fakeCaches([recentEventPath("a"), recentEventPath("b")]);

    const result = await onlySavedEvents([event("b"), event("a")]);

    expect(result.map((item) => item.slug)).toEqual(["b", "a"]);
  });

  it("leaves the list as it is when the Cache API is missing", async () => {
    const list = [event("a")];

    expect(await onlySavedEvents(list)).toEqual(list);
  });

  it("leaves the list as it is when reading the cache fails", async () => {
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: {
        open: jest.fn().mockRejectedValue(new Error("blocked")),
      },
    });
    const list = [event("a")];

    expect(await onlySavedEvents(list)).toEqual(list);
  });
});
