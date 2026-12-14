/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import {
  dataDay,
  overviewAnswer,
  summit,
} from "../../__fixtures__/polls-overview";
import { pollApiService } from "../../api/poll-api.service";
import { invalidatePolls, pollQueryKeys } from "../poll-cache";
import { useGetPollOverview } from "../useGetPollOverview";

jest.mock("../../api/poll-api.service", () => ({
  pollApiService: { getOverview: jest.fn() },
}));
const api = jest.mocked(pollApiService);

function setup() {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

beforeEach(() => jest.resetAllMocks());

describe("useGetPollOverview", () => {
  it("asks for the first five events with the filters, under a key made of the filters", async () => {
    api.getOverview.mockResolvedValue(overviewAnswer([summit]));
    const { queryClient, wrapper } = setup();
    const filters = { status: "live" as const, withPolls: "true" as const };

    const { result } = renderHook(() => useGetPollOverview(filters), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.getOverview).toHaveBeenCalledWith({
      ...filters,
      page: 1,
      pageSize: 5,
    });
    expect(
      queryClient.getQueryData(pollQueryKeys.overview(filters)),
    ).toBeDefined();
  });

  it("asks for the next page only while the pages seen do not cover every event", async () => {
    api.getOverview
      .mockResolvedValueOnce(overviewAnswer([summit], { total: 7 }))
      .mockResolvedValueOnce(overviewAnswer([dataDay], { total: 7, page: 2 }));
    const { wrapper } = setup();
    const { result } = renderHook(() => useGetPollOverview({}), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(api.getOverview).toHaveBeenLastCalledWith({ page: 2, pageSize: 5 });
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
  });

  it("is a new query, with no data, when a filter changes: never the previous rows", async () => {
    api.getOverview.mockResolvedValue(overviewAnswer([summit]));
    const { wrapper } = setup();
    const { result, rerender } = renderHook(
      ({ status }) => useGetPollOverview({ status }),
      { wrapper, initialProps: { status: undefined as "closed" | undefined } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    api.getOverview.mockReturnValue(new Promise(() => undefined));
    rerender({ status: "closed" });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
  });

  it("does not retry a 403: managing no polls is a final answer", async () => {
    api.getOverview.mockRejectedValue(
      new ApiError(403, "FORBIDDEN", "Forbidden"),
    );
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetPollOverview({}), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.getOverview).toHaveBeenCalledTimes(1);
  });

  it("is refreshed when any poll changes", async () => {
    api.getOverview.mockResolvedValue(overviewAnswer([summit]));
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useGetPollOverview({}), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.getOverview).toHaveBeenCalledTimes(1);

    await act(async () => {
      await invalidatePolls(queryClient);
    });

    await waitFor(() => expect(api.getOverview).toHaveBeenCalledTimes(2));
  });
});
