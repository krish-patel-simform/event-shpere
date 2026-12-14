/** @jest-environment jsdom */
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { sessionApiService } from "../../api/session-api.service";
import { useGetPublicSession } from "../useGetPublicSession";

jest.mock("../../api/session-api.service", () => ({
  sessionApiService: { getPublic: jest.fn() },
}));
const api = jest.mocked(sessionApiService);

// No retry default here on purpose: useGetPublicSession has its own retry rule, which is under test.
function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient();
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function setBrowserOnline(online: boolean) {
  onlineManager.setOnline(online);
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: online,
  });
}

beforeEach(() => {
  api.getPublic.mockReset();
  setBrowserOnline(false);
});
afterEach(() => {
  setBrowserOnline(true);
  Reflect.deleteProperty(navigator, "onLine");
});

describe("useGetPublicSession while the browser says it is offline", () => {
  it("still sends the request, so the service worker's saved copy can answer", async () => {
    api.getPublic.mockResolvedValue({ title: "Saved session" } as never);

    const { result } = renderHook(
      () => useGetPublicSession("summer-fest", "s1"),
      {
        wrapper,
      },
    );

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(api.getPublic).toHaveBeenCalledWith("summer-fest", "s1");
  });

  it("shows the error at once when nothing answers: no retry can work offline", async () => {
    api.getPublic.mockRejectedValue(
      new ApiError(0, "NETWORK_ERROR", "Could not reach the server."),
    );

    const { result } = renderHook(
      () => useGetPublicSession("summer-fest", "s1"),
      {
        wrapper,
      },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.getPublic).toHaveBeenCalledTimes(1);
  });
});
