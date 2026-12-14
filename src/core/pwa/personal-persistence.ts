import type { QueryClient } from "@tanstack/react-query";
import {
  persistQueryClientRestore,
  persistQueryClientSave,
  persistQueryClientSubscribe,
} from "@tanstack/react-query-persist-client";
import {
  createPersonalPersister,
  idbStorage,
  readCurrentUserId,
  wipePersonalStore,
  writeCurrentUserId,
  type KeyValueStorage,
} from "./personal-store";
import {
  PERSIST_BUSTER,
  PERSIST_MAX_AGE_MS,
  shouldPersistQuery,
  type PersistRule,
} from "./query-persistence";
import { resetSavedPublicLists } from "./saved-public-lists";

// The signed-in user's own data (who they are, their agenda, their tickets), kept on the device so
// it opens offline, and removed the moment the session ends. See query-persistence.ts for WHAT is
// kept and personal-store.ts for WHERE.
//
// One user at a time: the record of whoever was signed in before is deleted before the next person's
// data is saved, so nobody ever finds another person's data.
//
// Keeping data for offline use is an extra. IndexedDB can be missing or blocked (private mode, a full
// disk), and then nothing is kept and the app works as before: nothing here may break a page or a
// logout, so every function below swallows storage failures.

type Deps = {
  queryClient: QueryClient;
  rules: readonly PersistRule[];
  storage?: KeyValueStorage;
};

/** Who is being saved right now, and how to stop it. At most one. */
let active: { userId: string; stop: () => void } | null = null;

// Start, restore and wipe all change the same stored record, so they run one after the other. Two
// calls at once (a component that renders twice, a logout during a start) could otherwise leave a
// saver running after a wipe.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/** Forgets what the PREVIOUS user left in memory (the identity entry is the new user's own). */
function removePersonalQueries(
  queryClient: QueryClient,
  rules: readonly PersistRule[],
) {
  queryClient.removeQueries({
    predicate: (query) =>
      rules.some((rule) => !rule.isIdentity && rule.matches(query.queryKey)),
  });
}

async function keepUser({
  queryClient,
  rules,
  userId,
  storage,
}: Required<Deps> & { userId: string }): Promise<void> {
  if (active?.userId === userId) return;
  active?.stop();
  active = null;

  const previous = await readCurrentUserId(storage);
  if (previous !== null && previous !== userId) {
    await wipePersonalStore(storage);
    removePersonalQueries(queryClient, rules);
  }
  await writeCurrentUserId(userId, storage);

  const persister = createPersonalPersister(userId, rules, storage);
  try {
    await persistQueryClientRestore({
      queryClient,
      persister,
      maxAge: PERSIST_MAX_AGE_MS,
      buster: PERSIST_BUSTER,
      // A restored query must live as long as the stored copy does, or it is forgotten from memory
      // after a few minutes and the next save drops it from the store.
      hydrateOptions: {
        defaultOptions: { queries: { gcTime: PERSIST_MAX_AGE_MS } },
      },
    });
  } catch {
    // Unreadable or invalid: the library already removed it. Start empty.
  }

  // A wipe or another user's start may have happened while we were reading.
  if ((await readCurrentUserId(storage)) !== userId) return;

  const save = {
    queryClient,
    persister,
    buster: PERSIST_BUSTER,
    dehydrateOptions: {
      shouldDehydrateQuery: shouldPersistQuery(rules),
      // Writes are never stored, and never replayed.
      shouldDehydrateMutation: () => false,
    },
  };
  active = { userId, stop: persistQueryClientSubscribe(save) };

  // The subscription only reacts to CHANGES from now on. What is already in memory, above all "who
  // is signed in" (it finished loading before anyone knew whose data to keep), would otherwise not
  // be stored until it changed again, and the app could not open offline as that person.
  await persistQueryClientSave(save);
}

/**
 * Starts keeping `userId`'s data: restores what was stored for them into memory, then saves every
 * change to the allow-listed queries (throttled). Safe to call again for the same user.
 *
 * If the stored record belongs to someone else, that record is deleted FIRST, together with what the
 * previous person left in memory: the new user can never be shown it.
 */
export function startPersonalPersistence({
  queryClient,
  rules,
  userId,
  storage = idbStorage,
}: Deps & { userId: string }): Promise<void> {
  return inOrder(() => keepUser({ queryClient, rules, userId, storage })).catch(
    () => {
      active = null;
    },
  );
}

/**
 * Opening the app with no answer from the server: nobody can say who is signed in, but the device
 * remembers who was. Restores that person's data (it includes who they are, so the page opens as
 * theirs, with their permissions). Returns their id, or null when nothing is stored.
 *
 * Whether they are STILL signed in is not checked, and cannot be: it is exactly what the browser's
 * own cookie says too, which is still there offline.
 */
export async function restoreForOfflineStart({
  queryClient,
  rules,
  storage = idbStorage,
}: Deps): Promise<string | null> {
  try {
    const userId = await readCurrentUserId(storage);
    if (userId === null) return null;
    await startPersonalPersistence({ queryClient, rules, userId, storage });
    return userId;
  } catch {
    return null;
  }
}

/**
 * Ends the keeping and deletes what was kept. Order matters: stop the saver, delete the pointer
 * (a save already waiting in the throttle checks it before it writes), delete the records, and only
 * then empty the memory.
 *
 * - `clearMemory`: also empty React Query's memory (a logout). Not for "the session expired", where
 *   the page still shows what it shows until it is left.
 * - `resetPublicLists`: "always" after a logout (a signed-in admin may have left a copy of the speaker
 *   and venue lists); "ifHadData" when the session simply turned out to be over (only when something
 *   was stored, so every guest visit does not rewrite those lists).
 * The public lists are saved again in the background; nothing waits for that.
 */
export function wipePersonalData({
  queryClient,
  storage = idbStorage,
  clearMemory = true,
  resetPublicLists = "always",
}: {
  queryClient: QueryClient;
  storage?: KeyValueStorage;
  clearMemory?: boolean;
  resetPublicLists?: "always" | "ifHadData";
}): Promise<void> {
  return inOrder(async () => {
    active?.stop();
    active = null;
    let hadData = false;
    try {
      hadData = (await readCurrentUserId(storage)) !== null;
      await wipePersonalStore(storage);
    } catch {
      // Storage is unavailable: there is nothing of ours to delete there.
    }
    // Whatever happened above, the memory is emptied and the lists are reset.
    if (clearMemory) queryClient.clear();
    if (resetPublicLists === "always" || hadData) {
      void resetSavedPublicLists();
    }
  });
}

/** For tests: forget a saver left running by a previous test. */
export function resetPersonalPersistenceForTests() {
  active?.stop();
  active = null;
  queue = Promise.resolve();
}
