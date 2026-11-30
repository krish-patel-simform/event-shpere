/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentApiService } from "../../api/payment-api.service";
import type { PaymentStatusDto } from "../../schemas/payment-checkout.schemas";
import {
  GIVE_UP_AFTER_MS,
  POLL_EVERY_MS,
} from "../../utils/confirmation-polling";
import { useGetMyPayment } from "../useGetMyPayment";

jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: { getMyPayment: jest.fn() },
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

function setup(options?: { waitingSince?: number | null }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useGetMyPayment(PAYMENT_ID, options), { wrapper });
}

beforeEach(() => jest.resetAllMocks());

describe("useGetMyPayment: reading", () => {
  it("reads that payment from the server", async () => {
    api.getMyPayment.mockResolvedValue(payment());

    const { result } = setup();

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.getMyPayment).toHaveBeenCalledWith(PAYMENT_ID);
    expect(result.current.data?.status).toBe("pending");
  });

  it("never shows the copy of an earlier visit: coming back starts empty (the page shows its skeleton)", async () => {
    // One app-wide cache, like the real one: the second visit shares it with the first.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    // First visit: the payment is open ("ready"), then the buyer leaves the page.
    api.getMyPayment.mockResolvedValue(payment());
    const first = renderHook(() => useGetMyPayment(PAYMENT_ID), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    first.unmount();
    // Time passes while they are elsewhere: the cache drops a copy nobody is watching.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // They come back while the server has not answered yet. The old "ready" copy must not show.
    api.getMyPayment.mockReturnValue(new Promise(() => undefined));
    const second = renderHook(() => useGetMyPayment(PAYMENT_ID), { wrapper });

    expect(second.result.current.isPending).toBe(true);
    expect(second.result.current.data).toBeUndefined();
    expect(api.getMyPayment).toHaveBeenCalledTimes(2);
  });

  it("reports a failure without retrying it on its own", async () => {
    api.getMyPayment.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "Payment not found"),
    );

    const { result } = setup();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.status).toBe(404);
    expect(api.getMyPayment).toHaveBeenCalledTimes(1);
  });
});

describe("useGetMyPayment: waiting for the webhook", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  // Moves the clock, then gives React Query a moment to hand the answer to the component.
  const tick = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
      await jest.advanceTimersByTimeAsync(10);
    });

  it("does not poll when nobody is waiting", async () => {
    api.getMyPayment.mockResolvedValue(payment());
    setup();
    await tick(0);

    await tick(POLL_EVERY_MS * 5);

    expect(api.getMyPayment).toHaveBeenCalledTimes(1);
  });

  it("reads again every couple of seconds while the payment is pending, and stops once it is decided", async () => {
    api.getMyPayment
      .mockResolvedValueOnce(payment())
      .mockResolvedValueOnce(payment())
      .mockResolvedValue(
        payment({ status: "succeeded", registrationStatus: "registered" }),
      );
    const { result } = setup({ waitingSince: Date.now() });
    await tick(0);
    expect(api.getMyPayment).toHaveBeenCalledTimes(1);

    await tick(POLL_EVERY_MS);
    expect(api.getMyPayment).toHaveBeenCalledTimes(2);
    await tick(POLL_EVERY_MS);
    expect(api.getMyPayment).toHaveBeenCalledTimes(3);
    expect(result.current.data?.status).toBe("succeeded");

    await tick(POLL_EVERY_MS * 5);
    expect(api.getMyPayment).toHaveBeenCalledTimes(3);
  });

  it("does not poll for ever: it stops once the wait has gone on too long", async () => {
    api.getMyPayment.mockResolvedValue(payment());
    setup({ waitingSince: Date.now() - GIVE_UP_AFTER_MS - 1 });
    await tick(0);

    await tick(POLL_EVERY_MS * 5);

    expect(api.getMyPayment).toHaveBeenCalledTimes(1);
  });

  it("keeps the last answer when one read fails while polling, and goes on asking", async () => {
    api.getMyPayment
      .mockResolvedValueOnce(payment())
      .mockRejectedValueOnce(new ApiError(503, "UNAVAILABLE", "Try later"))
      .mockResolvedValue(
        payment({ status: "succeeded", registrationStatus: "registered" }),
      );
    const { result } = setup({ waitingSince: Date.now() });
    await tick(0);

    await tick(POLL_EVERY_MS);
    expect(result.current.data?.status).toBe("pending");

    await tick(POLL_EVERY_MS);
    expect(result.current.data?.status).toBe("succeeded");
  });
});
