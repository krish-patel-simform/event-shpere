/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { act } from "react";
import type { NotificationDto } from "../../schemas/notification.schema";
import { notificationQueryKeys } from "../notification-cache";
import { useNotificationsStream } from "../useNotificationsStream";

/** A stand-in for the browser's EventSource that the test can push messages into. */
class FakeEventSource {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  static instances: FakeEventSource[] = [];
  listeners = new Map<string, (event: MessageEvent<string> | Event) => void>();
  closed = false;
  readyState = FakeEventSource.OPEN;
  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(
    name: string,
    fn: (event: MessageEvent<string> | Event) => void,
  ) {
    this.listeners.set(name, fn);
  }
  close() {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }
  emit(name: string, data?: string) {
    this.listeners.get(name)?.(
      data === undefined ? new Event(name) : ({ data } as MessageEvent<string>),
    );
  }
}

const notification: NotificationDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
  type: "registration_confirmed",
  title: "You're registered for Cloud Native Day.",
  body: "",
  createdAt: "2026-12-17T09:00:00.000Z",
  readAt: null,
  isUrgent: false,
};
const message = (unreadCount: number) =>
  JSON.stringify({ notification, unreadCount });

function setup(
  enabled = true,
  onNotification?: (notification: NotificationDto) => void,
) {
  const queryClient = new QueryClient();
  const invalidate = jest
    .spyOn(queryClient, "invalidateQueries")
    .mockResolvedValue(undefined);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    () => useNotificationsStream({ enabled, onNotification }),
    { wrapper },
  );
  return { queryClient, invalidate, ...hook };
}

const latest = () => FakeEventSource.instances.at(-1) as FakeEventSource;

beforeEach(() => {
  FakeEventSource.instances = [];
  (globalThis as unknown as { EventSource: unknown }).EventSource =
    FakeEventSource;
});
afterEach(() => {
  jest.useRealTimers();
  Reflect.deleteProperty(globalThis, "EventSource");
});

describe("useNotificationsStream", () => {
  it("opens ONE connection to the notifications stream", () => {
    setup();

    expect(FakeEventSource.instances).toHaveLength(1);
    expect(latest().url).toBe("/api/me/notifications/stream");
  });

  it("opens nothing when it is switched off", () => {
    setup(false);

    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it("does nothing, and does not crash, where there is no EventSource", () => {
    Reflect.deleteProperty(globalThis, "EventSource");

    expect(() => setup()).not.toThrow();
  });

  it("puts the unread count into the cache and reads the list again for each notification", () => {
    const { queryClient, invalidate } = setup();

    act(() => latest().emit("notification", message(4)));

    expect(queryClient.getQueryData(notificationQueryKeys.unreadCount)).toEqual(
      { count: 4 },
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: notificationQueryKeys.lists,
    });
  });

  describe("the popup callback", () => {
    it("is called once with the notification of each live message", () => {
      const onNotification = jest.fn();
      setup(true, onNotification);

      act(() => latest().emit("notification", message(4)));

      expect(onNotification).toHaveBeenCalledTimes(1);
      expect(onNotification).toHaveBeenCalledWith(notification);
    });

    it("is not called for a message that is not a valid notification event", () => {
      const onNotification = jest.fn();
      setup(true, onNotification);

      act(() => latest().emit("notification", "not json"));
      act(() => latest().emit("notification", "{}"));

      expect(onNotification).not.toHaveBeenCalled();
    });

    it("is not called for a connection opening or closing: only for a notification", () => {
      const onNotification = jest.fn();
      setup(true, onNotification);

      act(() => latest().emit("open"));
      act(() => {
        latest().readyState = FakeEventSource.CLOSED;
        latest().emit("error");
      });

      expect(onNotification).not.toHaveBeenCalled();
    });

    it("still updates the count and the list when the callback throws", () => {
      const onNotification = jest.fn(() => {
        throw new Error("popup failed");
      });
      const { queryClient, invalidate } = setup(true, onNotification);

      expect(() =>
        act(() => latest().emit("notification", message(5))),
      ).not.toThrow();

      expect(
        queryClient.getQueryData(notificationQueryKeys.unreadCount),
      ).toEqual({ count: 5 });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: notificationQueryKeys.lists,
      });
    });

    it("uses the newest callback without opening a new connection", () => {
      const first = jest.fn();
      const second = jest.fn();
      const queryClient = new QueryClient();
      const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
      const { rerender } = renderHook(
        ({ cb }: { cb: (n: NotificationDto) => void }) =>
          useNotificationsStream({ onNotification: cb }),
        { wrapper, initialProps: { cb: first } },
      );

      rerender({ cb: second });
      act(() => latest().emit("notification", message(1)));

      expect(FakeEventSource.instances).toHaveLength(1);
      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledTimes(1);
    });
  });

  it("reads the list and the count again on every connection, to cover what a dropped one missed", () => {
    const { invalidate } = setup();

    act(() => latest().emit("open"));

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: notificationQueryKeys.all,
    });
  });

  it.each(["not json", "{}", JSON.stringify({ notification: { id: 1 } })])(
    "ignores a message that is not a valid notification event (%s)",
    (text) => {
      const { queryClient, invalidate } = setup();

      act(() => latest().emit("notification", text));

      expect(
        queryClient.getQueryData(notificationQueryKeys.unreadCount),
      ).toBeUndefined();
      expect(invalidate).not.toHaveBeenCalled();
    },
  );

  it("closes the connection when the top bar goes away (logout)", () => {
    const { unmount } = setup();
    const source = latest();

    unmount();

    expect(source.closed).toBe(true);
  });

  it("leaves a connection the browser is retrying by itself alone", () => {
    jest.useFakeTimers();
    setup();
    const source = latest();
    source.readyState = FakeEventSource.CONNECTING;

    act(() => source.emit("error"));
    jest.advanceTimersByTime(120_000);

    expect(FakeEventSource.instances).toHaveLength(1);
    expect(source.closed).toBe(false);
  });

  it("opens a new connection itself after the browser gave up, waiting longer each time", () => {
    jest.useFakeTimers();
    const { invalidate } = setup();

    act(() => {
      latest().readyState = FakeEventSource.CLOSED;
      latest().emit("error");
    });
    // The first new try waits 5 s, and the login is renewed by a normal read first.
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: notificationQueryKeys.all,
    });
    act(() => jest.advanceTimersByTime(4_999));
    expect(FakeEventSource.instances).toHaveLength(1);
    act(() => jest.advanceTimersByTime(1));
    expect(FakeEventSource.instances).toHaveLength(2);

    act(() => {
      latest().readyState = FakeEventSource.CLOSED;
      latest().emit("error");
    });
    act(() => jest.advanceTimersByTime(9_999));
    expect(FakeEventSource.instances).toHaveLength(2);
    act(() => jest.advanceTimersByTime(1));
    expect(FakeEventSource.instances).toHaveLength(3);
  });

  it("gives up after a few failed tries, instead of asking forever", () => {
    jest.useFakeTimers();
    setup();

    for (let i = 0; i < 8; i += 1) {
      act(() => {
        latest().readyState = FakeEventSource.CLOSED;
        latest().emit("error");
      });
      act(() => jest.advanceTimersByTime(60_000));
    }

    // The first connection plus 5 new tries.
    expect(FakeEventSource.instances).toHaveLength(6);
  });

  it("starts counting again after a connection that worked", () => {
    jest.useFakeTimers();
    setup();

    act(() => {
      latest().readyState = FakeEventSource.CLOSED;
      latest().emit("error");
    });
    act(() => jest.advanceTimersByTime(5_000));
    act(() => latest().emit("open")); // it worked this time
    act(() => {
      latest().readyState = FakeEventSource.CLOSED;
      latest().emit("error");
    });

    // The wait is the first one again (5 s), not the second (10 s).
    act(() => jest.advanceTimersByTime(5_000));
    expect(FakeEventSource.instances).toHaveLength(3);
  });

  it("does not reconnect after it was closed on purpose", () => {
    jest.useFakeTimers();
    const { unmount } = setup();
    act(() => {
      latest().readyState = FakeEventSource.CLOSED;
      latest().emit("error");
    });

    unmount();
    jest.advanceTimersByTime(120_000);

    expect(FakeEventSource.instances).toHaveLength(1);
  });
});
