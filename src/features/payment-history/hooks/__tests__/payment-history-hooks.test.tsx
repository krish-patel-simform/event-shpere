/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentHistoryApiService } from "../../api/payment-history-api.service";
import {
  meta,
  paymentLine,
  paymentReceipt,
  uuid,
} from "../../__fixtures__/payment-history";
import type { PaymentHistoryQuery } from "../../schemas/payment-history.schemas";
import { useGetMyPaymentHistory } from "../useGetMyPaymentHistory";
import { useGetMyReceipt } from "../useGetMyReceipt";

jest.mock("../../api/payment-history-api.service", () => ({
  paymentHistoryApiService: {
    listMyHistory: jest.fn(),
    getMyReceipt: jest.fn(),
  },
}));
const api = jest.mocked(paymentHistoryApiService);

const query = (
  over: Partial<PaymentHistoryQuery> = {},
): PaymentHistoryQuery => ({
  page: 1,
  pageSize: 10,
  activity: "all",
  status: "all",
  item: "all",
  period: "12_months",
  ...over,
});

function wrapper() {
  const queryClient = new QueryClient();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

beforeEach(() => jest.clearAllMocks());

describe("useGetMyPaymentHistory", () => {
  it("is pending, then has the page and the meta", async () => {
    api.listMyHistory.mockResolvedValue({
      items: [paymentLine()],
      meta: meta(),
    });
    const { result } = renderHook(() => useGetMyPaymentHistory(query()), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.items).toHaveLength(1);
    expect(api.listMyHistory).toHaveBeenCalledWith(query());
  });

  it("starts from pending again for a new query, without the previous rows", async () => {
    api.listMyHistory.mockResolvedValueOnce({
      items: [paymentLine()],
      meta: meta(),
    });
    const { result, rerender } = renderHook(
      ({ q }: { q: PaymentHistoryQuery }) => useGetMyPaymentHistory(q),
      { wrapper: wrapper(), initialProps: { q: query() } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    api.listMyHistory.mockReturnValue(new Promise(() => {}));
    rerender({ q: query({ status: "failed" }) });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
  });

  it("does not retry a failure", async () => {
    api.listMyHistory.mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));
    const { result } = renderHook(() => useGetMyPaymentHistory(query()), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.listMyHistory).toHaveBeenCalledTimes(1);
  });
});

describe("useGetMyReceipt", () => {
  it("reads the receipt by its number", async () => {
    api.getMyReceipt.mockResolvedValue(paymentReceipt());
    const { result } = renderHook(() => useGetMyReceipt(uuid(1482)), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.getMyReceipt).toHaveBeenCalledWith(uuid(1482));
    expect(result.current.data?.id).toBe(uuid(1482));
  });

  it("keeps a 404 for the screen to read, without retrying", async () => {
    api.getMyReceipt.mockRejectedValue(new ApiError(404, "NOT_FOUND", "no"));
    const { result } = renderHook(() => useGetMyReceipt(uuid(1)), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.status).toBe(404);
    expect(api.getMyReceipt).toHaveBeenCalledTimes(1);
  });
});

describe("coming back to a page (open a receipt, then Back)", () => {
  /** One client for both visits, with the app's own freshness (QueryProvider: 60 s). */
  function appLikeWrapper() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 60_000 } },
    });
    return function Wrapper({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    };
  }

  it("shows the history at once and makes no new request", async () => {
    api.listMyHistory.mockResolvedValue({
      items: [paymentLine()],
      meta: meta(),
    });
    const Wrapper = appLikeWrapper();

    const first = renderHook(() => useGetMyPaymentHistory(query()), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    first.unmount();

    // The person opened a receipt and pressed Back: the page mounts again.
    const second = renderHook(() => useGetMyPaymentHistory(query()), {
      wrapper: Wrapper,
    });

    expect(second.result.current.isPending).toBe(false);
    expect(second.result.current.data?.items).toHaveLength(1);
    expect(second.result.current.isFetching).toBe(false);
    expect(api.listMyHistory).toHaveBeenCalledTimes(1);
  });

  it("makes no new request for a receipt that was just seen", async () => {
    api.getMyReceipt.mockResolvedValue(paymentReceipt());
    const Wrapper = appLikeWrapper();

    const first = renderHook(() => useGetMyReceipt(uuid(1482)), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    first.unmount();

    const second = renderHook(() => useGetMyReceipt(uuid(1482)), {
      wrapper: Wrapper,
    });

    expect(second.result.current.data?.id).toBe(uuid(1482));
    expect(second.result.current.isFetching).toBe(false);
    expect(api.getMyReceipt).toHaveBeenCalledTimes(1);
  });

  it("still reads again when the person presses Refresh", async () => {
    api.listMyHistory.mockResolvedValue({
      items: [paymentLine()],
      meta: meta(),
    });
    const { result } = renderHook(() => useGetMyPaymentHistory(query()), {
      wrapper: appLikeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await act(async () => {
      await result.current.refetch();
    });

    expect(api.listMyHistory).toHaveBeenCalledTimes(2);
  });
});
