/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { PERSIST_MAX_AGE_MS } from "@/src/core/pwa/query-persistence";
import { agendaApiService } from "../../api/agenda-api.service";
import { agendaQueryKeys } from "../agenda-cache";
import { useGetMyAgenda } from "../useGetMyAgenda";

jest.mock("../../api/agenda-api.service", () => ({
  agendaApiService: { listAgenda: jest.fn() },
}));
const api = jest.mocked(agendaApiService);

describe("useGetMyAgenda", () => {
  it("names itself 'agenda', so offline with nothing stored the message says what is missing", async () => {
    api.listAgenda.mockResolvedValue([]);
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useGetMyAgenda(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const query = client
      .getQueryCache()
      .find({ queryKey: agendaQueryKeys.mine });
    expect(query?.meta).toEqual({ offlineSubject: "agenda" });
  });

  it("is kept in memory as long as its stored copy lives (see agendaPersistRule)", async () => {
    api.listAgenda.mockResolvedValue([]);
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useGetMyAgenda(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const query = client
      .getQueryCache()
      .find({ queryKey: agendaQueryKeys.mine });
    expect(query?.gcTime).toBe(PERSIST_MAX_AGE_MS);
  });
});
