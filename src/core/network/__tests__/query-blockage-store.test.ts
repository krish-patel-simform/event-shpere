/** @jest-environment jsdom */
import {
  onlineManager,
  QueryClient,
  QueryObserver,
  type QueryObserverOptions,
} from "@tanstack/react-query";
import { ApiError } from "../../api-client/base-api.service";
import { createQueryBlockageStore, NO_BLOCKAGE } from "../query-blockage-store";

const NETWORK = new ApiError(0, "NETWORK_ERROR", "Could not reach the server.");
const SERVER = new ApiError(500, "INTERNAL_ERROR", "Boom");

let client: QueryClient;
let stops: (() => void)[];

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  stops = [];
});
afterEach(() => {
  stops.forEach((stop) => stop());
  client.clear();
  onlineManager.setOnline(true);
});

/** Puts a query "on screen": an observer is watching it, like a mounted component. */
function showOnScreen(
  options: Partial<QueryObserverOptions> & { queryKey: string[] },
) {
  const observer = new QueryObserver(client, {
    queryFn: () => Promise.resolve("data"),
    ...options,
  } as QueryObserverOptions);
  stops.push(observer.subscribe(() => {}));
  return observer;
}

/** A store being listened to, like OfflineGuard does. */
function watch(now?: () => number) {
  const store = createQueryBlockageStore(client, now);
  stops.push(store.subscribe(() => {}));
  return store;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createQueryBlockageStore", () => {
  it("nothing on screen: nothing is blocked", () => {
    const store = watch();

    expect(store.getSnapshot()).toEqual(NO_BLOCKAGE);
  });

  it("a query that is paused because the browser is offline counts as offline", async () => {
    onlineManager.setOnline(false);
    const store = watch();

    showOnScreen({ queryKey: ["paused"] });
    await settle();

    expect(store.getSnapshot().isOffline).toBe(true);
  });

  it("a query that failed with no answer at all (network error) counts as offline", async () => {
    const store = watch();

    showOnScreen({ queryKey: ["net"], queryFn: () => Promise.reject(NETWORK) });
    await settle();

    expect(store.getSnapshot().isOffline).toBe(true);
  });

  it("a server error (500) is NOT offline: the server did answer", async () => {
    const store = watch();

    showOnScreen({ queryKey: ["500"], queryFn: () => Promise.reject(SERVER) });
    await settle();

    expect(store.getSnapshot().isOffline).toBe(false);
  });

  it("a query that opted out (meta.offlineOk) never counts, like 'who is logged in'", async () => {
    const store = watch();

    showOnScreen({
      queryKey: ["me"],
      queryFn: () => Promise.reject(NETWORK),
      meta: { offlineOk: true },
    });
    await settle();

    expect(store.getSnapshot().isOffline).toBe(false);
  });

  it("a page that ALREADY has its data is never blocked, even if the next refresh fails", async () => {
    client.setQueryData(["loaded"], "old data");
    const store = watch();

    showOnScreen({
      queryKey: ["loaded"],
      queryFn: () => Promise.reject(NETWORK),
    });
    await settle();

    expect(client.getQueryState(["loaded"])?.status).toBe("error");
    expect(store.getSnapshot().isOffline).toBe(false);
  });

  it("a query nobody is looking at any more (not on screen) does not count", async () => {
    const store = watch();

    await client.prefetchQuery({
      queryKey: ["left"],
      queryFn: () => Promise.reject(NETWORK),
    });
    await settle();

    expect(store.getSnapshot().isOffline).toBe(false);
  });

  describe("waiting for a first answer", () => {
    it("remembers when the wait began, and forgets it once the answer arrives", async () => {
      let answer: (value: string) => void = () => {};
      const store = watch(() => 1234);

      showOnScreen({
        queryKey: ["slow"],
        queryFn: () => new Promise<string>((resolve) => (answer = resolve)),
      });
      await settle();
      expect(store.getSnapshot().waitingSince).toBe(1234);
      expect(store.getSnapshot().isOffline).toBe(false); // waiting is not failing

      answer("done");
      await settle();
      expect(store.getSnapshot().waitingSince).toBeNull();
    });

    it("counts from the OLDEST wait when several queries wait", async () => {
      let clock = 100;
      const store = watch(() => clock);

      showOnScreen({
        queryKey: ["first"],
        queryFn: () => new Promise<string>(() => {}),
      });
      await settle();
      clock = 900;
      showOnScreen({
        queryKey: ["second"],
        queryFn: () => new Promise<string>(() => {}),
      });
      await settle();

      expect(store.getSnapshot().waitingSince).toBe(100);
    });
  });

  it("keeps the SAME snapshot object while nothing it reports has changed (React compares by reference)", async () => {
    const store = createQueryBlockageStore(client);
    stops.push(store.subscribe(() => {}));
    showOnScreen({ queryKey: ["ok"] }); // answers fine: nothing blocked, nothing waiting
    await settle();
    const stable = store.getSnapshot();
    expect(stable).toEqual(NO_BLOCKAGE);

    // Cache activity that changes nothing the store reports: a query nobody is looking at.
    client.setQueryData(["unrelated"], 1);
    client.setQueryData(["unrelated"], 2);
    await settle();

    expect(store.getSnapshot()).toBe(stable);
  });

  describe("subject: what the page that cannot load is about", () => {
    it("is null when nobody is blocked, and in the empty state", () => {
      expect(NO_BLOCKAGE.subject).toBeNull();
      expect(watch().getSnapshot().subject).toBeNull();
    });

    it("is the offlineSubject a blocked query names", async () => {
      const store = watch();

      showOnScreen({
        queryKey: ["agenda"],
        queryFn: () => Promise.reject(NETWORK),
        meta: { offlineSubject: "agenda" },
      });
      await settle();

      expect(store.getSnapshot().isOffline).toBe(true);
      expect(store.getSnapshot().subject).toBe("agenda");
    });

    it("is null when the blocked query does not name itself (the general message is used)", async () => {
      const store = watch();

      showOnScreen({ queryKey: ["x"], queryFn: () => Promise.reject(NETWORK) });
      await settle();

      expect(store.getSnapshot().isOffline).toBe(true);
      expect(store.getSnapshot().subject).toBeNull();
    });

    it("also works while the browser is offline and the query is only paused", async () => {
      onlineManager.setOnline(false);
      const store = watch();

      showOnScreen({
        queryKey: ["tickets"],
        meta: { offlineSubject: "tickets" },
      });
      await settle();

      expect(store.getSnapshot().subject).toBe("tickets");
    });

    it("ignores a name on a query that is not blocked (it has its data)", async () => {
      const store = watch();

      showOnScreen({
        queryKey: ["agenda"],
        meta: { offlineSubject: "agenda" },
      });
      await settle();

      expect(store.getSnapshot().isOffline).toBe(false);
      expect(store.getSnapshot().subject).toBeNull();
    });
  });

  it("tells its listeners when something it reports changes", async () => {
    const store = createQueryBlockageStore(client);
    const listener = jest.fn();
    stops.push(store.subscribe(listener));
    const before = store.getSnapshot();

    showOnScreen({ queryKey: ["bad"], queryFn: () => Promise.reject(NETWORK) });
    await settle();

    expect(store.getSnapshot()).not.toBe(before);
    expect(store.getSnapshot().isOffline).toBe(true);
    expect(listener).toHaveBeenCalled();
  });
});
