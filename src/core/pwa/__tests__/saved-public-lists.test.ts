import { resetSavedPublicLists } from "../saved-public-lists";
import { WARM_UP_DATA } from "../sw-routes";

/** Fake saved copies: a list of addresses, and a delete that remembers what it removed. */
function fakeCache(addresses: string[]) {
  const requests = addresses.map(
    (address) =>
      ({ url: new URL(address, "https://eventsphere.test").href }) as Request,
  );
  const deleted: string[] = [];
  return {
    deleted,
    cache: {
      keys: async () => requests,
      delete: async (request: Request) => {
        deleted.push(
          new URL(request.url).pathname + new URL(request.url).search,
        );
        return true;
      },
    },
  };
}

describe("resetSavedPublicLists", () => {
  it("deletes every saved speaker and venue list, whatever its search or page", async () => {
    const { cache, deleted } = fakeCache([
      "/api/venues?page=1&pageSize=12&status=active&sort=name",
      "/api/venues?page=2&pageSize=12&search=pune",
      "/api/speakers?page=1&pageSize=12",
      "/api/speakers",
    ]);

    await resetSavedPublicLists({
      openCache: async () => cache,
      fetchFn: async () => new Response("ok"),
    });

    expect(deleted).toHaveLength(4);
  });

  it("keeps everything else the worker saved (events, one event, states)", async () => {
    const { cache, deleted } = fakeCache([
      "/api/events?page=1&pageSize=12&when=upcoming&sort=soonest",
      "/api/events/slug/summer-fest",
      "/api/states",
      "/api/venues?page=1",
    ]);

    await resetSavedPublicLists({
      openCache: async () => cache,
      fetchFn: async () => new Response("ok"),
    });

    expect(deleted).toEqual(["/api/venues?page=1"]);
  });

  it("asks for the first page of each list again, from the server, so the worker saves the GUEST's answer", async () => {
    const { cache } = fakeCache(["/api/venues?page=1"]);
    const fetchFn = jest.fn<Promise<Response>, [string, RequestInit]>(
      async () => new Response("ok"),
    );

    await resetSavedPublicLists({ openCache: async () => cache, fetchFn });

    const asked = fetchFn.mock.calls.map(([url]) => url);
    expect(asked).toEqual(
      WARM_UP_DATA.filter((url) => /^\/api\/(venues|speakers)\?/.test(url)),
    );
    expect(asked).toHaveLength(2);
    for (const [, init] of fetchFn.mock.calls as unknown as [
      string,
      RequestInit,
    ][]) {
      expect(init.cache).toBe("reload");
      expect(init.credentials).toBe("same-origin");
    }
  });

  it("does not throw when the lists cannot be asked for again (offline)", async () => {
    const { cache } = fakeCache(["/api/venues?page=1"]);

    await expect(
      resetSavedPublicLists({
        openCache: async () => cache,
        fetchFn: () => Promise.reject(new Error("offline")),
      }),
    ).resolves.toBeUndefined();
  });

  it("does not throw when the Cache API is unavailable, and asks for nothing", async () => {
    const fetchFn = jest.fn();

    await expect(
      resetSavedPublicLists({
        openCache: () => Promise.reject(new Error("no caches")),
        fetchFn,
      }),
    ).resolves.toBeUndefined();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
