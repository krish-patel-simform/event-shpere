/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { act } from "react";
import { pollQueryKeys } from "../poll-cache";
import { usePollsStream } from "../usePollsStream";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";

/** A stand-in for the browser's EventSource that the test can push messages into. */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  listeners = new Map<string, (event: MessageEvent<string>) => void>();
  closed = false;
  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(name: string, fn: (event: MessageEvent<string>) => void) {
    this.listeners.set(name, fn);
  }
  close() {
    this.closed = true;
  }
  emit(name: string, data: string) {
    this.listeners.get(name)?.({ data } as MessageEvent<string>);
  }
}

const poll = {
  id: "33333333-3333-4333-8333-333333333333",
  sessionId: SESSION_ID,
  question: "Favourite?",
  type: "single_choice",
  status: "open",
  showResults: false,
  openedAt: "2026-12-03T10:00:00.000Z",
  closedAt: null,
  createdAt: "2026-12-03T09:00:00.000Z",
  options: [
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", label: "A", sortOrder: 0 },
  ],
  myVote: [],
  results: null,
};

function setup(enabled = true) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => usePollsStream(SESSION_ID, enabled), {
    wrapper,
  });
  return { queryClient, ...hook };
}

beforeEach(() => {
  FakeEventSource.instances = [];
  (globalThis as unknown as { EventSource: unknown }).EventSource =
    FakeEventSource;
});

describe("usePollsStream: a poll's own page", () => {
  const around = {
    event: { id: "e", title: "Summit" },
    session: { id: SESSION_ID, title: "Talk" },
  };

  it("lays each poll over the page entry that is loaded, keeping the event and session", () => {
    const { queryClient } = setup();
    queryClient.setQueryData(pollQueryKeys.detail(poll.id), {
      ...poll,
      ...around,
    });

    act(() =>
      FakeEventSource.instances[0].emit(
        "polls",
        JSON.stringify([{ ...poll, status: "closed", showResults: true }]),
      ),
    );

    expect(queryClient.getQueryData(pollQueryKeys.detail(poll.id))).toEqual({
      ...poll,
      ...around,
      status: "closed",
      showResults: true,
    });
  });

  it("never creates a page entry for a poll whose page is not loaded", () => {
    const { queryClient } = setup();

    act(() =>
      FakeEventSource.instances[0].emit("polls", JSON.stringify([poll])),
    );

    expect(
      queryClient.getQueryData(pollQueryKeys.detail(poll.id)),
    ).toBeUndefined();
  });
});

describe("usePollsStream", () => {
  it("opens one stream for the session and puts each message into the polls cache", () => {
    const { queryClient } = setup();
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.instances[0].url).toBe(
      `/api/sessions/${SESSION_ID}/polls/stream`,
    );

    act(() =>
      FakeEventSource.instances[0].emit("polls", JSON.stringify([poll])),
    );

    expect(queryClient.getQueryData(pollQueryKeys.list(SESSION_ID))).toEqual([
      poll,
    ]);
  });

  it("ignores a message that does not match the schema", () => {
    const { queryClient } = setup();
    act(() =>
      FakeEventSource.instances[0].emit("polls", JSON.stringify([{ id: 1 }])),
    );
    expect(
      queryClient.getQueryData(pollQueryKeys.list(SESSION_ID)),
    ).toBeUndefined();
  });

  it("ignores a message that is not JSON, without throwing, and keeps the list it had", () => {
    const { queryClient } = setup();
    act(() =>
      FakeEventSource.instances[0].emit("polls", JSON.stringify([poll])),
    );

    expect(() =>
      act(() => FakeEventSource.instances[0].emit("polls", "{not json")),
    ).not.toThrow();

    expect(queryClient.getQueryData(pollQueryKeys.list(SESSION_ID))).toEqual([
      poll,
    ]);
  });

  it("closes the stream when the page goes away", () => {
    const { unmount } = setup();
    unmount();
    expect(FakeEventSource.instances[0].closed).toBe(true);
  });

  it("does not open a stream while disabled", () => {
    setup(false);
    expect(FakeEventSource.instances).toHaveLength(0);
  });
});
