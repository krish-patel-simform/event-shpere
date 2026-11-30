/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentApiService } from "../../api/payment-api.service";
import { paymentQueryKeys } from "../payment-cache";
import { useGetPaymentIntent } from "../useGetPaymentIntent";

jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: { createPaymentIntent: jest.fn() },
}));
const api = jest.mocked(paymentApiService);

const PAYMENT_ID = "00000000-0000-4000-8000-0000000000b1";
const intent = {
  paymentId: PAYMENT_ID,
  clientSecret: "pi_123_secret_abc",
  itemAmount: 150000,
  platformFeeAmount: 5000,
  totalAmount: 155000,
  currency: "INR",
  expiresAt: "2027-03-13T09:15:00.000Z",
};

function setup(enabled: boolean) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useGetPaymentIntent(PAYMENT_ID, enabled), {
    wrapper,
  });
  return { queryClient, ...hook };
}

beforeEach(() => jest.resetAllMocks());

describe("useGetPaymentIntent", () => {
  it("asks for nothing while the buyer cannot pay", () => {
    setup(false);
    expect(api.createPaymentIntent).not.toHaveBeenCalled();
  });

  it("asks once for the key of that payment and returns it", async () => {
    api.createPaymentIntent.mockResolvedValue(intent);

    const { result } = setup(true);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.createPaymentIntent).toHaveBeenCalledTimes(1);
    expect(api.createPaymentIntent).toHaveBeenCalledWith(PAYMENT_ID);
    expect(result.current.data?.clientSecret).toBe("pi_123_secret_abc");
  });

  it("does not ask again by itself (focus, reconnect or a re-render)", async () => {
    api.createPaymentIntent.mockResolvedValue(intent);
    const { result, rerender } = setup(true);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender();
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("online"));

    expect(api.createPaymentIntent).toHaveBeenCalledTimes(1);
  });

  it("does not keep the key once the page is left", async () => {
    api.createPaymentIntent.mockResolvedValue(intent);
    const { result, unmount, queryClient } = setup(true);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    unmount();

    await waitFor(() =>
      expect(
        queryClient.getQueryData(paymentQueryKeys.paymentIntent(PAYMENT_ID)),
      ).toBeUndefined(),
    );
  });

  it("reports the server's reason, with its status and code, when it cannot start the payment", async () => {
    api.createPaymentIntent.mockRejectedValue(
      new ApiError(409, "HOLD_EXPIRED", "Your seat is no longer held"),
    );

    const { result } = setup(true);

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.status).toBe(409);
    expect(result.current.error?.code).toBe("HOLD_EXPIRED");
    expect(api.createPaymentIntent).toHaveBeenCalledTimes(1);
  });
});
