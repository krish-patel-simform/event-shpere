import { QueryClient } from "@tanstack/react-query";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import { z } from "zod";
import {
  keepValidStoredQueries,
  keyStartsWith,
  PERSIST_MAX_AGE_MS,
  shouldPersistQuery,
  type PersistRule,
} from "../query-persistence";

const agendaRule: PersistRule = {
  name: "agenda",
  matches: keyStartsWith(["agenda", "mine"]),
  schema: z.array(z.object({ id: z.string() })),
};
const rules = [agendaRule];

function liveQuery(key: readonly unknown[], setup: (c: QueryClient) => void) {
  const client = new QueryClient();
  setup(client);
  return client.getQueryCache().find({ queryKey: key })!;
}

function storedClient(
  queries: PersistedClient["clientState"]["queries"],
): PersistedClient {
  return {
    timestamp: Date.now(),
    buster: "x",
    clientState: { mutations: [], queries },
  };
}

const stored = (
  queryKey: unknown[],
  data: unknown,
  status: "success" | "error" = "success",
) =>
  ({
    queryKey,
    queryHash: JSON.stringify(queryKey),
    dehydratedAt: 1,
    state: {
      data,
      dataUpdateCount: 1,
      dataUpdatedAt: 1000,
      error: status === "error" ? {} : null,
      errorUpdateCount: 0,
      errorUpdatedAt: 0,
      fetchFailureCount: 0,
      fetchFailureReason: null,
      fetchMeta: null,
      isInvalidated: false,
      status,
      fetchStatus: "idle",
    },
  }) as PersistedClient["clientState"]["queries"][number];

describe("PERSIST_MAX_AGE_MS", () => {
  it("is below the longest timer a browser accepts, so React Query's gcTime does not fire at once", () => {
    expect(PERSIST_MAX_AGE_MS).toBeLessThan(2 ** 31 - 1);
  });
});

describe("keyStartsWith", () => {
  const matches = keyStartsWith(["registrations", "tickets"]);

  it("matches the key itself and longer keys that begin with it", () => {
    expect(matches(["registrations", "tickets"])).toBe(true);
    expect(matches(["registrations", "tickets", { page: 2 }])).toBe(true);
  });

  it("does not match a different key, or a shorter one", () => {
    expect(matches(["registrations", "mine", "e1"])).toBe(false);
    expect(matches(["registrations"])).toBe(false);
    expect(matches(["tickets", "registrations"])).toBe(false);
  });
});

describe("shouldPersistQuery: the allow-list (what is saved on the device)", () => {
  const keep = shouldPersistQuery(rules);

  it("keeps a query a rule names, once it has data", () => {
    const query = liveQuery(["agenda", "mine"], (c) =>
      c.setQueryData(["agenda", "mine"], [{ id: "s1" }]),
    );

    expect(keep(query)).toBe(true);
  });

  it("never keeps a query no rule names (payments, profile, anything new)", () => {
    for (const key of [
      ["payments", "history"],
      ["profile"],
      ["agenda", "plannable"],
      ["registrations", "attendees", "e1"],
    ]) {
      const query = liveQuery(key, (c) => c.setQueryData(key, { secret: 1 }));
      expect(keep(query)).toBe(false);
    }
  });

  it("does not keep a query that has no data yet", () => {
    const query = liveQuery(["agenda", "mine"], (c) => {
      void c.prefetchQuery({
        queryKey: ["agenda", "mine"],
        queryFn: () => new Promise(() => {}),
      });
    });

    expect(keep(query)).toBe(false);
  });

  it("keeps a query whose latest refresh FAILED but still holds data: going offline must not erase the stored copy", async () => {
    const client = new QueryClient();
    client.setQueryData(["agenda", "mine"], [{ id: "s1" }]);
    await client
      .fetchQuery({
        queryKey: ["agenda", "mine"],
        queryFn: () => Promise.reject(new Error("offline")),
        retry: false,
        staleTime: 0,
      })
      .catch(() => undefined);
    const query = client
      .getQueryCache()
      .find({ queryKey: ["agenda", "mine"] })!;

    expect(query.state.status).toBe("error");
    expect(query.state.data).toBeDefined();
    expect(keep(query)).toBe(true);
  });
});

describe("keepValidStoredQueries: what comes back from the device is checked first", () => {
  it("keeps a valid stored query", () => {
    const client = storedClient([stored(["agenda", "mine"], [{ id: "s1" }])]);

    expect(
      keepValidStoredQueries(client, rules).clientState.queries,
    ).toHaveLength(1);
  });

  it("drops a query no rule names, even if something put it there", () => {
    const client = storedClient([
      stored(["agenda", "mine"], [{ id: "s1" }]),
      stored(["payments", "history"], [{ card: "4242" }]),
    ]);

    const kept = keepValidStoredQueries(client, rules).clientState.queries;

    expect(kept.map((q) => q.queryKey)).toEqual([["agenda", "mine"]]);
  });

  it("drops data of an old shape (it no longer passes the schema) instead of handing it to the page", () => {
    const client = storedClient([
      stored(["agenda", "mine"], [{ oldField: 1 }]),
    ]);

    expect(keepValidStoredQueries(client, rules).clientState.queries).toEqual(
      [],
    );
  });

  it("brings back a query saved after a failed refresh as a plain finished query with its data", () => {
    const client = storedClient([
      stored(["agenda", "mine"], [{ id: "s1" }], "error"),
    ]);

    const [query] = keepValidStoredQueries(client, rules).clientState.queries;

    expect(query.state.status).toBe("success");
    expect(query.state.error).toBeNull();
    expect(query.state.data).toEqual([{ id: "s1" }]);
    // Still the time it was really fetched: "saved at" stays true.
    expect(query.state.dataUpdatedAt).toBe(1000);
  });

  it("never restores stored writes (mutations)", () => {
    const client = storedClient([]);
    client.clientState.mutations = [
      { mutationKey: ["pay"], state: {} } as never,
    ];

    expect(keepValidStoredQueries(client, rules).clientState.mutations).toEqual(
      [],
    );
  });
});
