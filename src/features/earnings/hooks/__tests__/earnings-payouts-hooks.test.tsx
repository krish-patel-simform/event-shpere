/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { earningsApiService } from "../../api/earnings-api.service";
import type {
  EarningsPayoutDetailDto,
  EarningsPayoutsMeta,
  EarningsPayoutsQuery,
  EarningsPayoutsSummaryDto,
  PayoutRowDto,
} from "../../schemas/earnings-payouts.schemas";
import { useGetEarningsPayout } from "../useGetEarningsPayout";
import { useGetEarningsPayouts } from "../useGetEarningsPayouts";
import { useGetEarningsPayoutsSummary } from "../useGetEarningsPayoutsSummary";

jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: {
    listPayouts: jest.fn(),
    getPayoutsSummary: jest.fn(),
    getPayout: jest.fn(),
  },
}));
const api = jest.mocked(earningsApiService);

const row: PayoutRowDto = {
  id: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  sentAt: "2026-12-02T08:08:25.000Z",
  arrivesAt: "2026-12-02T00:00:00.000Z",
  amountCents: 100,
  bankLabel: "STRIPE TEST BANK ••0009",
  status: "paid",
  failureMessage: null,
};
const meta: EarningsPayoutsMeta = {
  pageSize: 10,
  hasNext: true,
  hasPrevious: false,
  nextCursor: row.id,
  previousCursor: row.id,
  hasClosedAccounts: false,
};
const query: EarningsPayoutsQuery = {
  status: "all",
  period: "all_time",
  pageSize: 10,
};
const summary: EarningsPayoutsSummaryDto = {
  recent: [row],
  failedPayout: null,
  paidToBankCents: 100,
  paidCount: 1,
};
const detail: EarningsPayoutDetailDto = {
  payout: row,
  createdAt: row.sentAt,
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

describe("useGetEarningsPayouts", () => {
  it("is pending, then has the page and its meta", async () => {
    api.listPayouts.mockResolvedValue({ items: [row], meta });

    const { result } = renderHook(() => useGetEarningsPayouts(query), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() =>
      expect(result.current.data).toEqual({ items: [row], meta }),
    );
    expect(api.listPayouts).toHaveBeenCalledWith(query);
  });

  it("starts a new filter pending, without the previous rows", async () => {
    api.listPayouts.mockResolvedValue({ items: [row], meta });
    const { result, rerender } = renderHook(
      ({ q }: { q: EarningsPayoutsQuery }) => useGetEarningsPayouts(q),
      { wrapper: wrapper(), initialProps: { q: query } },
    );
    await waitFor(() => expect(result.current.data).toBeDefined());

    api.listPayouts.mockReturnValue(new Promise(() => undefined));
    rerender({ q: { ...query, status: "failed" } });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
  });

  it("reads each page on its own: the cursor is part of the query", async () => {
    api.listPayouts.mockResolvedValue({ items: [row], meta });
    const { result, rerender } = renderHook(
      ({ q }: { q: EarningsPayoutsQuery }) => useGetEarningsPayouts(q),
      { wrapper: wrapper(), initialProps: { q: query } },
    );
    await waitFor(() => expect(result.current.data).toBeDefined());

    api.listPayouts.mockReturnValue(new Promise(() => undefined));
    rerender({ q: { ...query, after: row.id } });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(api.listPayouts).toHaveBeenLastCalledWith({
      ...query,
      after: row.id,
    });
  });

  it("reports a Stripe outage (the server's 503) as an error and does not retry on its own", async () => {
    api.listPayouts.mockRejectedValue(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );

    const { result } = renderHook(() => useGetEarningsPayouts(query), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.listPayouts).toHaveBeenCalledTimes(1);
  });
});

describe("useGetEarningsPayoutsSummary", () => {
  it("gets the summary for the period, and reads again for another period", async () => {
    api.getPayoutsSummary.mockResolvedValue(summary);
    const { result, rerender } = renderHook(
      ({ period }: { period: "30_days" | "90_days" }) =>
        useGetEarningsPayoutsSummary({ period }),
      { wrapper: wrapper(), initialProps: { period: "30_days" } },
    );

    await waitFor(() => expect(result.current.data).toEqual(summary));
    expect(api.getPayoutsSummary).toHaveBeenCalledWith({ period: "30_days" });

    rerender({ period: "90_days" });
    await waitFor(() =>
      expect(api.getPayoutsSummary).toHaveBeenLastCalledWith({
        period: "90_days",
      }),
    );
  });

  it("reports a failure as an error and does not retry on its own", async () => {
    api.getPayoutsSummary.mockRejectedValue(
      new ApiError(500, "INTERNAL", "boom"),
    );

    const { result } = renderHook(
      () => useGetEarningsPayoutsSummary({ period: "30_days" }),
      { wrapper: wrapper() },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.getPayoutsSummary).toHaveBeenCalledTimes(1);
  });
});

describe("useGetEarningsPayout", () => {
  it("gets the payout in the address", async () => {
    api.getPayout.mockResolvedValue(detail);

    const { result } = renderHook(() => useGetEarningsPayout(row.id), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(detail));
    expect(api.getPayout).toHaveBeenCalledWith(row.id);
  });

  it("carries a 404 as the error's status, so the page can say 'we can't find this payout'", async () => {
    api.getPayout.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "Payout not found"),
    );

    const { result } = renderHook(
      () => useGetEarningsPayout("po_someone_else_1"),
      {
        wrapper: wrapper(),
      },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.status).toBe(404);
    expect(api.getPayout).toHaveBeenCalledTimes(1);
  });
});
