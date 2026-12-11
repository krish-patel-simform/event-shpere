/** @jest-environment jsdom */
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { stateApiService } from "../../api/state-api.service";
import { useGetStateList } from "../useGetStateList";

jest.mock("../../api/state-api.service", () => ({
  stateApiService: { list: jest.fn() },
}));
const api = jest.mocked(stateApiService);

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  api.list.mockReset();
  onlineManager.setOnline(false);
});
afterEach(() => onlineManager.setOnline(true));

describe("useGetStateList while the browser says it is offline", () => {
  it("still sends the request, so the service worker's saved copy can answer", async () => {
    api.list.mockResolvedValue([{ id: "1", name: "Goa" }] as never);

    const { result } = renderHook(() => useGetStateList(), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(api.list).toHaveBeenCalledTimes(1);
  });
});
