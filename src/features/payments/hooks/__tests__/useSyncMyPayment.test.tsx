/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentApiService } from "../../api/payment-api.service";
import type { PaymentStatusDto } from "../../schemas/payment-checkout.schemas";
import { paymentQueryKeys } from "../payment-cache";
import { useSyncMyPayment } from "../useSyncMyPayment";

jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: { syncMyPayment: jest.fn() },
}));
const api = jest.mocked(paymentApiService);

const PAYMENT_ID = "00000000-0000-4000-8000-0000000000b1";

const payment = (over: Partial<PaymentStatusDto> = {}): PaymentStatusDto => ({
  id: PAYMENT_ID,
  itemAmount: 150000,
  platformFeeAmount: 5000,
  totalAmount: 155000,
  currency: "INR",
  status: "pending",
  expired: false,
  expiresAt: "2027-03-13T09:15:00.000Z",
  failureMessage: null,
  registrationStatus: "pending_payment",
  refundedAmount: 0,
  kind: "event_ticket",
  event: {
    id: "00000000-0000-4000-8000-0000000000e1",
    slug: "devfest",
    title: "DevFest Gujarat 2027",
  },
  session: null,
  ...over,
});

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useSyncMyPayment(PAYMENT_ID), { wrapper });
  return { queryClient, ...hook };
}

beforeEach(() => jest.resetAllMocks());

describe("useSyncMyPayment", () => {
  it("asks the server to ask Stripe about THIS payment", async () => {
    api.syncMyPayment.mockResolvedValue(payment());
    const { result } = setup();

    act(() => result.current.mutate());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.syncMyPayment).toHaveBeenCalledTimes(1);
    expect(api.syncMyPayment).toHaveBeenCalledWith(PAYMENT_ID);
  });

  it("puts the answer straight into the cache the checkout page reads", async () => {
    const paid = payment({
      status: "succeeded",
      registrationStatus: "registered",
    });
    api.syncMyPayment.mockResolvedValue(paid);
    const { result, queryClient } = setup();
    queryClient.setQueryData(paymentQueryKeys.payment(PAYMENT_ID), payment());

    act(() => result.current.mutate());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(
      queryClient.getQueryData(paymentQueryKeys.payment(PAYMENT_ID)),
    ).toEqual(paid);
  });

  it("leaves the cache alone when asking fails, and reports why", async () => {
    api.syncMyPayment.mockRejectedValue(
      new ApiError(503, "PAYMENT_SYNC_FAILED", "Try again"),
    );
    const { result, queryClient } = setup();
    const before = payment();
    queryClient.setQueryData(paymentQueryKeys.payment(PAYMENT_ID), before);

    act(() => result.current.mutate());

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.code).toBe("PAYMENT_SYNC_FAILED");
    expect(
      queryClient.getQueryData(paymentQueryKeys.payment(PAYMENT_ID)),
    ).toEqual(before);
  });

  it("does not retry by itself: a failed ask is not sent twice", async () => {
    api.syncMyPayment.mockRejectedValue(
      new ApiError(503, "PAYMENT_SYNC_FAILED", "Try again"),
    );
    const { result } = setup();

    act(() => result.current.mutate());
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(api.syncMyPayment).toHaveBeenCalledTimes(1);
  });
});
