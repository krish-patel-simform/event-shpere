/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { eventApiService, type ManagedEvent } from "../../../events";
import {
  organizerApiService,
  type OrganizerListItemDto,
} from "../../../organizer";
import { useGetSessionFilterOptions } from "../useGetSessionFilterOptions";

jest.mock("../../../events/api/event-api.service", () => ({
  eventApiService: { listMine: jest.fn() },
}));
jest.mock("../../../organizer/api/organizer-api.service", () => ({
  organizerApiService: { list: jest.fn() },
}));
const eventsApi = jest.mocked(eventApiService);
const organizersApi = jest.mocked(organizerApiService);

const meta = { page: 1, pageSize: 50, total: 2 };
const eventsAnswer = {
  items: [
    { id: "e-2", title: "Summit 2026" },
    { id: "e-1", title: "Cloud Native Meetup" },
  ] as ManagedEvent[],
  meta,
};
const organizersAnswer = {
  items: [
    { id: "o-2", organizationName: "Kinetic Events" },
    { id: "o-1", organizationName: "Cloudnine Meetups" },
  ] as OrganizerListItemDto[],
  meta,
};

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

describe("useGetSessionFilterOptions", () => {
  it("asks both APIs for one page of 50 each, without waiting for the first to answer", () => {
    eventsApi.listMine.mockReturnValue(new Promise(() => undefined));
    organizersApi.list.mockReturnValue(new Promise(() => undefined));
    const { wrapper } = setup();

    renderHook(() => useGetSessionFilterOptions(), { wrapper });

    expect(eventsApi.listMine).toHaveBeenCalledWith({
      status: "all",
      sort: "soonest",
      pageSize: 50,
    });
    expect(organizersApi.list).toHaveBeenCalledWith({ pageSize: 50 });
  });

  it("answers the events and the organizers as id and label, sorted by name", async () => {
    eventsApi.listMine.mockResolvedValue(eventsAnswer);
    organizersApi.list.mockResolvedValue(organizersAnswer);
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetSessionFilterOptions(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({
      events: [
        { id: "e-1", label: "Cloud Native Meetup" },
        { id: "e-2", label: "Summit 2026" },
      ],
      organizers: [
        { id: "o-1", label: "Cloudnine Meetups" },
        { id: "o-2", label: "Kinetic Events" },
      ],
    });
  });

  it("fails as a whole when one of the two APIs fails", async () => {
    eventsApi.listMine.mockResolvedValue(eventsAnswer);
    organizersApi.list.mockRejectedValue(
      new ApiError(403, "FORBIDDEN", "Forbidden"),
    );
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetSessionFilterOptions(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
