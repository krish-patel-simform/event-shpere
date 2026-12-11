import type { Query, QueryKey } from "@tanstack/react-query";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import type { z } from "zod";

type DehydratedQuery = PersistedClient["clientState"]["queries"][number];

// What may be kept on the device for the signed-in user, and how it is checked when it comes back.
// The service worker keeps PUBLIC data only (it cannot tell whose a response is: the session cookie
// is httpOnly). The user's own data is kept by the PAGE, per user, and wiped when the session ends
// (see personal-persistence.ts).
//
// The rule behind it: ALLOW-LIST. A query is kept only if a rule below names it. A new query of any
// feature is NOT kept until someone adds a rule on purpose.

/**
 * How long a stored copy is trusted, and how long a stored query stays in memory. React Query must
 * not forget a restored query before the stored copy expires (its `gcTime` must be at least this),
 * or the next save would drop it from the store. 7 days, like the worker's copies. It must also
 * stay below about 24 days: a longer timer overflows and fires at once.
 */
export const PERSIST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Bump it when the SHAPE of something stored changes (a changed response schema). Stored data with
 * another value is thrown away on restore. The Zod check of each rule is the second net.
 */
export const PERSIST_BUSTER = "personal-v1";

export type PersistRule = {
  /** For messages and tests. */
  name: string;
  /** Does this query key belong to the rule? */
  matches: (queryKey: QueryKey) => boolean;
  /** What the stored `data` must look like: the same schema the API response is parsed with. */
  schema: z.ZodType;
  /**
   * "Who is signed in". Needed to open the app offline, and it is the one entry that is NOT
   * removed from memory when the signed-in user turns out to be someone else (it is already theirs).
   */
  isIdentity?: boolean;
};

/** A matcher for "this key starts with these parts", e.g. `["registrations", "tickets"]`. */
export function keyStartsWith(prefix: readonly unknown[]) {
  return (queryKey: QueryKey) =>
    prefix.length <= queryKey.length &&
    prefix.every((part, index) => queryKey[index] === part);
}

function ruleFor(rules: readonly PersistRule[], queryKey: QueryKey) {
  return rules.find((rule) => rule.matches(queryKey));
}

/**
 * Is this live query one we keep? Any query a rule names that HAS DATA. Not "status is success":
 * while offline a refresh of a saved query fails, and the query becomes `error` with its old data
 * still in it. Saving only successes would then erase the stored copy at the very moment it is
 * needed (each save replaces the whole record).
 */
export function shouldPersistQuery(rules: readonly PersistRule[]) {
  return (query: Query) =>
    query.state.data !== undefined &&
    ruleFor(rules, query.queryKey) !== undefined;
}

function isValidStoredQuery(
  rules: readonly PersistRule[],
  query: DehydratedQuery,
): boolean {
  const rule = ruleFor(rules, query.queryKey);
  return rule !== undefined && rule.schema.safeParse(query.state.data).success;
}

/**
 * A query saved right after a failed refresh carries `status: "error"` and a half-serialized
 * error. What matters is the data it still holds, so it comes back as a plain, finished query (its
 * `dataUpdatedAt` is unchanged, so "saved at" stays true and it is refreshed as soon as it can be).
 */
function asFinishedQuery(query: DehydratedQuery): DehydratedQuery {
  return {
    ...query,
    state: {
      ...query.state,
      status: "success",
      error: null,
      fetchStatus: "idle",
    },
  };
}

/**
 * What comes back from the device is untrusted: another version of the app, or anything else, may
 * have written it. React Query would hydrate it as is (it parses only what it FETCHES). So keep only
 * what a rule names AND still passes the rule's schema; drop the rest, and never restore mutations.
 */
export function keepValidStoredQueries(
  client: PersistedClient,
  rules: readonly PersistRule[],
): PersistedClient {
  return {
    ...client,
    clientState: {
      mutations: [],
      queries: client.clientState.queries
        .filter((query) => isValidStoredQuery(rules, query))
        .map(asFinishedQuery),
    },
  };
}
