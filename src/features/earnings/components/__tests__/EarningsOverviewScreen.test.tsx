/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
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
    getBalance: jest.fn(),
    getPayoutsSummary: jest.fn(),
  },
}));
const api = jest.mocked(earningsApiService);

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
  events: [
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
  api.getOverview.mockResolvedValue(LIVE);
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
    expect(screen.getByText("Live Event From The API")).toBeInTheDocument();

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
    expect(screen.getByText("Live Event From The API")).toBeInTheDocument();
  });

  it("uses the real account: one Stripe holds back says payouts are paused", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({
        account: {
          state: "restricted",
          disconnectedOn: null,
          scheduleLabel: "Daily",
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
    expect(screen.getByText("Live Event From The API")).toBeInTheDocument();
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
