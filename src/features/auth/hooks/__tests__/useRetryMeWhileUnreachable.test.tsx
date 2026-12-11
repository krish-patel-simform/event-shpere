/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { authApiService } from "../../api/auth-api.service";
import type { MeDto } from "../../schemas/auth.schemas";
import { authQueryKeys } from "../useMe";
import {
  askMeOnceWithoutRetry,
  NETWORK_RETRY_MS,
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

/** Moves the fake clock on and lets the promises it unblocks run. */
const tick = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  getMe.mockReset();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => jest.useRealTimers());

describe("useRetryMeWhileUnreachable", () => {
  it("asks nothing while the server is reachable", async () => {
    renderHook(() => useRetryMeWhileUnreachable(false), { wrapper });

    await tick(NETWORK_RETRY_MS * 5);

    expect(getMe).not.toHaveBeenCalled();
  });

  it("asks again every few seconds while it is not, and keeps asking while nothing answers", async () => {
    getMe.mockRejectedValue(NETWORK_DOWN);
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });

    await tick(NETWORK_RETRY_MS);
    await tick(NETWORK_RETRY_MS);
    await tick(NETWORK_RETRY_MS);

    expect(getMe).toHaveBeenCalledTimes(3);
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

    await tick(NETWORK_RETRY_MS * 2);

    expect(getMe).toHaveBeenCalledTimes(2);
    expect(client.getQueryState(authQueryKeys.me)).toBe(before);
    expect(client.getQueryState(authQueryKeys.me)?.status).toBe("error");
  });

  it("puts the user straight into the cache when the server answers, without a second request", async () => {
    getMe.mockResolvedValue(me);
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });

    await tick(NETWORK_RETRY_MS);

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

    await tick(NETWORK_RETRY_MS);

    expect(getMe).toHaveBeenCalledTimes(3);
    const state = client.getQueryState(authQueryKeys.me);
    expect(state?.status).toBe("error");
    expect((state?.error as ApiError).status).toBe(401);
  });

  it("does not stack checks when one hangs for longer than the interval", async () => {
    getMe.mockReturnValue(new Promise(() => {}));
    renderHook(() => useRetryMeWhileUnreachable(true), { wrapper });

    await tick(NETWORK_RETRY_MS * 4);

    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("stops when the server is reachable again, and when the component goes away", async () => {
    getMe.mockRejectedValue(NETWORK_DOWN);
    const { rerender, unmount } = renderHook(
      ({ unreachable }) => useRetryMeWhileUnreachable(unreachable),
      { wrapper, initialProps: { unreachable: true } },
    );
    await tick(NETWORK_RETRY_MS);
    expect(getMe).toHaveBeenCalledTimes(1);

    rerender({ unreachable: false });
    await tick(NETWORK_RETRY_MS * 3);
    expect(getMe).toHaveBeenCalledTimes(1);

    rerender({ unreachable: true });
    await tick(NETWORK_RETRY_MS);
    expect(getMe).toHaveBeenCalledTimes(2);
    unmount();
    await tick(NETWORK_RETRY_MS * 3);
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
    await tick(NETWORK_RETRY_MS);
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
