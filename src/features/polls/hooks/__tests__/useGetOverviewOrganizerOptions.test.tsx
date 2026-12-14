/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  organizerApiService,
  type OrganizerListItemDto,
} from "../../../organizer";
import { useGetOverviewOrganizerOptions } from "../useGetOverviewOrganizerOptions";

jest.mock("../../../organizer/api/organizer-api.service", () => ({
  organizerApiService: { list: jest.fn() },
}));
const api = jest.mocked(organizerApiService);

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { wrapper };
}

beforeEach(() => jest.resetAllMocks());

describe("useGetOverviewOrganizerOptions", () => {
  it("asks the organizers API for one page of 50 and answers id and name, sorted by name", async () => {
    api.list.mockResolvedValue({
      items: [
        { id: "o-2", organizationName: "Orbit Community" },
        { id: "o-1", organizationName: "Kinetic Events" },
      ] as OrganizerListItemDto[],
      meta: { page: 1, pageSize: 50, total: 2 },
    });
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetOverviewOrganizerOptions(true), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.list).toHaveBeenCalledWith({ pageSize: 50 });
    expect(result.current.data).toEqual([
      { id: "o-1", name: "Kinetic Events" },
      { id: "o-2", name: "Orbit Community" },
    ]);
  });

  it("asks nothing for anyone but the admin: that API is closed to them", () => {
    const { wrapper } = setup();

    renderHook(() => useGetOverviewOrganizerOptions(false), { wrapper });

    expect(api.list).not.toHaveBeenCalled();
  });
});
