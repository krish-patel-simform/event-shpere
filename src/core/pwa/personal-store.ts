import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { Persister } from "@tanstack/react-query-persist-client";
import { createStore, del, get, keys, set, type UseStore } from "idb-keyval";
import { keepValidStoredQueries, type PersistRule } from "./query-persistence";

// Where the signed-in user's own data lives on the device: IndexedDB, one record per user id, and
// one pointer saying whose record is the current one. Only ONE user is ever kept: whoever signs in
// next finds nothing of the previous person (see personal-persistence.ts).

/** The few things the store needs from a storage, so tests use a Map instead of IndexedDB. */
export type KeyValueStorage = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
  keys(): Promise<string[]>;
};

let idbStore: UseStore | undefined;

/** IndexedDB, opened on first use (never on the server, where there is no IndexedDB). */
export const idbStorage: KeyValueStorage = {
  get: (key) => get<string>(key, (idbStore ??= openStore())),
  set: (key, value) => set(key, value, (idbStore ??= openStore())),
  del: (key) => del(key, (idbStore ??= openStore())),
  keys: async () =>
    (await keys((idbStore ??= openStore()))).map((key) => String(key)),
};

function openStore(): UseStore {
  return createStore("eventsphere-personal", "records");
}

/** Whose record is current: the user id, or nothing. */
const POINTER_KEY = "current-user";
const RECORD_PREFIX = "cache:";
const recordKey = (userId: string) => `${RECORD_PREFIX}${userId}`;

export async function readCurrentUserId(
  storage: KeyValueStorage = idbStorage,
): Promise<string | null> {
  return (await storage.get(POINTER_KEY)) ?? null;
}

export function writeCurrentUserId(
  userId: string,
  storage: KeyValueStorage = idbStorage,
): Promise<void> {
  return storage.set(POINTER_KEY, userId);
}

/**
 * Deletes everything of every user. The pointer goes FIRST: a save that was already waiting in the
 * persister's throttle checks it when it finally writes (see below) and finds nobody, so it cannot
 * bring the data back after the wipe.
 */
export async function wipePersonalStore(
  storage: KeyValueStorage = idbStorage,
): Promise<void> {
  await storage.del(POINTER_KEY);
  const records = (await storage.keys()).filter((key) =>
    key.startsWith(RECORD_PREFIX),
  );
  await Promise.all(records.map((key) => storage.del(key)));
}

/**
 * The persister for ONE user: React Query saves its allow-listed cache into that user's record, and
 * restores it from there.
 * - A write happens only while the pointer still names this user. A late write after a logout, or
 *   from a second tab after another person signed in, is dropped.
 * - What is read back is checked against the rules first (keepValidStoredQueries).
 */
export function createPersonalPersister(
  userId: string,
  rules: readonly PersistRule[],
  storage: KeyValueStorage = idbStorage,
): Persister {
  const persister = createAsyncStoragePersister({
    key: recordKey(userId),
    storage: {
      getItem: (key) => storage.get(key).then((value) => value ?? null),
      setItem: async (key, value) => {
        if ((await readCurrentUserId(storage)) !== userId) return;
        await storage.set(key, value);
      },
      removeItem: (key) => storage.del(key),
    },
  });

  return {
    persistClient: persister.persistClient,
    removeClient: persister.removeClient,
    restoreClient: async () => {
      const client = await persister.restoreClient();
      return client ? keepValidStoredQueries(client, rules) : undefined;
    },
  };
}
