import {
  CACHE_NAMES,
  getCachePolicy,
  WARM_UP_DATA,
  WARM_UP_PAGES,
} from "../sw-routes";
import { warmUpPublicLists, WARM_UP_TIMEOUT_MS } from "../warm-up";

type Saved = { cacheName: string; url: string; body: string };

/** A fake network and fake saved copies, so the test sees what is fetched and what is saved. */
function setup(
  answer: (url: string) => Response | Promise<Response> = () =>
    new Response("ok", { status: 200 }),
) {
  const saved: Saved[] = [];
  const fetched: { url: string; init: RequestInit }[] = [];
  const fetchFn = jest.fn(async (url: string, init: RequestInit) => {
    fetched.push({ url, init });
    return answer(url);
  });
  const openCache = jest.fn(async (cacheName: string) => ({
    put: async (url: RequestInfo | URL, response: Response) => {
      saved.push({ cacheName, url: String(url), body: await response.text() });
    },
  }));
  const timeoutSignal = jest.fn(() => new AbortController().signal);
  return { saved, fetched, fetchFn, openCache, timeoutSignal };
}

describe("warmUpPublicLists", () => {
  it("fetches the three pages and their data and saves each in the right copy", async () => {
    const s = setup();

    await warmUpPublicLists(s);

    expect(s.saved).toEqual(
      expect.arrayContaining([
        ...WARM_UP_PAGES.map((url) =>
          expect.objectContaining({ cacheName: CACHE_NAMES.publicPages, url }),
        ),
        ...WARM_UP_DATA.map((url) =>
          expect.objectContaining({ cacheName: CACHE_NAMES.publicData, url }),
        ),
      ]),
    );
    expect(s.saved).toHaveLength(WARM_UP_PAGES.length + WARM_UP_DATA.length);
  });

  it("asks only public GET addresses that the worker's own rules would allow saving", async () => {
    const s = setup();

    await warmUpPublicLists(s);

    for (const { url } of s.fetched) {
      const policy = getCachePolicy({
        url: new URL(url, "https://eventsphere.test"),
        method: "GET",
        isSameOrigin: true,
        destination: url.startsWith("/api") ? "" : "document",
        hasRscHeader: false,
      });
      expect(["public-pages", "public-data"]).toContain(policy);
    }
  });

  it("saves only a 200 answer: an error answer is never kept", async () => {
    const s = setup((url) =>
      url.startsWith("/api/venues")
        ? new Response("boom", { status: 500 })
        : url === "/speakers"
          ? new Response("gone", { status: 404 })
          : new Response("ok", { status: 200 }),
    );

    await warmUpPublicLists(s);

    const urls = s.saved.map((item) => item.url);
    expect(urls).not.toContain(WARM_UP_DATA[1]);
    expect(urls).not.toContain("/speakers");
    expect(urls).toContain("/events");
  });

  it("one failing address does not stop the others, and nothing throws", async () => {
    const s = setup((url) => {
      if (url === "/venues") throw new Error("offline");
      return new Response("ok", { status: 200 });
    });

    await expect(warmUpPublicLists(s)).resolves.toBeUndefined();

    const urls = s.saved.map((item) => item.url);
    expect(urls).not.toContain("/venues");
    expect(urls).toContain("/events");
    expect(urls).toContain("/speakers");
  });

  it("does not throw when saving itself fails (full storage)", async () => {
    const s = setup();
    s.openCache.mockRejectedValue(new Error("quota"));

    await expect(warmUpPublicLists(s)).resolves.toBeUndefined();
  });

  it("gives every request a time limit, so a slow server cannot hold the install", async () => {
    const s = setup();

    await warmUpPublicLists(s);

    expect(s.timeoutSignal).toHaveBeenCalledTimes(
      WARM_UP_PAGES.length + WARM_UP_DATA.length,
    );
    expect(s.timeoutSignal).toHaveBeenCalledWith(WARM_UP_TIMEOUT_MS);
    for (const { init } of s.fetched) {
      expect(init.signal).toBeDefined();
    }
  });

  it("always asks the server, never the browser's own HTTP cache, so the saved data is new", async () => {
    const s = setup();

    await warmUpPublicLists(s);

    expect(s.fetched).toHaveLength(WARM_UP_PAGES.length + WARM_UP_DATA.length);
    for (const { init } of s.fetched) {
      expect(init.cache).toBe("reload");
    }
  });

  it("replaces an older saved copy with the new answer", async () => {
    const s = setup(() => new Response("new data", { status: 200 }));

    await warmUpPublicLists(s);

    expect(s.saved).not.toHaveLength(0);
    expect(s.saved.every((item) => item.body === "new data")).toBe(true);
  });

  it("sends the same-site cookies like the page's own requests do, and nothing else added", async () => {
    const s = setup();

    await warmUpPublicLists(s);

    for (const { init } of s.fetched) {
      expect(init.credentials).toBe("same-origin");
      expect(init.method).toBeUndefined();
    }
  });
});
