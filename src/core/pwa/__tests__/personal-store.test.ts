import type { PersistedClient } from "@tanstack/react-query-persist-client";
import { z } from "zod";
import { memoryStorage } from "../__fixtures__/memory-storage";
import {
  createPersonalPersister,
  readCurrentUserId,
  wipePersonalStore,
  writeCurrentUserId,
} from "../personal-store";
import { keyStartsWith, type PersistRule } from "../query-persistence";

const rules: PersistRule[] = [
  {
    name: "agenda",
    matches: keyStartsWith(["agenda"]),
    schema: z.array(z.object({ id: z.string() })),
  },
];

const client = (data: unknown): PersistedClient => ({
  timestamp: Date.now(),
  buster: "b",
  clientState: {
    mutations: [],
    queries: [
      {
        queryKey: ["agenda", "mine"],
        queryHash: '["agenda","mine"]',
        dehydratedAt: 1,
        state: {
          data,
          dataUpdateCount: 1,
          dataUpdatedAt: 1,
          error: null,
          errorUpdateCount: 0,
          errorUpdatedAt: 0,
          fetchFailureCount: 0,
          fetchFailureReason: null,
          fetchMeta: null,
          isInvalidated: false,
          status: "success",
          fetchStatus: "idle",
        },
      },
    ],
  },
});

/** The persister throttles writes by a timer; let it run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("the current-user pointer", () => {
  it("is null until someone is written", async () => {
    const storage = memoryStorage();

    expect(await readCurrentUserId(storage)).toBeNull();
    await writeCurrentUserId("u1", storage);
    expect(await readCurrentUserId(storage)).toBe("u1");
  });
});

describe("wipePersonalStore", () => {
  it("deletes the pointer and every user's record, and nothing else", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    storage.data.set("cache:u1", "{}");
    storage.data.set("cache:u2", "{}");
    storage.data.set("something-else", "keep me");

    await wipePersonalStore(storage);

    expect([...storage.data.keys()]).toEqual(["something-else"]);
  });
});

describe("createPersonalPersister", () => {
  it("saves into the record of its own user while that user is current", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    const persister = createPersonalPersister("u1", rules, storage);

    await persister.persistClient(client([{ id: "s1" }]));
    await flush();

    expect(storage.data.has("cache:u1")).toBe(true);
  });

  it("DROPS a save that arrives after the session ended (the pointer is gone), so a wipe cannot be undone", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    const persister = createPersonalPersister("u1", rules, storage);

    const pending = persister.persistClient(client([{ id: "s1" }]));
    await wipePersonalStore(storage); // the logout, while the save is waiting
    await pending;
    await flush();

    expect(storage.data.size).toBe(0);
  });

  it("drops a save for a user who is no longer the current one (another person signed in)", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u2", storage);
    const persister = createPersonalPersister("u1", rules, storage);

    await persister.persistClient(client([{ id: "s1" }]));
    await flush();

    expect(storage.data.has("cache:u1")).toBe(false);
  });

  it("restores what it saved", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    const persister = createPersonalPersister("u1", rules, storage);
    await persister.persistClient(client([{ id: "s1" }]));
    await flush();

    const restored = await persister.restoreClient();

    expect(restored?.clientState.queries[0].state.data).toEqual([{ id: "s1" }]);
  });

  it("restores nothing for a user with no record", async () => {
    const persister = createPersonalPersister("u1", rules, memoryStorage());

    expect(await persister.restoreClient()).toBeUndefined();
  });

  it("does not hand back stored data that fails the rule's schema", async () => {
    const storage = memoryStorage();
    await writeCurrentUserId("u1", storage);
    const persister = createPersonalPersister("u1", rules, storage);
    await persister.persistClient(client([{ wrong: true }]));
    await flush();

    const restored = await persister.restoreClient();

    expect(restored?.clientState.queries).toEqual([]);
  });
});
