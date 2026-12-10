/** @jest-environment jsdom */
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { speakersApiService } from "../../api/speakers-api.service";
import { useGetSpeakerList } from "../useGetSpeakerList";

jest.mock("../../api/speakers-api.service", () => ({
  speakersApiService: { list: jest.fn() },
}));
const api = jest.mocked(speakersApiService);

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

// By default React Query does not even send a request while the browser says it is offline. The
// list may be answered by the service worker's saved copy, so the request must be sent.
beforeEach(() => {
  onlineManager.setOnline(false);
  api.list.mockReset();
});
afterEach(() => onlineManager.setOnline(true));

describe("useGetSpeakerList while the browser says it is offline", () => {
  it("still sends the request, so the saved copy can answer", async () => {
    api.list.mockResolvedValue({ items: [], meta: {} } as never);

    const { result } = renderHook(() => useGetSpeakerList({ pageSize: 12 }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(api.list).toHaveBeenCalledTimes(1);
  });

  it("shows an error at once (not an endless wait) when nothing answers", async () => {
    api.list.mockRejectedValue(
      new ApiError(0, "NETWORK_ERROR", "Could not reach the server."),
    );

    const { result } = renderHook(() => useGetSpeakerList({ pageSize: 12 }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.list).toHaveBeenCalledTimes(1);
  });
});
