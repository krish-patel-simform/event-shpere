/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { earningsApiService } from "../../api/earnings-api.service";
import type { EarningsBalanceDto } from "../../schemas/earnings-balance.schemas";
import { useGetEarningsBalance } from "../useGetEarningsBalance";

jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { getBalance: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

const balance: EarningsBalanceDto = {
  account: {
    state: "active",
    disconnectedOn: null,
    scheduleLabel: "Daily",
    bankLabel: null,
  },
  stripe: "ok",
  balance: {
    availableCents: 500,
    pendingCents: 0,
    inTransitCents: 0,
    owedToPlatformCents: 0,
    asOf: "2026-12-02T08:00:00.000Z",
  },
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

describe("useGetEarningsBalance", () => {
  it("is pending, then has the balance", async () => {
    api.getBalance.mockResolvedValue(balance);

    const { result } = renderHook(() => useGetEarningsBalance(), {
      wrapper: wrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(balance));
  });

  it("treats Stripe not answering as data, not as an error", async () => {
    const unavailable: EarningsBalanceDto = {
      ...balance,
      stripe: "unavailable",
      balance: null,
    };
    api.getBalance.mockResolvedValue(unavailable);

    const { result } = renderHook(() => useGetEarningsBalance(), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.data).toEqual(unavailable));
    expect(result.current.isError).toBe(false);
  });

  it("reports a failure of our own server as an error and does not retry on its own", async () => {
    api.getBalance.mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));

    const { result } = renderHook(() => useGetEarningsBalance(), {
      wrapper: wrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.getBalance).toHaveBeenCalledTimes(1);
  });
});
