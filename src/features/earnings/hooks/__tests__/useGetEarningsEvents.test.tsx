/** @jest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { createQueryWrapper as wrapper } from "../../../../core/testing/query-client";
import { earningsApiService } from "../../api/earnings-api.service";
import type { EarningsEventsQuery } from "../../schemas/earnings-events.schemas";
import { useGetEarningsEvents } from "../useGetEarningsEvents";

jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { listEventEarnings: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

const page = {
  items: [],
  meta: {
    page: 1,
    pageSize: 10,
    total: 0,
    totals: {
      tickets: 0,
      seats: 0,
      salesCents: 0,
      refundedCents: 0,
      netCents: 0,
    },
  },
};
const query = (
  over: Partial<EarningsEventsQuery> = {},
): EarningsEventsQuery => ({
  period: "30_days",
  page: 1,
  pageSize: 10,
  ...over,
});

beforeEach(() => jest.clearAllMocks());

describe("useGetEarningsEvents", () => {
  it("is pending, then has the page, asked for with the whole query", async () => {
    api.listEventEarnings.mockResolvedValue(page);

    const { result } = renderHook(() => useGetEarningsEvents(query()), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(page));
    expect(api.listEventEarnings).toHaveBeenCalledWith(query());
  });

  it("starts a new search, page or period pending, without the previous rows", async () => {
    api.listEventEarnings.mockResolvedValue(page);
    const { result, rerender } = renderHook(
      ({ q }: { q: EarningsEventsQuery }) => useGetEarningsEvents(q),
      { wrapper: wrapper(), initialProps: { q: query() } },
    );
    await waitFor(() => expect(result.current.data).toEqual(page));

    // The next page never answers: the hook must show a pending query, not the first page's rows.
    api.listEventEarnings.mockReturnValue(new Promise(() => undefined));
    rerender({ q: query({ page: 2 }) });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(api.listEventEarnings).toHaveBeenLastCalledWith(query({ page: 2 }));
  });

  it("reports an API failure as an error and does not retry on its own", async () => {
    api.listEventEarnings.mockRejectedValue(
      new ApiError(500, "INTERNAL", "boom"),
    );

    const { result } = renderHook(() => useGetEarningsEvents(query()), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.listEventEarnings).toHaveBeenCalledTimes(1);
  });
});
