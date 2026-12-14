import { refreshSavedPages, REFRESH_TIMEOUT_MS } from "../refresh-saved-pages";

const at = (path: string) =>
  ({ url: new URL(path, "https://eventsphere.test").href }) as Request;

/** Fake saved copies: the addresses in it, and a record of what is put back. */
function fakeCache(paths: string[]) {
  const puts: { url: string; body: string }[] = [];
  return {
    puts,
    cache: {
      keys: async () => paths.map(at),
      put: async (request: RequestInfo | URL, response: Response) => {
        puts.push({
          url: (request as Request).url,
          body: await response.text(),
        });
      },
    },
  };
}

const pathOf = (url: string) => new URL(url).pathname;

describe("refreshSavedPages", () => {
  it("fetches every saved page again and replaces the copy with the new answer", async () => {
    const { cache, puts } = fakeCache([
      "/events",
      "/venues",
      "/events/summer-fest",
    ]);
    const fetchFn = jest.fn(
      async (url: string) => new Response(`new ${pathOf(url)}`),
    );

    await refreshSavedPages({ openCache: async () => cache, fetchFn });

    expect(puts.map((p) => p.body).sort()).toEqual([
      "new /events",
      "new /events/summer-fest",
      "new /venues",
    ]);
  });

  it("asks the SERVER, never the browser's own HTTP cache, with the same-site cookies and a time limit", async () => {
    const { cache } = fakeCache(["/events"]);
    const fetchFn = jest.fn(async () => new Response("ok"));
    const timeoutSignal = jest.fn(() => new AbortController().signal);

    await refreshSavedPages({
      openCache: async () => cache,
      fetchFn,
      timeoutSignal,
    });

    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.cache).toBe("reload");
    expect(init.credentials).toBe("same-origin");
    expect(init.signal).toBeDefined();
    expect(timeoutSignal).toHaveBeenCalledWith(REFRESH_TIMEOUT_MS);
  });

  it("keeps the old copy of a page that cannot be fetched now (offline): better than none", async () => {
    const { cache, puts } = fakeCache(["/events", "/venues"]);
    const fetchFn = jest.fn(async (url: string) => {
      if (pathOf(url) === "/venues") throw new Error("offline");
      return new Response("new");
    });

    await refreshSavedPages({ openCache: async () => cache, fetchFn });

    expect(puts.map((p) => pathOf(p.url))).toEqual(["/events"]);
  });

  it("replaces a copy only with a 200 answer: an error page never overwrites a good one", async () => {
    const { cache, puts } = fakeCache(["/events", "/venues", "/speakers"]);
    const fetchFn = jest.fn(async (url: string) => {
      if (pathOf(url) === "/events") return new Response("x", { status: 500 });
      if (pathOf(url) === "/venues") return new Response("x", { status: 404 });
      return new Response("good");
    });

    await refreshSavedPages({ openCache: async () => cache, fetchFn });

    expect(puts.map((p) => pathOf(p.url))).toEqual(["/speakers"]);
  });

  it("leaves alone anything in there that is not a page the worker may save", async () => {
    const { cache, puts } = fakeCache([
      "/dashboard",
      "/events/e1/checkout/p1",
      "/events",
    ]);
    const fetchFn = jest.fn(async () => new Response("new"));

    await refreshSavedPages({ openCache: async () => cache, fetchFn });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(puts.map((p) => pathOf(p.url))).toEqual(["/events"]);
  });

  it("does nothing when nothing is saved (the first install)", async () => {
    const { cache } = fakeCache([]);
    const fetchFn = jest.fn();

    await refreshSavedPages({ openCache: async () => cache, fetchFn });

    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("never throws, even when the Cache API is unavailable", async () => {
    await expect(
      refreshSavedPages({
        openCache: () => Promise.reject(new Error("no caches")),
        fetchFn: jest.fn(),
      }),
    ).resolves.toBeUndefined();
  });
});
