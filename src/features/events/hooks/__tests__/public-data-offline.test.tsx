/** @jest-environment jsdom */
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { eventApiService } from "../../api/event-api.service";
import { useGetPublicEvent } from "../useGetPublicEvent";
import { useGetPublicEventList } from "../useGetPublicEventList";

jest.mock("../../api/event-api.service", () => ({
  eventApiService: { getPublic: jest.fn(), listPublic: jest.fn() },
}));
const api = jest.mocked(eventApiService);

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

// By default React Query does not even send a request while the browser says it is offline. These
// pages' data may be answered by the service worker's saved copy, so the request must be sent.
beforeEach(() => {
  onlineManager.setOnline(false);
  api.getPublic.mockReset();
  api.listPublic.mockReset();
});
afterEach(() => onlineManager.setOnline(true));

describe("public event data while the browser says it is offline", () => {
  it("useGetPublicEvent still sends the request, so the saved copy can answer", async () => {
    api.getPublic.mockResolvedValue({ title: "Saved event" } as never);

    const { result } = renderHook(() => useGetPublicEvent("summer-fest"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(api.getPublic).toHaveBeenCalledWith("summer-fest");
  });

  it("useGetPublicEvent shows an error (not an endless wait) when nothing answers", async () => {
    api.getPublic.mockRejectedValue(
      new ApiError(0, "NETWORK_ERROR", "Could not reach the server."),
    );

    const { result } = renderHook(() => useGetPublicEvent("summer-fest"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.getPublic).toHaveBeenCalledTimes(1);
  });

  it("useGetPublicEventList still sends the request, so the saved copy can answer", async () => {
    api.listPublic.mockResolvedValue({ items: [], meta: {} } as never);

    const { result } = renderHook(
      () => useGetPublicEventList({ page: 1, pageSize: 12 } as never),
      { wrapper },
    );

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(api.listPublic).toHaveBeenCalledTimes(1);
  });
});
