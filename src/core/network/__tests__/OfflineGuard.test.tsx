/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
  useQuery,
  type QueryClient as QueryClientType,
} from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../api-client/base-api.service";
import { OfflineGuard, SLOW_AFTER_MS } from "../OfflineGuard";

const NETWORK = new ApiError(0, "NETWORK_ERROR", "Could not reach the server.");

/** A page with one query: shows its data, or "skeleton" while it has none. */
function Page({
  queryFn,
  offlineOk = false,
  subject,
  refetchOnReconnect = true,
}: {
  queryFn: () => Promise<string>;
  offlineOk?: boolean;
  /** Off: React Query will not ask again by itself when the connection returns (only the guard can). */
  refetchOnReconnect?: boolean;
  /** What the page is about, for the message ("agenda": "Your agenda isn't saved on this device yet"). */
  subject?: string;
}) {
  const { data } = useQuery({
    queryKey: ["page"],
    queryFn,
    retry: false,
    refetchOnReconnect,
    meta: {
      ...(offlineOk ? { offlineOk: true } : {}),
      ...(subject ? { offlineSubject: subject } : {}),
    },
  });
  return <p>{data ?? "skeleton"}</p>;
}

function renderGuarded(ui: React.ReactElement): QueryClientType {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <OfflineGuard>{ui}</OfflineGuard>
    </QueryClientProvider>,
  );
  return client;
}

const isHidden = (text: string) =>
  screen.getByText(text).closest("[hidden]") !== null;

/** The browser says it is offline or online, as it does with its own events. */
function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

/** The connection drops and comes back: what the guard reacts to (see useOnReconnect). */
function reconnect() {
  // In a browser these are two separate events; the offline one is flushed first so the page
  // really sees the connection go away and then come back.
  act(() => setBrowserOnline(false));
  act(() => setBrowserOnline(true));
}

afterEach(() => {
  onlineManager.setOnline(true);
  Reflect.deleteProperty(navigator, "onLine");
  jest.useRealTimers();
});

describe("OfflineGuard", () => {
  it("shows the page normally while it loads and when it has loaded", async () => {
    renderGuarded(<Page queryFn={() => Promise.resolve("Hello")} />);

    expect(isHidden("skeleton")).toBe(false);
    expect(await screen.findByText("Hello")).toBeVisible();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  describe("the browser is offline: the request is paused, which used to mean a skeleton for ever", () => {
    it("shows the offline message instead, and keeps the page (hidden) running underneath", async () => {
      onlineManager.setOnline(false);
      renderGuarded(<Page queryFn={() => Promise.resolve("Hello")} />);

      expect(await screen.findByText("You're offline")).toBeVisible();
      expect(isHidden("skeleton")).toBe(true);
    });

    it("brings the page back by itself when the connection returns, with no reload", async () => {
      onlineManager.setOnline(false);
      renderGuarded(<Page queryFn={() => Promise.resolve("Hello")} />);
      await screen.findByText("You're offline");

      act(() => onlineManager.setOnline(true));

      expect(await screen.findByText("Hello")).toBeVisible();
      expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
    });
  });

  describe("the request failed with no answer at all", () => {
    it("shows the offline message instead of the skeleton", async () => {
      renderGuarded(<Page queryFn={() => Promise.reject(NETWORK)} />);

      expect(await screen.findByText("You're offline")).toBeVisible();
      expect(isHidden("skeleton")).toBe(true);
    });

    it("'Try again' asks again, and the page appears when it works", async () => {
      const queryFn = jest
        .fn<Promise<string>, []>()
        .mockRejectedValueOnce(NETWORK)
        .mockResolvedValue("Hello");
      renderGuarded(<Page queryFn={queryFn} />);

      await userEvent.click(
        await screen.findByRole("button", { name: "Try again" }),
      );

      expect(await screen.findByText("Hello")).toBeVisible();
      expect(queryFn).toHaveBeenCalledTimes(2);
      expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
    });

    it("asks again ONCE when the browser says the connection is back (useOnReconnect), with no click, even for a query that would not refetch by itself", async () => {
      jest.useFakeTimers();
      const queryFn = jest
        .fn<Promise<string>, []>()
        .mockRejectedValueOnce(NETWORK)
        .mockResolvedValue("Hello");
      // React Query is told NOT to refetch on reconnect, so only the guard can ask again.
      renderGuarded(<Page queryFn={queryFn} refetchOnReconnect={false} />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText("You're offline")).toBeVisible();
      expect(queryFn).toHaveBeenCalledTimes(1);

      reconnect();
      await act(async () => {
        // React Query tells the screen about the answer with a timer, frozen by the fake clock.
        await jest.advanceTimersByTimeAsync(100);
      });

      expect(queryFn).toHaveBeenCalledTimes(2);
      expect(await screen.findByText("Hello")).toBeVisible();
      expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
    });

    it("sends ONE request when the connection comes back, not two: it joins the one React Query already sends", async () => {
      jest.useFakeTimers();
      const queryFn = jest
        .fn<Promise<string>, []>()
        .mockRejectedValueOnce(NETWORK)
        .mockReturnValue(new Promise(() => {}));
      // React Query's own refetch on reconnect is ON here (the app's default).
      renderGuarded(<Page queryFn={queryFn} />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(queryFn).toHaveBeenCalledTimes(1);

      reconnect();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(100);
      });

      // One failed try, one request for the connection coming back. Not a third.
      expect(queryFn).toHaveBeenCalledTimes(2);
    });

    it("does NOT ask on a timer: however long the person stays offline, there are no further requests", async () => {
      // It used to ask every 5 seconds for ever, so the network log filled with failures.
      jest.useFakeTimers();
      const queryFn = jest.fn<Promise<string>, []>(() =>
        Promise.reject(NETWORK),
      );
      renderGuarded(<Page queryFn={queryFn} />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(queryFn).toHaveBeenCalledTimes(1);

      await act(async () => {
        await jest.advanceTimersByTimeAsync(60 * 60 * 1000); // an hour
      });

      expect(queryFn).toHaveBeenCalledTimes(1);
      expect(screen.getByText("You're offline")).toBeVisible();
    });

    it("the connection coming back while the page is NOT held back never shows the offline message", async () => {
      jest.useFakeTimers();
      const queryFn = jest.fn(() => Promise.resolve("Hello"));
      renderGuarded(<Page queryFn={queryFn} />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(100);
      });
      expect(screen.getByText("Hello")).toBeVisible();

      reconnect();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(100);
      });

      // (React Query itself may refresh a stale query when the connection returns; the guard
      // must not put its message over a page that has its data.)
      expect(screen.getByText("Hello")).toBeVisible();
      expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
    });

    it("keeps the offline message on screen while 'Try again' runs, instead of flashing the skeleton", async () => {
      // Asking again puts a query that never had data back to "pending". Without care the message
      // would vanish for the length of every retry and come back when it fails (seen in Chrome:
      // the message and the skeleton took turns every few seconds).
      jest.useFakeTimers();
      const queryFn = jest
        .fn<Promise<string>, []>()
        .mockRejectedValueOnce(NETWORK)
        .mockReturnValue(new Promise(() => {}));
      renderGuarded(<Page queryFn={queryFn} />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText("You're offline")).toBeVisible();

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        // React Query tells the screen with a timer, one hop per layer: let them all run.
        await jest.advanceTimersByTimeAsync(100);
      });

      expect(queryFn).toHaveBeenCalledTimes(2);
      expect(screen.getByText("You're offline")).toBeVisible();
      expect(isHidden("skeleton")).toBe(true);
    });

    it("shows 'Try again' as working while the retry runs, and not again until it has finished", async () => {
      jest.useFakeTimers();
      const queryFn = jest
        .fn<Promise<string>, []>()
        .mockRejectedValueOnce(NETWORK)
        .mockReturnValue(new Promise(() => {}));
      renderGuarded(<Page queryFn={queryFn} />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        await jest.advanceTimersByTimeAsync(100);
      });
      expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();

      // A hanging retry is not stacked with another one, however often the browser says "online".
      reconnect();
      reconnect();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(30_000);
      });
      expect(queryFn).toHaveBeenCalledTimes(2);
    });

    it("'Try again' recovers even if React Query MISSED the browser coming back online (it trusts the browser's own flag)", async () => {
      // React Query believes it is offline (it heard "offline" and never heard "online"), while
      // the browser itself says it is online: jsdom's navigator.onLine is true.
      onlineManager.setOnline(false);
      renderGuarded(<Page queryFn={() => Promise.resolve("Hello")} />);
      await screen.findByText("You're offline");

      await userEvent.click(screen.getByRole("button", { name: "Try again" }));

      expect(await screen.findByText("Hello")).toBeVisible();
      expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
    });

    it("a person's own page that was never stored says so, instead of the general text", async () => {
      renderGuarded(
        <Page queryFn={() => Promise.reject(NETWORK)} subject="agenda" />,
      );

      expect(
        await screen.findByText(
          "Nothing of your agenda is saved on this device yet. Open this page once while you're online and it will be available offline.",
        ),
      ).toBeVisible();
      expect(
        screen.queryByText(/Pages you have already visited/),
      ).not.toBeInTheDocument();
    });

    it("keeps saying so while its own retry runs (the message does not turn general for a moment)", async () => {
      jest.useFakeTimers();
      const queryFn = jest
        .fn<Promise<string>, []>()
        .mockRejectedValueOnce(NETWORK)
        .mockReturnValue(new Promise(() => {}));
      renderGuarded(<Page queryFn={queryFn} subject="tickets" />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        await jest.advanceTimersByTimeAsync(100);
      });

      expect(queryFn).toHaveBeenCalledTimes(2);
      expect(
        screen.getByText(/Nothing of your tickets is saved on this device yet/),
      ).toBeVisible();
    });

    it("a page that does not name itself keeps the general text", async () => {
      renderGuarded(<Page queryFn={() => Promise.reject(NETWORK)} />);

      expect(
        await screen.findByText(
          /Pages you have already visited stay available/,
        ),
      ).toBeVisible();
    });

    it("has no link: the user is never sent anywhere, and nothing reloads", async () => {
      renderGuarded(<Page queryFn={() => Promise.reject(NETWORK)} />);
      await screen.findByText("You're offline");

      expect(screen.queryAllByRole("link")).toHaveLength(0);
    });
  });

  it("a server error (500) is not an offline problem: the page keeps its own error handling", async () => {
    renderGuarded(
      <Page queryFn={() => Promise.reject(new ApiError(500, "X", "Boom"))} />,
    );

    await act(async () => {});
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
    expect(isHidden("skeleton")).toBe(false);
  });

  it("a page that already has its data stays on screen when a refresh fails", async () => {
    const client = renderGuarded(
      <Page queryFn={() => Promise.resolve("Hello")} />,
    );
    await screen.findByText("Hello");

    await act(async () => {
      client.setQueryDefaults(["page"], {
        queryFn: () => Promise.reject(NETWORK),
      });
      await client.refetchQueries({ queryKey: ["page"] });
    });

    expect(screen.getByText("Hello")).toBeVisible();
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
  });

  it("a query that opted out (like 'who is logged in') never hides the page", async () => {
    renderGuarded(<Page offlineOk queryFn={() => Promise.reject(NETWORK)} />);

    await act(async () => {});
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
    expect(isHidden("skeleton")).toBe(false);
  });

  describe("a weak connection: the browser says online and the request never answers", () => {
    it("waits, then says it is taking too long once SLOW_AFTER_MS has passed", async () => {
      jest.useFakeTimers();
      renderGuarded(<Page queryFn={() => new Promise<string>(() => {})} />);

      act(() => jest.advanceTimersByTime(SLOW_AFTER_MS - 1000));
      expect(
        screen.queryByText("This is taking too long"),
      ).not.toBeInTheDocument();
      expect(isHidden("skeleton")).toBe(false);

      act(() => jest.advanceTimersByTime(1000));
      expect(screen.getByText("This is taking too long")).toBeVisible();
      expect(isHidden("skeleton")).toBe(true);
    });

    it("does NOT ask again while it is only slow: that would restart the request that is still running", async () => {
      jest.useFakeTimers();
      const queryFn = jest.fn(() => new Promise<string>(() => {}));
      renderGuarded(<Page queryFn={queryFn} />);

      await act(async () => {
        await jest.advanceTimersByTimeAsync(SLOW_AFTER_MS + 30_000);
      });
      // Even the browser saying "online" again must not restart a request that is still running.
      reconnect();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(100);
      });

      expect(screen.getByText("This is taking too long")).toBeVisible();
      expect(queryFn).toHaveBeenCalledTimes(1);
    });

    it("shows the page as soon as the answer finally arrives", async () => {
      jest.useFakeTimers();
      let answer: (value: string) => void = () => {};
      renderGuarded(
        <Page
          queryFn={() => new Promise<string>((resolve) => (answer = resolve))}
        />,
      );
      act(() => jest.advanceTimersByTime(SLOW_AFTER_MS));
      expect(screen.getByText("This is taking too long")).toBeVisible();

      await act(async () => {
        answer("Hello");
        // React Query tells the screen about the answer with a timer, frozen by the fake clock.
        await jest.advanceTimersByTimeAsync(0);
      });

      expect(screen.getByText("Hello")).toBeVisible();
      expect(
        screen.queryByText("This is taking too long"),
      ).not.toBeInTheDocument();
    });
  });
});
