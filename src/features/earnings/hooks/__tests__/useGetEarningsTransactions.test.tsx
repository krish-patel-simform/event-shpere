/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { earningsApiService } from "../../api/earnings-api.service";
import type {
  EarningsTransactionsMeta,
  EarningsTransactionsQuery,
} from "../../schemas/earnings-transactions.schemas";
import { useGetEarningsTransactions } from "../useGetEarningsTransactions";

jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { listTransactions: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

const query: EarningsTransactionsQuery = {
  period: "all_time",
  type: "all",
  pageSize: 10,
};
const meta: EarningsTransactionsMeta = {
  pageSize: 10,
  hasNext: false,
  hasPrevious: false,
  nextCursor: null,
  previousCursor: null,
  hasClosedAccounts: false,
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

describe("useGetEarningsTransactions", () => {
  it("is pending, then has the page and its cursors", async () => {
    api.listTransactions.mockResolvedValue({ items: [], meta });

    const { result } = renderHook(() => useGetEarningsTransactions(query), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() =>
      expect(result.current.data).toEqual({ items: [], meta }),
    );
    expect(api.listTransactions).toHaveBeenCalledWith(query);
  });

  it("is a new query, pending, for every cursor, so a page never shows the lines of another", async () => {
    api.listTransactions.mockResolvedValue({ items: [], meta });
    const { result, rerender } = renderHook(
      ({ q }: { q: EarningsTransactionsQuery }) =>
        useGetEarningsTransactions(q),
      { wrapper: wrapper(), initialProps: { q: query } },
    );
    await waitFor(() => expect(result.current.data).toBeDefined());

    api.listTransactions.mockReturnValue(new Promise(() => undefined));
    rerender({ q: { ...query, after: "txn_1Payment01" } });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(api.listTransactions).toHaveBeenLastCalledWith({
      ...query,
      after: "txn_1Payment01",
    });
  });

  it("reports a Stripe outage (the server's 503) as an error and does not retry on its own", async () => {
    api.listTransactions.mockRejectedValue(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );

    const { result } = renderHook(() => useGetEarningsTransactions(query), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.listTransactions).toHaveBeenCalledTimes(1);
  });
});
