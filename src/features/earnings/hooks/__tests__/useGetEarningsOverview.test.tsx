/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { earningsApiService } from "../../api/earnings-api.service";
import type {
  EarningsOverviewDto,
  OverviewPeriod,
} from "../../schemas/earnings-overview.schemas";
import { useGetEarningsOverview } from "../useGetEarningsOverview";

jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { getOverview: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

const overview: EarningsOverviewDto = {
  summary: {
    salesCents: 100,
    paymentCount: 1,
    refundedCents: 0,
    refundCount: 0,
  },
  days: [],
  events: [],
  transactionCount: 1,
};

function wrapper() {
  const queryClient = new QueryClient();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

beforeEach(() => jest.clearAllMocks());

describe("useGetEarningsOverview", () => {
  it("is pending, then has the overview", async () => {
    api.getOverview.mockResolvedValue(overview);

    const { result } = renderHook(() => useGetEarningsOverview("30_days"), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(overview));
    expect(api.getOverview).toHaveBeenCalledWith({ period: "30_days" });
  });

  it("starts a new period pending, without the previous numbers", async () => {
    api.getOverview.mockResolvedValue(overview);
    const { result, rerender } = renderHook(
      ({ period }: { period: OverviewPeriod }) =>
        useGetEarningsOverview(period),
      { wrapper: wrapper(), initialProps: { period: "7_days" } },
    );
    await waitFor(() => expect(result.current.data).toEqual(overview));

    // The next period never answers: the hook must show a pending query, not the 7-day numbers.
    api.getOverview.mockReturnValue(new Promise(() => undefined));
    rerender({ period: "90_days" });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(api.getOverview).toHaveBeenLastCalledWith({ period: "90_days" });
  });

  it("reports an API failure as an error and does not retry on its own", async () => {
    api.getOverview.mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));

    const { result } = renderHook(() => useGetEarningsOverview("30_days"), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.getOverview).toHaveBeenCalledTimes(1);
  });
});
