/** @jest-environment jsdom */
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { authApiService } from "../../api/auth-api.service";
import type { MeDto } from "../../schemas/auth.schemas";
import { authQueryKeys } from "../useMe";
import {
  askMeOnceWithoutRetry,
  useRetryMeWhileUnreachable,
} from "../useRetryMeWhileUnreachable";

jest.mock("../../api/auth-api.service", () => ({
  authApiService: { getMe: jest.fn() },
}));
const getMe = jest.mocked(authApiService.getMe);

const NETWORK_DOWN = new ApiError(
  0,
  "NETWORK_ERROR",
  "Could not reach the server.",
);
const me = {
  id: "0b0f6a1e-6a0d-4f6e-9a55-1f6f2f0f9a11",
  firstName: "Ananya",
  lastName: "Rao",
  email: "ananya@example.com",
  role: "user",
  permissions: [],
} as unknown as MeDto;

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

/** The connection drops and comes back (the browser's own events). Lets the check it causes finish. */
const reconnect = async () => {
  // Two separate events, as in a browser (batched together React would see no change at all).
  await act(async () => setBrowserOnline(false));
  await act(async () => {
    setBrowserOnline(true);
    await Promise.resolve();
  });
};

beforeEach(() => {
  getMe.mockReset();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "onLine");
  // The offline events above also told React Query it is offline: it must not stay that way.
  onlineManager.setOnline(true);
});

describe("useRetryMeWhileUnreachable", () => {
  it("asks nothing while the server is reachable, even when the connection comes back", async () => {
    renderHook(() => useRetryMeWhileUnreachable(false), { wrapper });

    await reconnect();

    expect(getMe).not.toHaveBeenCalled();
  });

  it("asks ONCE when the browser says the connection is back", async () => {
    getMe.mockRejectedValue(NETWORK_DOWN);
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });
    expect(getMe).not.toHaveBeenCalled();

    await reconnect();

    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("does NOT ask on a timer: however long nothing answers, there are no requests (they used to repeat every 5 s)", async () => {
    jest.useFakeTimers();
    getMe.mockRejectedValue(NETWORK_DOWN);
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });

    await act(async () => {
      await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    });

    expect(getMe).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("does not ask while the browser stays offline", async () => {
    getMe.mockRejectedValue(NETWORK_DOWN);
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });

    await act(async () => setBrowserOnline(false));

    expect(getMe).not.toHaveBeenCalled();
  });

  it("never touches the query while nothing answers (a refetch would reset it to pending)", async () => {
    getMe.mockRejectedValue(NETWORK_DOWN);
    // The state the shell is in: the user was never loaded, the last try had no answer.
    await client
      .fetchQuery({
        queryKey: authQueryKeys.me,
        queryFn: () => Promise.reject(NETWORK_DOWN),
      })
      .catch(() => undefined);
    const before = client.getQueryState(authQueryKeys.me);
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });

    await reconnect();
    await reconnect();

    expect(getMe).toHaveBeenCalledTimes(2);
    expect(client.getQueryState(authQueryKeys.me)).toBe(before);
    expect(client.getQueryState(authQueryKeys.me)?.status).toBe("error");
  });

  it("puts the user straight into the cache when the server answers, without a second request", async () => {
    getMe.mockResolvedValue(me);
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });

    await reconnect();

    expect(client.getQueryData(authQueryKeys.me)).toEqual(me);
    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("lets the query ask again when the server answers with anything else (a guest: 401), so its error is real", async () => {
    // The query itself calls getMe, as in the app. Call 1 = its first try (no answer), call 2 = the
    // check (a 401: the server is reachable), call 3 = the query's own refetch, which records it.
    getMe.mockRejectedValueOnce(NETWORK_DOWN);
    getMe.mockRejectedValue(new ApiError(401, "UNAUTHENTICATED", "Sign in"));
    await client
      .fetchQuery({
        queryKey: authQueryKeys.me,
        queryFn: () => authApiService.getMe(),
      })
      .catch(() => undefined);
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });

    await reconnect();

    expect(getMe.mock.calls.length).toBeGreaterThanOrEqual(3);
    const state = client.getQueryState(authQueryKeys.me);
    expect(state?.status).toBe("error");
    expect((state?.error as ApiError).status).toBe(401);
  });

  it("does not stack checks when one hangs", async () => {
    getMe.mockReturnValue(new Promise(() => {}));
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });

    await reconnect();
    await reconnect();
    await reconnect();

    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("stops when the server is reachable again, and when the component goes away", async () => {
    getMe.mockRejectedValue(NETWORK_DOWN);
    const { rerender, unmount } = renderHook(
      ({ unreachable }) => useRetryMeWhileUnreachable(unreachable),
      { wrapper, initialProps: { unreachable: true } },
    );
    await reconnect();
    expect(getMe).toHaveBeenCalledTimes(1);

    rerender({ unreachable: false });
    await reconnect();
    expect(getMe).toHaveBeenCalledTimes(1);

    rerender({ unreachable: true });
    await reconnect();
    expect(getMe).toHaveBeenCalledTimes(2);
    unmount();
    await reconnect();
    expect(getMe).toHaveBeenCalledTimes(2);
  });

  it("drops an answer that arrives after it was told to stop", async () => {
    let answer: (value: MeDto) => void = () => undefined;
    getMe.mockReturnValue(
      new Promise<MeDto>((resolve) => {
        answer = resolve;
      }),
    );
    const { unmount } = renderHook(() => useRetryMeWhileUnreachable(true), {
      wrapper,
    });
    await reconnect();
    unmount();

    await act(async () => answer(me));

    expect(client.getQueryData(authQueryKeys.me)).toBeUndefined();
  });
});

describe("askMeOnceWithoutRetry (right after the person was restored from the device)", () => {
  // The real app retries a network failure twice; the probe must not.
  const retrying = () =>
    new QueryClient({
      defaultOptions: { queries: { retry: 5, retryDelay: 10_000 } },
    });

  it("asks the server exactly once, even when the app's own rule would retry", async () => {
    client = retrying();
    getMe.mockRejectedValue(NETWORK_DOWN);

    await askMeOnceWithoutRetry(client);

    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("keeps the restored user and records the network failure on the query (the 'known user, no connection' state)", async () => {
    client = retrying();
    client.setQueryData(authQueryKeys.me, me);
    getMe.mockRejectedValue(NETWORK_DOWN);

    await askMeOnceWithoutRetry(client);

    const query = client.getQueryCache().find({ queryKey: authQueryKeys.me })!;
    expect(query.state.data).toEqual(me);
    expect(query.state.error).toBe(NETWORK_DOWN);
    expect(query.state.status).toBe("error");
  });

  it("replaces the restored user with the server's answer when it does answer", async () => {
    client = retrying();
    client.setQueryData(authQueryKeys.me, { ...me, firstName: "Old" });
    getMe.mockResolvedValue(me);

    await askMeOnceWithoutRetry(client);

    expect(client.getQueryData(authQueryKeys.me)).toEqual(me);
  });

  it("never rejects", async () => {
    client = retrying();
    getMe.mockRejectedValue(new ApiError(500, "SERVER", "boom"));

    await expect(askMeOnceWithoutRetry(client)).resolves.toBeUndefined();
  });
});
