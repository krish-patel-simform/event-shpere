import { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { memoryStorage } from "../__fixtures__/memory-storage";
import {
  resetPersonalPersistenceForTests,
  restoreForOfflineStart,
  startPersonalPersistence,
  wipePersonalData,
} from "../personal-persistence";
import {
  readCurrentUserId,
  type KeyValueStorage,
  writeCurrentUserId,
} from "../personal-store";
import {
  keyStartsWith,
  PERSIST_BUSTER,
  PERSIST_MAX_AGE_MS,
  type PersistRule,
} from "../query-persistence";
import { resetSavedPublicLists } from "../saved-public-lists";

jest.mock("../saved-public-lists", () => ({
  resetSavedPublicLists: jest.fn(async () => undefined),
}));
const resetLists = jest.mocked(resetSavedPublicLists);

const rules: PersistRule[] = [
  {
    name: "me",
    isIdentity: true,
    matches: keyStartsWith(["auth", "me"]),
    schema: z.object({ id: z.string() }),
  },
  {
    name: "agenda",
    matches: keyStartsWith(["agenda", "mine"]),
    schema: z.array(z.object({ id: z.string() })),
  },
];

const AGENDA = ["agenda", "mine"];
const ME = ["auth", "me"];

function setup() {
  return {
    queryClient: new QueryClient(),
    storage: memoryStorage(),
    rules,
  };
}

/** Lets the persister's one-second throttle run, and the writes finish. */
const flushSaves = () => jest.advanceTimersByTimeAsync(1_100);

beforeEach(() => {
  jest.useFakeTimers();
  resetLists.mockClear();
});
afterEach(() => {
  resetPersonalPersistenceForTests();
  jest.useRealTimers();
});

describe("startPersonalPersistence: saving", () => {
  it("saves what the rules name, with who it belongs to, and nothing else", async () => {
    const s = setup();
    await startPersonalPersistence({ ...s, userId: "u1" });

    s.queryClient.setQueryData(ME, { id: "u1" });
    s.queryClient.setQueryData(AGENDA, [{ id: "s1" }]);
    s.queryClient.setQueryData(["payments", "history"], [{ card: "4242" }]);
    s.queryClient.setQueryData(["profile"], { phone: "999" });
    await flushSaves();

    expect(await readCurrentUserId(s.storage)).toBe("u1");
    const record = s.storage.data.get("cache:u1") ?? "";
    expect(record).toContain("s1");
    expect(record).toContain('"id":"u1"');
    expect(record).not.toContain("4242");
    expect(record).not.toContain("999");
  });

  it("stores what is ALREADY in memory when it starts, without waiting for the next change (who is signed in loads first)", async () => {
    const s = setup();
    // The shell has the user before anyone knows whose data to keep.
    s.queryClient.setQueryData(ME, { id: "u1" });

    await startPersonalPersistence({ ...s, userId: "u1" });
    await flushSaves();

    const record = s.storage.data.get("cache:u1") ?? "";
    expect(record).toContain('"id":"u1"');
  });

  it("does not store writes (mutations)", async () => {
    const s = setup();
    await startPersonalPersistence({ ...s, userId: "u1" });

    s.queryClient.setQueryData(AGENDA, [{ id: "s1" }]);
    await s.queryClient
      .getMutationCache()
      .build(s.queryClient, {
        mutationKey: ["pay"],
        mutationFn: async () => "secret-payment",
      })
      .execute(undefined);
    await flushSaves();

    expect(s.storage.data.get("cache:u1")).not.toContain("secret-payment");
  });

  it("subscribes once, however many times it is started for the same user", async () => {
    const s = setup();
    const subscribe = jest.spyOn(s.queryClient.getQueryCache(), "subscribe");

    await Promise.all([
      startPersonalPersistence({ ...s, userId: "u1" }),
      startPersonalPersistence({ ...s, userId: "u1" }),
      startPersonalPersistence({ ...s, userId: "u1" }),
    ]);

    expect(subscribe).toHaveBeenCalledTimes(1);
  });
});

/** A stored record that holds an agenda, for the "thrown away" tests. */
const recordWithAnAgenda = (timestamp: number, buster: string) =>
  JSON.stringify({
    timestamp,
    buster,
    clientState: {
      mutations: [],
      queries: [
        {
          queryKey: AGENDA,
          queryHash: JSON.stringify(AGENDA),
          state: {
            data: [{ id: "old-session" }],
            dataUpdatedAt: 1,
            status: "success",
          },
        },
      ],
    },
  });

describe("startPersonalPersistence: restoring", () => {
  async function savedByAnEarlierVisit() {
    const storage = memoryStorage();
    const first = new QueryClient();
    await startPersonalPersistence({
      queryClient: first,
      rules,
      userId: "u1",
      storage,
    });
    first.setQueryData(ME, { id: "u1" });
    first.setQueryData(AGENDA, [{ id: "s1" }]);
    await flushSaves();
    resetPersonalPersistenceForTests(); // the tab was closed
    return storage;
  }

  it("brings the stored data back into a new session (the page opens it offline)", async () => {
    const storage = await savedByAnEarlierVisit();
    const queryClient = new QueryClient();

    await startPersonalPersistence({
      queryClient,
      rules,
      userId: "u1",
      storage,
    });

    expect(queryClient.getQueryData(AGENDA)).toEqual([{ id: "s1" }]);
    expect(queryClient.getQueryData(ME)).toEqual({ id: "u1" });
  });

  it("keeps a restored query in memory as long as the stored copy lives, or the next save would drop it", async () => {
    const storage = await savedByAnEarlierVisit();
    const queryClient = new QueryClient();

    await startPersonalPersistence({
      queryClient,
      rules,
      userId: "u1",
      storage,
    });

    const query = queryClient.getQueryCache().find({ queryKey: AGENDA })!;
    expect(query.gcTime).toBe(PERSIST_MAX_AGE_MS);
  });

  it("keeps the saved time of the copy, so 'saved at' is true", async () => {
    const storage = await savedByAnEarlierVisit();
    const queryClient = new QueryClient();

    await startPersonalPersistence({
      queryClient,
      rules,
      userId: "u1",
      storage,
    });

    const query = queryClient.getQueryCache().find({ queryKey: AGENDA })!;
    expect(query.state.dataUpdatedAt).toBeGreaterThan(0);
  });

  it("throws away a copy made by another version of the app (the buster changed)", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    storage.data.set(
      "cache:u1",
      recordWithAnAgenda(Date.now(), `${PERSIST_BUSTER}-old`),
    );
    const queryClient = new QueryClient();

    await startPersonalPersistence({
      queryClient,
      rules,
      userId: "u1",
      storage,
    });
    await flushSaves();

    expect(queryClient.getQueryData(AGENDA)).toBeUndefined();
    expect(storage.data.get("cache:u1") ?? "").not.toContain("old-session");
  });

  it("throws away a copy that is older than the maximum age", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    storage.data.set(
      "cache:u1",
      recordWithAnAgenda(
        Date.now() - PERSIST_MAX_AGE_MS - 1_000,
        PERSIST_BUSTER,
      ),
    );
    const queryClient = new QueryClient();

    await startPersonalPersistence({
      queryClient,
      rules,
      userId: "u1",
      storage,
    });
    await flushSaves();

    expect(queryClient.getQueryData(AGENDA)).toBeUndefined();
    expect(storage.data.get("cache:u1") ?? "").not.toContain("old-session");
  });

  it("keeps a copy that is not too old and has the current buster (control for the two above)", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    storage.data.set(
      "cache:u1",
      recordWithAnAgenda(Date.now(), PERSIST_BUSTER),
    );
    const queryClient = new QueryClient();

    await startPersonalPersistence({
      queryClient,
      rules,
      userId: "u1",
      storage,
    });

    expect(queryClient.getQueryData(AGENDA)).toEqual([{ id: "old-session" }]);
  });

  it("does not hand the page data that no longer fits its schema", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    storage.data.set(
      "cache:u1",
      JSON.stringify({
        timestamp: Date.now(),
        buster: PERSIST_BUSTER,
        clientState: {
          mutations: [],
          queries: [
            {
              queryKey: AGENDA,
              queryHash: JSON.stringify(AGENDA),
              state: {
                data: [{ renamedField: 1 }],
                dataUpdatedAt: 1,
                status: "success",
              },
            },
          ],
        },
      }),
    );
    const queryClient = new QueryClient();

    await startPersonalPersistence({
      queryClient,
      rules,
      userId: "u1",
      storage,
    });

    expect(queryClient.getQueryData(AGENDA)).toBeUndefined();
  });
});

describe("startPersonalPersistence: a different person signs in", () => {
  it("deletes the previous person's stored record and removes their data from memory first", async () => {
    const s = setup();
    await writeCurrentUserId("alice", s.storage);
    s.storage.data.set("cache:alice", '{"alice":"private agenda"}');
    s.queryClient.setQueryData(AGENDA, [{ id: "alices-session" }]);
    s.queryClient.setQueryData(ME, { id: "bob" }); // already Bob's, fetched just now

    await startPersonalPersistence({ ...s, userId: "bob" });

    expect(s.storage.data.has("cache:alice")).toBe(false);
    expect(await readCurrentUserId(s.storage)).toBe("bob");
    expect(s.queryClient.getQueryData(AGENDA)).toBeUndefined();
    // The identity entry is the new person's own: it stays.
    expect(s.queryClient.getQueryData(ME)).toEqual({ id: "bob" });
  });

  it("never shows the new person the previous person's stored agenda", async () => {
    const s = setup();
    // Alice's data saved by an earlier visit.
    await startPersonalPersistence({ ...s, userId: "alice" });
    s.queryClient.setQueryData(ME, { id: "alice" });
    s.queryClient.setQueryData(AGENDA, [{ id: "alices-session" }]);
    await flushSaves();
    resetPersonalPersistenceForTests();

    const bobsClient = new QueryClient();
    await startPersonalPersistence({
      queryClient: bobsClient,
      rules,
      userId: "bob",
      storage: s.storage,
    });

    expect(bobsClient.getQueryData(AGENDA)).toBeUndefined();
    expect(
      [...s.storage.data.keys()].filter((k) => k.startsWith("cache:")),
    ).not.toContain("cache:alice");
  });
});

describe("wipePersonalData", () => {
  it("empties the store, the memory, and stops saving", async () => {
    const s = setup();
    await startPersonalPersistence({ ...s, userId: "u1" });
    s.queryClient.setQueryData(AGENDA, [{ id: "s1" }]);
    await flushSaves();
    expect(s.storage.data.size).toBeGreaterThan(0);

    await wipePersonalData({ queryClient: s.queryClient, storage: s.storage });
    s.queryClient.setQueryData(AGENDA, [{ id: "after-logout" }]);
    await flushSaves();

    expect(s.storage.data.size).toBe(0);
    expect(s.queryClient.getQueryData(AGENDA)).toBeDefined(); // set AFTER the wipe by this test
    expect(await readCurrentUserId(s.storage)).toBeNull();
  });

  it("a save that was already waiting when the logout happened cannot bring the data back", async () => {
    const s = setup();
    await startPersonalPersistence({ ...s, userId: "u1" });
    s.queryClient.setQueryData(AGENDA, [{ id: "s1" }]); // a save is now waiting in the throttle

    await wipePersonalData({ queryClient: s.queryClient, storage: s.storage });
    await flushSaves();

    expect(s.storage.data.size).toBe(0);
  });

  it("empties React Query's memory by default (a logout)", async () => {
    const s = setup();
    s.queryClient.setQueryData(AGENDA, [{ id: "s1" }]);

    await wipePersonalData({ queryClient: s.queryClient, storage: s.storage });

    expect(s.queryClient.getQueryData(AGENDA)).toBeUndefined();
  });

  it("leaves the memory alone when asked (the session simply expired, the page keeps what it shows)", async () => {
    const s = setup();
    s.queryClient.setQueryData(AGENDA, [{ id: "s1" }]);

    await wipePersonalData({
      queryClient: s.queryClient,
      storage: s.storage,
      clearMemory: false,
    });

    expect(s.queryClient.getQueryData(AGENDA)).toEqual([{ id: "s1" }]);
  });

  it("after a logout, resets the saved speaker and venue lists even if nothing was stored", async () => {
    const s = setup();

    await wipePersonalData({ queryClient: s.queryClient, storage: s.storage });

    expect(resetLists).toHaveBeenCalledTimes(1);
  });

  it("on an ended session, resets those lists only when something had been stored", async () => {
    const s = setup();

    await wipePersonalData({
      queryClient: s.queryClient,
      storage: s.storage,
      clearMemory: false,
      resetPublicLists: "ifHadData",
    });
    expect(resetLists).not.toHaveBeenCalled();

    await writeCurrentUserId("u1", s.storage);
    await wipePersonalData({
      queryClient: s.queryClient,
      storage: s.storage,
      clearMemory: false,
      resetPublicLists: "ifHadData",
    });
    expect(resetLists).toHaveBeenCalledTimes(1);
  });
});

describe("restoreForOfflineStart", () => {
  it("is null when the device remembers nobody", async () => {
    const s = setup();

    expect(await restoreForOfflineStart(s)).toBeNull();
  });

  it("brings back the remembered person, including who they are, and returns their id", async () => {
    const storage = memoryStorage();
    const earlier = new QueryClient();
    await startPersonalPersistence({
      queryClient: earlier,
      rules,
      userId: "u1",
      storage,
    });
    earlier.setQueryData(ME, { id: "u1" });
    earlier.setQueryData(AGENDA, [{ id: "s1" }]);
    await flushSaves();
    resetPersonalPersistenceForTests();

    const queryClient = new QueryClient();
    const id = await restoreForOfflineStart({ queryClient, rules, storage });

    expect(id).toBe("u1");
    expect(queryClient.getQueryData(ME)).toEqual({ id: "u1" });
    expect(queryClient.getQueryData(AGENDA)).toEqual([{ id: "s1" }]);
  });

  it("does not bring back a copy older than the maximum age, and deletes it from the device", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    storage.data.set(
      "cache:u1",
      recordWithAnAgenda(
        Date.now() - PERSIST_MAX_AGE_MS - 1_000,
        PERSIST_BUSTER,
      ),
    );
    const queryClient = new QueryClient();

    await restoreForOfflineStart({ queryClient, rules, storage });
    await flushSaves();

    expect(queryClient.getQueryData(AGENDA)).toBeUndefined();
    expect(storage.data.get("cache:u1") ?? "").not.toContain("old-session");
  });
});

describe("when the browser's storage is unavailable (private mode, blocked)", () => {
  const broken: KeyValueStorage = {
    get: () => Promise.reject(new Error("no storage")),
    set: () => Promise.reject(new Error("no storage")),
    del: () => Promise.reject(new Error("no storage")),
    keys: () => Promise.reject(new Error("no storage")),
  };

  it("starting never throws: the app works, just without offline copies", async () => {
    await expect(
      startPersonalPersistence({
        queryClient: new QueryClient(),
        rules,
        userId: "u1",
        storage: broken,
      }),
    ).resolves.toBeUndefined();
  });

  it("restoring finds nobody", async () => {
    await expect(
      restoreForOfflineStart({
        queryClient: new QueryClient(),
        rules,
        storage: broken,
      }),
    ).resolves.toBeNull();
  });

  it("a logout still succeeds and still empties the memory", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(AGENDA, [{ id: "s1" }]);

    await expect(
      wipePersonalData({ queryClient, storage: broken }),
    ).resolves.toBeUndefined();

    expect(queryClient.getQueryData(AGENDA)).toBeUndefined();
  });
});
