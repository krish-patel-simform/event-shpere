/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { paymentApiService } from "../../api/payment-api.service";
import type { PayoutAccountDto } from "../../schemas/stripe-payout-account.schema";
import { paymentQueryKeys } from "../payment-cache";
import { useDisconnectPayoutAccount } from "../useDisconnectPayoutAccount";
import { useGetAdminPayoutAccountList } from "../useGetAdminPayoutAccountList";
import { useGetCurrentPlatformFee } from "../useGetCurrentPlatformFee";
import { useGetMyPayoutAccount } from "../useGetMyPayoutAccount";
import { useOpenPayoutDashboard } from "../useOpenPayoutDashboard";
import { useReconnectPayoutAccount } from "../useReconnectPayoutAccount";
import { useReplacePayoutAccount } from "../useReplacePayoutAccount";
import { useStartPayoutOnboarding } from "../useStartPayoutOnboarding";
import { useSyncMyPayoutAccount } from "../useSyncMyPayoutAccount";

jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: {
    getCurrentPlatformFee: jest.fn(),
    listPayoutAccountsForAdmin: jest.fn(),
    getMyPayoutAccount: jest.fn(),
    startPayoutOnboarding: jest.fn(),
    syncMyPayoutAccount: jest.fn(),
    createPayoutDashboardLink: jest.fn(),
    disconnectMyPayoutAccount: jest.fn(),
    reconnectMyPayoutAccount: jest.fn(),
    replaceMyPayoutAccount: jest.fn(),
  },
}));
const api = jest.mocked(paymentApiService);

const account: PayoutAccountDto = {
  organizerId: "11111111-1111-4111-8111-111111111111",
  stripeAccountId: "acct_1Q•••8Hx2",
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disabledReason: null,
  disconnectedAt: null,
};
const link = { url: "https://connect.stripe.com/setup/abc" };

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

beforeEach(() => jest.resetAllMocks());

describe("useGetCurrentPlatformFee", () => {
  const fee = {
    currency: "INR",
    feeAmount: 5000,
    effectiveFrom: "2026-11-01T00:00:00.000Z",
  };

  it("is pending until the fee arrives, then holds it", async () => {
    api.getCurrentPlatformFee.mockResolvedValue(fee);
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetCurrentPlatformFee(), {
      wrapper,
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(fee));
  });

  it("asks again every time it is used, so a changed fee shows up", async () => {
    api.getCurrentPlatformFee.mockResolvedValueOnce(fee);
    api.getCurrentPlatformFee.mockResolvedValueOnce({
      ...fee,
      feeAmount: 7500,
    });
    const { wrapper } = setup();

    const first = renderHook(() => useGetCurrentPlatformFee(), { wrapper });
    await waitFor(() =>
      expect(first.result.current.data?.feeAmount).toBe(5000),
    );
    first.unmount();

    const second = renderHook(() => useGetCurrentPlatformFee(), { wrapper });
    await waitFor(() =>
      expect(second.result.current.data?.feeAmount).toBe(7500),
    );
    expect(api.getCurrentPlatformFee).toHaveBeenCalledTimes(2);
  });
});

describe("useGetAdminPayoutAccountList", () => {
  it("is pending until the list arrives, then holds it", async () => {
    const rows = [
      {
        ...account,
        organizationName: "Acme Events",
        ownerName: "Ada Lovelace",
        email: "owner@acme.test",
      },
    ];
    api.listPayoutAccountsForAdmin.mockResolvedValue(rows);
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetAdminPayoutAccountList(), {
      wrapper,
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(rows));
  });
});

describe("useGetMyPayoutAccount", () => {
  it("is pending until the account arrives, then holds it", async () => {
    api.getMyPayoutAccount.mockResolvedValue(account);
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetMyPayoutAccount(), { wrapper });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(account));
  });

  it("holds null for an organizer who has not started", async () => {
    api.getMyPayoutAccount.mockResolvedValue(null);
    const { wrapper } = setup();

    const { result } = renderHook(() => useGetMyPayoutAccount(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });
});

describe.each([
  ["useSyncMyPayoutAccount", useSyncMyPayoutAccount, "syncMyPayoutAccount"],
  [
    "useDisconnectPayoutAccount",
    useDisconnectPayoutAccount,
    "disconnectMyPayoutAccount",
  ],
  [
    "useReconnectPayoutAccount",
    useReconnectPayoutAccount,
    "reconnectMyPayoutAccount",
  ],
] as const)("%s", (_name, useHook, method) => {
  it("puts the answer straight into the cache, with no second request", async () => {
    const paused = { ...account, disconnectedAt: "2026-03-01T00:00:00.000Z" };
    api[method].mockResolvedValue(paused);
    const { queryClient, wrapper } = setup();

    const { result } = renderHook(() => useHook(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(queryClient.getQueryData(paymentQueryKeys.myPayoutAccount)).toEqual(
      paused,
    );
    expect(api.getMyPayoutAccount).not.toHaveBeenCalled();
  });
});

describe.each([
  [
    "useStartPayoutOnboarding",
    useStartPayoutOnboarding,
    "startPayoutOnboarding",
  ],
  [
    "useOpenPayoutDashboard",
    useOpenPayoutDashboard,
    "createPayoutDashboardLink",
  ],
] as const)("%s", (_name, useHook, method) => {
  it("returns Stripe's URL and keeps it out of the cache", async () => {
    api[method].mockResolvedValue(link);
    const { queryClient, wrapper } = setup();

    const { result } = renderHook(() => useHook(), { wrapper });
    let answer: unknown;
    await act(async () => {
      answer = await result.current.mutateAsync();
    });

    expect(answer).toEqual(link);
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});

describe("useReplacePayoutAccount", () => {
  it("returns the new account's URL and reloads the saved account", async () => {
    api.replaceMyPayoutAccount.mockResolvedValue(link);
    api.getMyPayoutAccount.mockResolvedValue(account);
    const { queryClient, wrapper } = setup();
    // Someone is looking at the account, so it is an active query that gets reloaded.
    const read = renderHook(() => useGetMyPayoutAccount(), { wrapper });
    await waitFor(() => expect(read.result.current.isSuccess).toBe(true));

    const { result } = renderHook(() => useReplacePayoutAccount(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(api.getMyPayoutAccount).toHaveBeenCalledTimes(2);
    expect(
      queryClient.getQueryState(paymentQueryKeys.myPayoutAccount)
        ?.isInvalidated,
    ).toBe(false);
  });
});
