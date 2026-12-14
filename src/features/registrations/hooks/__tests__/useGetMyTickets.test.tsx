/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { PERSIST_MAX_AGE_MS } from "@/src/core/pwa/query-persistence";
import { registrationApiService } from "../../api/registration-api.service";
import { useGetMyTickets } from "../useGetMyTickets";

jest.mock("../../api/registration-api.service", () => ({
  registrationApiService: { listMyTickets: jest.fn() },
}));
const api = jest.mocked(registrationApiService);

const params = {
  page: 1,
  pageSize: 10,
  status: "all" as const,
  when: "upcoming" as const,
};

function setup() {
  api.listMyTickets.mockResolvedValue({
    items: [],
    meta: { page: 1, pageSize: 10, total: 0 },
  });
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

describe("useGetMyTickets", () => {
  it("names itself 'tickets', so offline with nothing stored the message says what is missing", async () => {
    const { client, wrapper } = setup();

    const { result } = renderHook(() => useGetMyTickets(params), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [query] = client
      .getQueryCache()
      .findAll({ queryKey: ["registrations", "tickets"] });
    expect(query.meta).toEqual({ offlineSubject: "tickets" });
  });

  it("is kept in memory as long as its stored copy lives (see ticketsPersistRule)", async () => {
    const { client, wrapper } = setup();

    const { result } = renderHook(() => useGetMyTickets(params), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [query] = client
      .getQueryCache()
      .findAll({ queryKey: ["registrations", "tickets"] });
    expect(query.gcTime).toBe(PERSIST_MAX_AGE_MS);
  });
});
