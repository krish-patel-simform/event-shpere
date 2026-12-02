/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { revenueApiService } from "../../api/revenue-api.service";
import type {
  RevenueOverviewDto,
  RevenueRangeQuery,
} from "../../schemas/revenue-overview.schemas";
import type {
  PlatformPayoutDto,
  RevenueBalanceDto,
  RevenuePayoutsMeta,
  RevenuePayoutsQuery,
} from "../../schemas/revenue-payouts.schemas";
import type { RevenueStripeSummaryDto } from "../../schemas/revenue-stripe-summary.schemas";
import type {
  RevenueTransactionsMeta,
  RevenueTransactionsQuery,
} from "../../schemas/revenue-transactions.schemas";
import { useGetRevenueBalance } from "../useGetRevenueBalance";
import { useGetRevenueOverview } from "../useGetRevenueOverview";
import { useGetRevenuePayouts } from "../useGetRevenuePayouts";
import { useGetRevenueStripeSummary } from "../useGetRevenueStripeSummary";
import { useGetRevenueTransactions } from "../useGetRevenueTransactions";

jest.mock("../../api/revenue-api.service", () => ({
  revenueApiService: {
    getOverview: jest.fn(),
    getStripeSummary: jest.fn(),
    listTransactions: jest.fn(),
    getBalance: jest.fn(),
    listPayouts: jest.fn(),
  },
}));
const api = jest.mocked(revenueApiService);

const range: RevenueRangeQuery = { from: "2026-11-01", to: "2026-11-30" };
const overview: RevenueOverviewDto = {
  fee: { currentCents: 500, scheduled: null },
  breakdown: { paymentCount: 0, refundCount: 0 },
  feeChange: null,
  volumeCents: 0,
  days: [],
  groupBy: "day",
  topOrganizers: [],
};
const txQuery: RevenueTransactionsQuery = {
  ...range,
  pageSize: 10,
  type: "all",
};
const txMeta: RevenueTransactionsMeta = {
  pageSize: 10,
  hasNext: false,
  hasPrevious: false,
  nextCursor: null,
  previousCursor: null,
};
const summary: RevenueStripeSummaryDto = {
  stripe: "ok",
  figures: {
    paymentCount: 10,
    refundCount: 4,
    feesCollectedCents: 1_578,
    feesReturnedCents: 54,
    stripeCostCents: 1_319,
    netCents: 205,
  },
  asOf: "2026-12-02T09:56:05.878Z",
};
const balance: RevenueBalanceDto = {
  stripe: "ok",
  balances: {
    availableCents: 321,
    pendingCents: -117,
    inTransitCents: 0,
    inTransitArrivesAt: null,
  },
  failedPayout: null,
  asOf: "2026-12-02T09:56:05.878Z",
};
const payoutsQuery: RevenuePayoutsQuery = {
  ...range,
  status: "all",
  pageSize: 10,
};
const payoutsMeta: RevenuePayoutsMeta = {
  pageSize: 10,
  hasNext: false,
  hasPrevious: false,
  nextCursor: null,
  previousCursor: null,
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

describe("useGetRevenueOverview", () => {
  it("is pending, then has the overview", async () => {
    api.getOverview.mockResolvedValue(overview);

    const { result } = renderHook(() => useGetRevenueOverview(range), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(overview));
    expect(api.getOverview).toHaveBeenCalledWith(range);
  });

  it("starts a new range pending, without the previous numbers", async () => {
    api.getOverview.mockResolvedValue(overview);
    const { result, rerender } = renderHook(
      ({ r }: { r: RevenueRangeQuery }) => useGetRevenueOverview(r),
      { wrapper: wrapper(), initialProps: { r: range } },
    );
    await waitFor(() => expect(result.current.data).toBeDefined());

    api.getOverview.mockReturnValue(new Promise(() => undefined));
    rerender({ r: { from: "2026-09-01", to: "2026-11-30" } });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
  });

  it("reports a failure as an error and does not retry on its own", async () => {
    api.getOverview.mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));

    const { result } = renderHook(() => useGetRevenueOverview(range), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.getOverview).toHaveBeenCalledTimes(1);
  });
});

describe("useGetRevenueStripeSummary", () => {
  it("is pending, then has Stripe's figures", async () => {
    api.getStripeSummary.mockResolvedValue(summary);

    const { result } = renderHook(() => useGetRevenueStripeSummary(range), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(summary));
    expect(api.getStripeSummary).toHaveBeenCalledWith(range);
  });

  it("treats Stripe not answering as data, not as an error", async () => {
    const unavailable: RevenueStripeSummaryDto = {
      ...summary,
      stripe: "unavailable",
      figures: null,
    };
    api.getStripeSummary.mockResolvedValue(unavailable);

    const { result } = renderHook(() => useGetRevenueStripeSummary(range), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.data).toEqual(unavailable));
    expect(result.current.isError).toBe(false);
  });

  it("starts a new range pending, without the previous figures", async () => {
    api.getStripeSummary.mockResolvedValue(summary);
    const { result, rerender } = renderHook(
      ({ r }: { r: RevenueRangeQuery }) => useGetRevenueStripeSummary(r),
      { wrapper: wrapper(), initialProps: { r: range } },
    );
    await waitFor(() => expect(result.current.data).toBeDefined());

    api.getStripeSummary.mockReturnValue(new Promise(() => undefined));
    rerender({ r: { from: "2026-09-01", to: "2026-11-30" } });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
  });

  it("reports a failure of our own server as an error and does not retry on its own", async () => {
    api.getStripeSummary.mockRejectedValue(
      new ApiError(500, "INTERNAL", "boom"),
    );

    const { result } = renderHook(() => useGetRevenueStripeSummary(range), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.getStripeSummary).toHaveBeenCalledTimes(1);
  });
});

describe("useGetRevenueTransactions", () => {
  it("is a new query, pending, for every cursor, so a page never shows the lines of another", async () => {
    api.listTransactions.mockResolvedValue({ items: [], meta: txMeta });
    const { result, rerender } = renderHook(
      ({ q }: { q: RevenueTransactionsQuery }) => useGetRevenueTransactions(q),
      { wrapper: wrapper(), initialProps: { q: txQuery } },
    );
    await waitFor(() => expect(result.current.data).toBeDefined());

    api.listTransactions.mockReturnValue(new Promise(() => undefined));
    rerender({ q: { ...txQuery, after: "txn_3AAAAAA1" } });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(api.listTransactions).toHaveBeenLastCalledWith({
      ...txQuery,
      after: "txn_3AAAAAA1",
    });
  });

  it("gets the page and its meta, and reads again for a new filter, pending", async () => {
    api.listTransactions.mockResolvedValue({ items: [], meta: txMeta });
    const { result, rerender } = renderHook(
      ({ q }: { q: RevenueTransactionsQuery }) => useGetRevenueTransactions(q),
      { wrapper: wrapper(), initialProps: { q: txQuery } },
    );
    await waitFor(() =>
      expect(result.current.data).toEqual({ items: [], meta: txMeta }),
    );

    api.listTransactions.mockReturnValue(new Promise(() => undefined));
    rerender({ q: { ...txQuery, type: "refund" } });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(api.listTransactions).toHaveBeenLastCalledWith({
      ...txQuery,
      type: "refund",
    });
  });

  it("reports a failure as an error", async () => {
    api.listTransactions.mockRejectedValue(
      new ApiError(500, "INTERNAL", "boom"),
    );

    const { result } = renderHook(() => useGetRevenueTransactions(txQuery), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.listTransactions).toHaveBeenCalledTimes(1);
  });
});

describe("useGetRevenueBalance", () => {
  it("is pending, then has the balance", async () => {
    api.getBalance.mockResolvedValue(balance);

    const { result } = renderHook(() => useGetRevenueBalance(), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(balance));
  });

  it("treats Stripe not answering as data, not as an error", async () => {
    const unavailable: RevenueBalanceDto = {
      ...balance,
      stripe: "unavailable",
      balances: null,
    };
    api.getBalance.mockResolvedValue(unavailable);

    const { result } = renderHook(() => useGetRevenueBalance(), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.data).toEqual(unavailable));
    expect(result.current.isError).toBe(false);
  });

  it("reports a failure of our own server as an error and does not retry on its own", async () => {
    api.getBalance.mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));

    const { result } = renderHook(() => useGetRevenueBalance(), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.getBalance).toHaveBeenCalledTimes(1);
  });
});

describe("useGetRevenuePayouts", () => {
  const row: PlatformPayoutDto = {
    id: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
    sentAt: "2026-12-02T08:08:25.000Z",
    arrivesAt: null,
    amountCents: 100,
    bankLabel: "Bank account",
    status: "paid",
  };

  it("gets the page and its meta", async () => {
    api.listPayouts.mockResolvedValue({ items: [row], meta: payoutsMeta });

    const { result } = renderHook(() => useGetRevenuePayouts(payoutsQuery), {
      wrapper: wrapper(),
    });

    await waitFor(() =>
      expect(result.current.data).toEqual({ items: [row], meta: payoutsMeta }),
    );
    expect(api.listPayouts).toHaveBeenCalledWith(payoutsQuery);
  });

  it("is a new query, pending, for every cursor, so a page never shows the payouts of another", async () => {
    api.listPayouts.mockResolvedValue({ items: [row], meta: payoutsMeta });
    const { result, rerender } = renderHook(
      ({ q }: { q: RevenuePayoutsQuery }) => useGetRevenuePayouts(q),
      { wrapper: wrapper(), initialProps: { q: payoutsQuery } },
    );
    await waitFor(() => expect(result.current.data).toBeDefined());

    api.listPayouts.mockReturnValue(new Promise(() => undefined));
    rerender({ q: { ...payoutsQuery, after: "po_1Ui8aTC9BiGAPoUm8POdXMsH" } });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(api.listPayouts).toHaveBeenLastCalledWith({
      ...payoutsQuery,
      after: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
    });
  });

  it("reports a Stripe outage (the server's 503) as an error and does not retry on its own", async () => {
    api.listPayouts.mockRejectedValue(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );

    const { result } = renderHook(() => useGetRevenuePayouts(payoutsQuery), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.listPayouts).toHaveBeenCalledTimes(1);
  });
});
