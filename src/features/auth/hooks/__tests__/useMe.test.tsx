/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { shouldRetryQuery } from "@/src/core/api-client/retry-policy";
import { authApiService } from "../../api/auth-api.service";
import { retryMe, useMe } from "../useMe";

jest.mock("../../api/auth-api.service", () => ({
  authApiService: { getMe: jest.fn() },
}));
const getMe = jest.mocked(authApiService.getMe);

const NETWORK_DOWN = new ApiError(
  0,
  "NETWORK_ERROR",
  "Could not reach the server.",
);
const SERVER_ERROR = new ApiError(500, "SERVER", "boom");
const NOT_SIGNED_IN = new ApiError(401, "UNAUTHORIZED", "Not signed in");

/** The app's real default retry rule, with the waits removed so the test is fast. */
function renderMe() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: shouldRetryQuery, retryDelay: 1 } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useMe(), { wrapper });
}

beforeEach(() => getMe.mockReset());

describe("retryMe", () => {
  it("never retries a failure with no answer at all (no network, server down)", () => {
    expect(retryMe(0, NETWORK_DOWN)).toBe(false);
    expect(retryMe(1, NETWORK_DOWN)).toBe(false);
  });

  it("keeps the app's usual rule for everything else", () => {
    for (const error of [SERVER_ERROR, NOT_SIGNED_IN, new Error("x")]) {
      for (const count of [0, 1, 2, 3]) {
        expect(retryMe(count, error)).toBe(shouldRetryQuery(count, error));
      }
    }
  });
});

describe("useMe", () => {
  it("gives up at once on a network failure: the shell is not held on its loading skeleton for seconds", async () => {
    getMe.mockRejectedValue(NETWORK_DOWN);

    const { result } = renderMe();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("still retries a server error (it may pass next time)", async () => {
    getMe.mockRejectedValue(SERVER_ERROR);

    const { result } = renderMe();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(getMe).toHaveBeenCalledTimes(3); // the first try and the usual two retries
  });

  it("does not retry a 401: the person is simply not signed in", async () => {
    getMe.mockRejectedValue(NOT_SIGNED_IN);

    const { result } = renderMe();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(getMe).toHaveBeenCalledTimes(1);
  });
});
