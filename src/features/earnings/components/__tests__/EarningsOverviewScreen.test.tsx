/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { useHasPermission } from "@/src/features/auth";
import { earningsApiService } from "../../api/earnings-api.service";
import type { EarningsBalanceDto } from "../../schemas/earnings-balance.schemas";
import type { EarningsOverviewDto } from "../../schemas/earnings-overview.schemas";
import type {
  EarningsPayoutsSummaryDto,
  PayoutRowDto,
} from "../../schemas/earnings-payouts.schemas";
import { EarningsOverviewScreen } from "../EarningsOverviewScreen";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));
jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: {
    getOverview: jest.fn(),
    listEventEarnings: jest.fn(),
    getBalance: jest.fn(),
    getPayoutsSummary: jest.fn(),
    updatePayoutSchedule: jest.fn(),
  },
}));
// The "Change interval" button shows only for who may manage the payout account.
jest.mock("@/src/features/auth", () => ({ useHasPermission: jest.fn() }));
const api = jest.mocked(earningsApiService);
const hasPermission = jest.mocked(useHasPermission);

const LIVE: EarningsOverviewDto = {
  summary: {
    salesCents: 123_400,
    paymentCount: 7,
    refundedCents: 20_000,
    refundCount: 2,
  },
  days: [
    { date: "2026-12-01", count: 5, amountCents: 100_000 },
    { date: "2026-12-02", count: 2, amountCents: 3_400 },
  ],
};

/** The "Earnings by event" page the API answers (its own request, searched and paged by the server). */
const LIVE_EVENTS = {
  items: [
    {
      id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
      title: "Live Event From The API",
      tickets: 7,
      seats: 0,
      salesCents: 123_400,
      refundedCents: 20_000,
      netCents: 103_400,
    },
  ],
  meta: {
    page: 1,
    pageSize: 10,
    total: 1,
    totals: {
      tickets: 7,
      seats: 0,
      salesCents: 123_400,
      refundedCents: 20_000,
      netCents: 103_400,
    },
  },
};

/** Stripe's answer. `asOf` is "now" so the "numbers are a few minutes old" notice stays away. */
function balanceDto(
  over: Partial<EarningsBalanceDto> = {},
): EarningsBalanceDto {
  return {
    account: {
      state: "active",
      disconnectedOn: null,
      scheduleLabel: "Daily",
      schedule: { interval: "daily", weeklyDay: null, monthlyDay: null },
      bankLabel: "STRIPE TEST BANK ••0009",
    },
    stripe: "ok",
    balance: {
      availableCents: 500,
      pendingCents: 11_945,
      inTransitCents: 100,
      owedToPlatformCents: 0,
      asOf: new Date().toISOString(),
    },
    ...over,
  };
}

const payoutRow = (over: Partial<PayoutRowDto> = {}): PayoutRowDto => ({
  id: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  sentAt: "2026-12-02T08:08:25.000Z",
  arrivesAt: "2026-12-02T00:00:00.000Z",
  amountCents: 100,
  bankLabel: "STRIPE TEST BANK ••0009",
  status: "paid",
  failureMessage: null,
  ...over,
});

const summaryDto = (
  over: Partial<EarningsPayoutsSummaryDto> = {},
): EarningsPayoutsSummaryDto => ({
  recent: [payoutRow()],
  failedPayout: null,
  paidToBankCents: 4_200,
  paidCount: 3,
  ...over,
});

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <EarningsOverviewScreen />
    </QueryClientProvider>,
  );
}

const tile = (label: string) =>
  screen.getByText(label, { selector: "p" }).parentElement!;

beforeEach(() => {
  jest.clearAllMocks();
  hasPermission.mockReturnValue(true);
  api.getOverview.mockResolvedValue(LIVE);
  api.listEventEarnings.mockResolvedValue(LIVE_EVENTS);
  api.getBalance.mockResolvedValue(balanceDto());
  api.getPayoutsSummary.mockResolvedValue(summaryDto());
});

describe("EarningsOverviewScreen: Refresh", () => {
  it("reads all three sources again and shows the skeleton until each has answered", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText("Live Event From The API");
    const firstAnswer = api.getOverview.mock.results[0].value;
    let answer!: () => void;
    const gate = new Promise<void>((resolve) => (answer = resolve));
    api.getOverview.mockImplementationOnce(() => gate.then(() => firstAnswer));

    await user.click(screen.getAllByRole("button", { name: "Refresh" })[0]);

    expect(
      screen.getByRole("status", { name: "Loading earnings" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Live Event From The API")).toBeNull();
    expect(api.getOverview).toHaveBeenCalledTimes(2);
    expect(api.getBalance).toHaveBeenCalledTimes(2);
    expect(api.getPayoutsSummary).toHaveBeenCalledTimes(2);
    // The per-event table is its own read: Refresh reads its page again too.
    expect(api.listEventEarnings).toHaveBeenCalledTimes(2);

    answer();
    expect(
      await screen.findByText("Live Event From The API"),
    ).toBeInTheDocument();
  });
});

describe("EarningsOverviewScreen: sales (our database)", () => {
  it("shows the skeleton first, then the organizer's own figures from the API", async () => {
    renderScreen();

    expect(
      screen.getByRole("status", { name: "Loading earnings" }),
    ).toBeInTheDocument();

    expect(
      await screen.findByText("Live Event From The API"),
    ).toBeInTheDocument();
    expect(
      within(tile("Sales, last 30 days")).getByText("$1,234"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("7 payments for tickets and seats"),
    ).toBeInTheDocument();
    expect(within(tile("Refunded")).getByText("$200")).toBeInTheDocument();
    expect(screen.queryByText("DevFest Gujarat 2027")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Transactions/ }),
    ).toHaveTextContent(/^Transactions$/);
  });

  it("asks the API for the period the person picks, and not for the balance again", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText("Live Event From The API");
    expect(api.getOverview).toHaveBeenLastCalledWith({ period: "30_days" });
    expect(api.getBalance).toHaveBeenCalledTimes(1);

    await user.selectOptions(screen.getByLabelText("Period"), "90_days");

    await waitFor(() =>
      expect(api.getOverview).toHaveBeenLastCalledWith({ period: "90_days" }),
    );
    expect(api.getBalance).toHaveBeenCalledTimes(1);
    // "Paid to your bank" follows the period, so the payouts summary is asked again with it.
    await waitFor(() =>
      expect(api.getPayoutsSummary).toHaveBeenLastCalledWith({
        period: "90_days",
      }),
    );
  });

  it("says the money is not affected when the API fails, and tries again on request", async () => {
    const user = userEvent.setup();
    api.getOverview.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL", "boom"),
    );
    renderScreen();

    expect(
      await screen.findByText("We could not load your earnings"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByText("Live Event From The API"),
    ).toBeInTheDocument();
  });
});

describe("EarningsOverviewScreen: balance (Stripe)", () => {
  it("shows Stripe's figures, how often and where payouts go, all marked Live", async () => {
    renderScreen();
    await screen.findByText("Live Event From The API");

    expect(within(tile("Available")).getByText("$5")).toBeInTheDocument();
    expect(within(tile("Pending")).getByText("$119.45")).toBeInTheDocument();
    expect(within(tile("In transit")).getByText("$1")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Daily to STRIPE TEST BANK ••0009. Stripe sets the exact timing.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Daily payouts · to STRIPE TEST BANK ••0009"),
    ).toBeInTheDocument();
    expect(
      within(tile("Available to pay out")).getByText("Live"),
    ).toBeInTheDocument();
    expect(screen.queryByText("HDFC Bank ••4821")).not.toBeInTheDocument();
  });

  it("shows the payout interval Stripe reports for the organizer's account", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({
        account: {
          state: "active",
          disconnectedOn: null,
          scheduleLabel: "Weekly on Fridays",
          schedule: {
            interval: "weekly",
            weeklyDay: "friday",
            monthlyDay: null,
          },
          bankLabel: "STRIPE TEST BANK ••0009",
        },
      }),
    );
    renderScreen();

    const interval = await waitFor(() => tile("Payout interval"));
    expect(within(interval).getByText("Weekly on Fridays")).toBeInTheDocument();
    expect(
      within(interval).getByText(
        "How often Stripe sends your money to your bank",
      ),
    ).toBeInTheDocument();
  });

  it("shows a dash for the interval when Stripe did not give one", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({
        account: {
          state: "active",
          disconnectedOn: null,
          scheduleLabel: null,
          schedule: null,
          bankLabel: null,
        },
      }),
    );
    renderScreen();

    const interval = await waitFor(() => tile("Payout interval"));
    expect(within(interval).getByText("—")).toBeInTheDocument();
    expect(
      within(interval).getByText("Stripe did not say"),
    ).toBeInTheDocument();
  });

  it("shows a skeleton for the balance while Stripe is asked", async () => {
    api.getBalance.mockReturnValue(new Promise(() => undefined));
    renderScreen();

    await screen.findByText("Live Event From The API");

    expect(
      screen.getByRole("status", { name: "Loading your balance" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Available to pay out")).not.toBeInTheDocument();
  });

  it("says Stripe is not answering, with no zero, and keeps the sales", async () => {
    const user = userEvent.setup();
    api.getBalance.mockResolvedValueOnce(
      balanceDto({ stripe: "unavailable", balance: null }),
    );
    renderScreen();

    expect(
      await screen.findByText("Stripe is not answering"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Available to pay out")).not.toBeInTheDocument();
    expect(screen.queryByText("$0")).not.toBeInTheDocument();
    expect(
      await screen.findByText("Live Event From The API"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Available to pay out")).toBeInTheDocument();
    expect(api.getBalance).toHaveBeenCalledTimes(2);
  });

  it("says so when our own server could not give the balance", async () => {
    api.getBalance.mockRejectedValueOnce(new ApiError(500, "INTERNAL", "boom"));
    renderScreen();

    expect(
      await screen.findByText("We could not load your balance"),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Live Event From The API"),
    ).toBeInTheDocument();
  });

  it("uses the real account: one Stripe holds back says payouts are paused", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({
        account: {
          state: "restricted",
          disconnectedOn: null,
          scheduleLabel: "Daily",
          schedule: { interval: "daily", weeklyDay: null, monthlyDay: null },
          bankLabel: null,
        },
      }),
    );
    renderScreen();

    expect(await screen.findByText("Payouts are paused")).toBeInTheDocument();
  });

  it("asks an organizer with no payout account to connect one", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({
        account: {
          state: "not_connected",
          disconnectedOn: null,
          scheduleLabel: null,
          schedule: null,
          bankLabel: null,
        },
        stripe: "none",
      }),
    );
    renderScreen();

    expect(
      await screen.findByText("Connect a payout account to get paid"),
    ).toBeInTheDocument();
  });

  it("warns about money owed to the platform when the balance was below zero", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({
        balance: {
          availableCents: 0,
          pendingCents: 0,
          inTransitCents: 0,
          owedToPlatformCents: 1_500,
          asOf: new Date().toISOString(),
        },
      }),
    );
    renderScreen();

    expect(
      await screen.findByText("Refunds are more than your available balance"),
    ).toBeInTheDocument();
    expect(screen.getByText("Owed to the platform: $15")).toBeInTheDocument();
  });

  it("says the numbers are old when Stripe was asked a long time ago, and refreshes every read", async () => {
    const user = userEvent.setup();
    api.getBalance.mockResolvedValueOnce(
      balanceDto({
        balance: {
          availableCents: 500,
          pendingCents: 0,
          inTransitCents: 0,
          owedToPlatformCents: 0,
          asOf: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        },
      }),
    );
    renderScreen();
    const notice = (
      await screen.findByText(/Showing numbers from/)
    ).closest<HTMLElement>("[role=status]");

    // The page header has a Refresh button too: this one is the notice's.
    await user.click(within(notice!).getByRole("button", { name: "Refresh" }));

    await waitFor(() => expect(api.getBalance).toHaveBeenCalledTimes(2));
    expect(api.getOverview).toHaveBeenCalledTimes(2);
    expect(api.getPayoutsSummary).toHaveBeenCalledTimes(2);
  });
});

describe("EarningsOverviewScreen: change the payout interval", () => {
  const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    renderScreen();
    await user.click(
      await screen.findByRole("button", { name: "Change interval" }),
    );
    return within(await screen.findByRole("dialog"));
  };

  it("offers the change under the Payout interval tile to an organizer with an active account", async () => {
    renderScreen();

    const button = await screen.findByRole("button", {
      name: "Change interval",
    });

    expect(within(tile("Payout interval")).getByRole("button")).toBe(button);
  });

  it.each([
    [
      "an organizer without the payout-account permission",
      () => hasPermission.mockReturnValue(false),
    ],
    [
      "an account Stripe holds back",
      () =>
        api.getBalance.mockResolvedValue(
          balanceDto({
            account: {
              state: "restricted",
              disconnectedOn: null,
              scheduleLabel: "Daily",
              schedule: {
                interval: "daily",
                weeklyDay: null,
                monthlyDay: null,
              },
              bankLabel: null,
            },
          }),
        ),
    ],
    [
      "a paused account",
      () =>
        api.getBalance.mockResolvedValue(
          balanceDto({
            account: {
              state: "disconnected",
              disconnectedOn: "2026-11-20T08:00:00.000Z",
              scheduleLabel: "Daily",
              schedule: {
                interval: "daily",
                weeklyDay: null,
                monthlyDay: null,
              },
              bankLabel: null,
            },
          }),
        ),
    ],
    [
      "Stripe not answering",
      () =>
        api.getBalance.mockResolvedValue(
          balanceDto({ stripe: "unavailable", balance: null }),
        ),
    ],
  ])("has no button for %s", async (_name, arrange) => {
    arrange();
    renderScreen();
    await screen.findByText("Live Event From The API");
    // Wait until the balance area has settled one way or the other.
    await waitFor(() =>
      expect(
        screen.queryByRole("status", { name: "Loading your balance" }),
      ).not.toBeInTheDocument(),
    );

    expect(
      screen.queryByRole("button", { name: "Change interval" }),
    ).not.toBeInTheDocument();
  });

  it("starts from the schedule Stripe has, and cannot save until something changes", async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    expect(dialog.getByText("Now:")).toHaveTextContent("Now: Daily");
    expect(dialog.getByLabelText("How often")).toHaveValue("daily");
    expect(
      dialog.getByRole("button", { name: "No change to save" }),
    ).toBeDisabled();
  });

  it("asks for the day only when the interval needs one, and says the result in words", async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    expect(dialog.queryByLabelText("Day of the week")).not.toBeInTheDocument();

    await user.selectOptions(dialog.getByLabelText("How often"), "weekly");
    await user.selectOptions(
      dialog.getByLabelText("Day of the week"),
      "friday",
    );

    expect(dialog.getByText("Weekly on Fridays")).toBeInTheDocument();
    expect(dialog.queryByLabelText("Day of the month")).not.toBeInTheDocument();

    await user.selectOptions(dialog.getByLabelText("How often"), "monthly");
    await user.selectOptions(dialog.getByLabelText("Day of the month"), "31");

    expect(dialog.getByText("Monthly on the 31st")).toBeInTheDocument();
    expect(dialog.getByText(/last day of\s+the month/)).toBeInTheDocument();
  });

  it("sends only the interval and its day, shows Stripe's answer on the tile and closes", async () => {
    const user = userEvent.setup();
    api.updatePayoutSchedule.mockResolvedValue({
      schedule: { interval: "weekly", weeklyDay: "friday", monthlyDay: null },
      scheduleLabel: "Weekly on Fridays",
    });
    const dialog = await openDialog(user);

    await user.selectOptions(dialog.getByLabelText("How often"), "weekly");
    await user.selectOptions(
      dialog.getByLabelText("Day of the week"),
      "friday",
    );
    await user.click(dialog.getByRole("button", { name: "Save interval" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(api.updatePayoutSchedule).toHaveBeenCalledTimes(1);
    expect(api.updatePayoutSchedule.mock.calls[0]?.[0]).toEqual({
      interval: "weekly",
      weeklyDay: "friday",
    });
    expect(
      within(tile("Payout interval")).getByText("Weekly on Fridays"),
    ).toBeInTheDocument();
    // Stripe's answer is written into the page: no second read of the balance.
    expect(api.getBalance).toHaveBeenCalledTimes(1);
  });

  it("starts from the saved schedule the next time it opens", async () => {
    const user = userEvent.setup();
    api.updatePayoutSchedule.mockResolvedValue({
      schedule: { interval: "monthly", weeklyDay: null, monthlyDay: 5 },
      scheduleLabel: "Monthly on the 5th",
    });
    const dialog = await openDialog(user);
    await user.selectOptions(dialog.getByLabelText("How often"), "monthly");
    await user.selectOptions(dialog.getByLabelText("Day of the month"), "5");
    await user.click(dialog.getByRole("button", { name: "Save interval" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: "Change interval" }));

    const again = within(await screen.findByRole("dialog"));
    expect(again.getByLabelText("How often")).toHaveValue("monthly");
    expect(again.getByLabelText("Day of the month")).toHaveValue("5");
  });

  it("keeps the dialog open and says nothing changed when Stripe refuses", async () => {
    const user = userEvent.setup();
    api.updatePayoutSchedule.mockRejectedValue(
      new ApiError(
        409,
        "PAYOUT_SCHEDULE_REJECTED",
        "Stripe did not accept this change. Nothing was changed.",
      ),
    );
    const dialog = await openDialog(user);
    await user.selectOptions(dialog.getByLabelText("How often"), "weekly");

    await user.click(dialog.getByRole("button", { name: "Save interval" }));

    expect(
      await dialog.findByText(
        "Stripe did not accept this change. Nothing was changed.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // The tile's own figure (the line under its label) still says what Stripe said before. The
    // dialog sits inside the tile in the page, so the tile is read by its label, not by "Daily".
    expect(
      screen.getByText("Payout interval", { selector: "p" }).nextElementSibling,
    ).toHaveTextContent("Daily");
    // The person can try again.
    expect(dialog.getByRole("button", { name: "Save interval" })).toBeEnabled();
  });

  it("says manual payouts are on, and offers only real intervals", async () => {
    const user = userEvent.setup();
    api.getBalance.mockResolvedValue(
      balanceDto({
        account: {
          state: "active",
          disconnectedOn: null,
          scheduleLabel: "Manual payouts",
          schedule: { interval: "manual", weeklyDay: null, monthlyDay: null },
          bankLabel: null,
        },
      }),
    );
    const dialog = await openDialog(user);

    expect(dialog.getByText(/set to manual on Stripe/)).toBeInTheDocument();
    expect(
      dialog.getAllByRole("option").map((option) => option.textContent),
    ).not.toContain("Manual");
    // Daily is the starting point and differs from manual, so it can be saved as it is.
    expect(dialog.getByRole("button", { name: "Save interval" })).toBeEnabled();
  });

  it("closes with Cancel and sends nothing", async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.updatePayoutSchedule).not.toHaveBeenCalled();
  });
});

describe("EarningsOverviewScreen: payouts (Stripe)", () => {
  it("shows what reached the bank and the recent payouts, all marked Live", async () => {
    renderScreen();
    await screen.findByText("Live Event From The API");

    expect(
      within(tile("Paid to your bank")).getByText("$42"),
    ).toBeInTheDocument();
    expect(screen.getByText("3 payouts reached your bank")).toBeInTheDocument();
    expect(
      within(tile("Paid to your bank")).getByText("Live"),
    ).toBeInTheDocument();

    const recent = screen.getByRole("region", { name: "Recent payouts" });
    expect(within(recent).getByText("Live")).toBeInTheDocument();
    expect(within(recent).getByText("Paid")).toBeInTheDocument();
    expect(within(recent).getByRole("link", { name: /\$1/ })).toHaveAttribute(
      "href",
      "/organizer/earnings/payouts/po_1Ui8aTC9BiGAPoUm8POdXMsH",
    );
    expect(screen.getByRole("link", { name: /Payouts/ })).toHaveTextContent(
      /^Payouts$/,
    );
    // None of the sample payouts is left.
    expect(screen.queryByText("$15,492")).not.toBeInTheDocument();
  });

  it("names a failed payout in OUR words, with a link to it", async () => {
    api.getPayoutsSummary.mockResolvedValue(
      summaryDto({
        failedPayout: payoutRow({
          id: "po_failedpayout01",
          amountCents: 8_000,
          status: "failed",
          arrivesAt: null,
          failureMessage: "The bank account number is not valid.",
        }),
      }),
    );
    renderScreen();

    expect(
      await screen.findByText(/^Your payout of \$80 on .* failed$/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The bank account number is not valid\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View payout" })).toHaveAttribute(
      "href",
      "/organizer/earnings/payouts/po_failedpayout01",
    );
  });

  it("shows a skeleton for the payouts and no made-up figures while Stripe is asked", async () => {
    api.getPayoutsSummary.mockReturnValue(new Promise(() => undefined));
    renderScreen();

    await screen.findByText("Live Event From The API");

    expect(
      screen.getByRole("status", { name: "Loading your payouts" }),
    ).toBeInTheDocument();
    expect(
      within(tile("Paid to your bank")).getByText("—"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Recent payouts")).not.toBeInTheDocument();
  });

  it("says the payouts could not be loaded, never 'no payouts yet', and keeps the rest", async () => {
    const user = userEvent.setup();
    api.getPayoutsSummary.mockRejectedValueOnce(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );
    renderScreen();

    expect(
      await screen.findByText("We could not load your payouts"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No payouts yet/)).not.toBeInTheDocument();
    expect(
      within(tile("Paid to your bank")).getByText("—"),
    ).toBeInTheDocument();
    // The sales and the balance are unaffected.
    expect(
      await screen.findByText("Live Event From The API"),
    ).toBeInTheDocument();
    expect(screen.getByText("Available to pay out")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByText("3 payouts reached your bank"),
    ).toBeInTheDocument();
  });

  it("says there are no payouts yet when Stripe really has none", async () => {
    api.getPayoutsSummary.mockResolvedValue(
      summaryDto({
        recent: [],
        paidToBankCents: 0,
        paidCount: 0,
      }),
    );
    renderScreen();

    expect(await screen.findByText(/No payouts yet/)).toBeInTheDocument();
    expect(screen.getByText("0 payouts reached your bank")).toBeInTheDocument();
  });
});

describe("EarningsOverviewScreen: nothing is sample data any more", () => {
  it("has no Preview picker and no Static badge", async () => {
    renderScreen();
    await screen.findByText("Live Event From The API");

    expect(screen.queryByLabelText("Preview state")).not.toBeInTheDocument();
    expect(screen.queryByText("Static")).not.toBeInTheDocument();
  });
});
