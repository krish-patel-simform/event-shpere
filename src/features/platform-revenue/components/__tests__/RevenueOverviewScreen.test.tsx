/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { revenueApiService } from "../../api/revenue-api.service";
import type { RevenueOverviewDto } from "../../schemas/revenue-overview.schemas";
import type { RevenueBalanceDto } from "../../schemas/revenue-payouts.schemas";
import type { RevenueStripeSummaryDto } from "../../schemas/revenue-stripe-summary.schemas";
import { RevenueOverviewScreen } from "../RevenueOverviewScreen";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));
jest.mock("../../api/revenue-api.service", () => ({
  revenueApiService: {
    getOverview: jest.fn(),
    getBalance: jest.fn(),
    getStripeSummary: jest.fn(),
  },
}));
const api = jest.mocked(revenueApiService);

/** What OUR records count: 3 payments and 1 refund; the chart and top organizers hold $105.00 of fees. */
const OVERVIEW: RevenueOverviewDto = {
  fee: { currentCents: 500, scheduled: null },
  breakdown: { paymentCount: 3, refundCount: 1 },
  feeChange: null,
  volumeCents: 50_500,
  days: [
    { date: "2026-11-27", count: 2, feesCents: 10_000 },
    { date: "2026-11-30", count: 1, feesCents: 500 },
  ],
  groupBy: "day",
  topOrganizers: [
    {
      id: "25ecb2a6-d2f5-41c1-bae4-0eccc17b2944",
      name: "KP Organizor LTD",
      owner: "KP Organizor",
      payments: 3,
      volumeCents: 50_500,
      refunds: 1,
      feesCents: 10_500,
    },
  ],
};

/** What STRIPE says: the same payments and fees, $36.00 of processing cost, a net of $69.00. */
function summaryDto(
  over: Partial<RevenueStripeSummaryDto> = {},
): RevenueStripeSummaryDto {
  return {
    stripe: "ok",
    figures: {
      paymentCount: 3,
      refundCount: 1,
      feesCollectedCents: 10_500,
      feesReturnedCents: 0,
      stripeCostCents: 3_600,
      netCents: 6_900,
    },
    asOf: new Date().toISOString(),
    ...over,
  };
}

/** Stripe's answer; `asOf` is "now" so the "numbers are a few minutes old" notice stays away. */
function balanceDto(over: Partial<RevenueBalanceDto> = {}): RevenueBalanceDto {
  return {
    stripe: "ok",
    balances: {
      availableCents: 321,
      pendingCents: -117,
      inTransitCents: 0,
      inTransitArrivesAt: null,
    },
    failedPayout: null,
    scheduleLabel: "Daily",
    schedule: { interval: "daily", weeklyDay: null, monthlyDay: null },
    asOf: new Date().toISOString(),
    ...over,
  };
}

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RevenueOverviewScreen />
    </QueryClientProvider>,
  );
}

const tile = (label: string) =>
  screen.getByText(label, { selector: "p" }).parentElement!;

/** The "How it adds up" rows of the net revenue card. */
const adds = () =>
  screen.getByText("How it adds up").parentElement!.parentElement!;

beforeEach(() => {
  jest.clearAllMocks();
  api.getOverview.mockResolvedValue(OVERVIEW);
  api.getBalance.mockResolvedValue(balanceDto());
  api.getStripeSummary.mockResolvedValue(summaryDto());
});

describe("RevenueOverviewScreen: Refresh", () => {
  it("reads all three sources again and shows the skeleton until each has answered", async () => {
    const user = userEvent.setup();
    renderScreen();
    await waitFor(() =>
      expect(
        screen.queryByRole("status", { name: "Loading revenue" }),
      ).toBeNull(),
    );
    const firstAnswer = api.getOverview.mock.results[0].value;
    let answer!: () => void;
    const gate = new Promise<void>((resolve) => (answer = resolve));
    api.getOverview.mockImplementationOnce(() => gate.then(() => firstAnswer));

    await user.click(screen.getAllByRole("button", { name: "Refresh" })[0]);

    expect(
      screen.getByRole("status", { name: "Loading revenue" }),
    ).toBeInTheDocument();
    expect(api.getOverview).toHaveBeenCalledTimes(2);
    expect(api.getBalance).toHaveBeenCalledTimes(2);
    expect(api.getStripeSummary).toHaveBeenCalledTimes(2);

    answer();
    await waitFor(() =>
      expect(
        screen.queryByRole("status", { name: "Loading revenue" }),
      ).toBeNull(),
    );
    expect(screen.getAllByRole("button", { name: "Refresh" })[0]).toBeEnabled();
  });
});

describe("RevenueOverviewScreen: our records", () => {
  it("shows a skeleton, then the volume and the payments from the API", async () => {
    renderScreen();

    expect(
      screen.getByRole("status", { name: "Loading revenue" }),
    ).toBeInTheDocument();

    expect(await screen.findByText("Fees collected")).toBeInTheDocument();
    expect(within(tile("Payments")).getByText("3")).toBeInTheDocument();
    expect(screen.getByText("1 refunds in the range")).toBeInTheDocument();
    expect(
      within(tile("Payment volume")).getByText("$505"),
    ).toBeInTheDocument();
    // None of the sample figures is left.
    expect(screen.queryByText("$6,400.00")).not.toBeInTheDocument();
    expect(screen.queryByText("DevFest Gujarat 2027")).not.toBeInTheDocument();
  });

  it("asks for the last 30 days at first, as whole days", async () => {
    renderScreen();
    await screen.findByText("Fees collected");

    const range = {
      from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    };
    expect(api.getOverview).toHaveBeenCalledWith(range);
    expect(api.getStripeSummary).toHaveBeenCalledWith(range);
  });

  it("marks what is live as Live", async () => {
    renderScreen();
    await screen.findByText("Fees collected");

    expect(within(tile("Payments")).getByText("Live")).toBeInTheDocument();
    expect(
      within(tile("Payment volume")).getByText("Live"),
    ).toBeInTheDocument();
    expect(
      within(tile("Platform balance")).getByText("Live"),
    ).toBeInTheDocument();
    const top = screen.getByRole("region", { name: "Top organizers" });
    expect(within(top).getByText("Live")).toBeInTheDocument();
  });

  it("lists the top organizers with no net column: a Stripe ledger line names no organizer", async () => {
    renderScreen();
    await screen.findByText("Fees collected");

    const top = screen.getByRole("region", { name: "Top organizers" });
    const row = within(top).getByText("KP Organizor LTD").closest("tr")!;
    expect(within(row).getByText("$105")).toBeInTheDocument();
    expect(within(top).queryByText("Net to platform")).not.toBeInTheDocument();
  });

  it("explains a fee change inside the range", async () => {
    api.getOverview.mockResolvedValue({
      ...OVERVIEW,
      feeChange: [
        { label: "Before 30 Nov 2026", count: 2, feeCents: 5_000 },
        { label: "From 30 Nov 2026", count: 1, feeCents: 500 },
      ],
    });
    renderScreen();

    expect(
      await screen.findByText("The fee changed during this period"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Before 30 Nov 2026 · 2 payments/),
    ).toBeInTheDocument();
  });

  it("says no payments in the range, and offers the last 30 days", async () => {
    api.getOverview.mockResolvedValue({
      ...OVERVIEW,
      breakdown: { paymentCount: 0, refundCount: 0 },
      volumeCents: 0,
      topOrganizers: [],
      days: [],
    });
    renderScreen();

    expect(
      await screen.findByText("No payments in this date range"),
    ).toBeInTheDocument();
  });

  it("says no money is affected when the API fails, and tries again on request", async () => {
    const user = userEvent.setup();
    api.getOverview.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL", "boom"),
    );
    renderScreen();

    expect(
      await screen.findByText("We could not load platform revenue"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Fees collected")).toBeInTheDocument();
  });

  it("reads again for a new range (our records and Stripe's ledger), and does not ask the balance again", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText("Fees collected");
    expect(api.getBalance).toHaveBeenCalledTimes(1);

    const from = screen.getByLabelText("From");
    await user.clear(from);
    await user.type(from, "2026-09-01");
    const to = screen.getByLabelText("To");
    await user.clear(to);
    await user.type(to, "2026-11-30");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    const range = { from: "2026-09-01", to: "2026-11-30" };
    await waitFor(() =>
      expect(api.getOverview).toHaveBeenLastCalledWith(range),
    );
    await waitFor(() =>
      expect(api.getStripeSummary).toHaveBeenLastCalledWith(range),
    );
    expect(api.getBalance).toHaveBeenCalledTimes(1);
  });
});

describe("RevenueOverviewScreen: fees, Stripe's cost and the net (Stripe's ledger)", () => {
  it("shows the fees collected, the fees returned, Stripe's cost and the net from Stripe, not from our records", async () => {
    // Stripe collected $108.00 on 4 payments; our records say $105.00 on 3. The screen shows Stripe's.
    api.getStripeSummary.mockResolvedValue(
      summaryDto({
        figures: {
          paymentCount: 4,
          refundCount: 2,
          feesCollectedCents: 10_800,
          feesReturnedCents: 500,
          stripeCostCents: 3_600,
          netCents: 6_700,
        },
      }),
    );
    renderScreen();
    await screen.findByText("Fees collected");

    await waitFor(() =>
      expect(within(adds()).getByText("$108.00")).toBeInTheDocument(),
    );
    expect(within(adds()).getByText(/4 payments/)).toBeInTheDocument();
    expect(within(adds()).getByText(/2 refunds/)).toBeInTheDocument();
    expect(within(adds()).getByText("−$5.00")).toBeInTheDocument();
    expect(within(adds()).getByText("−$36.00")).toBeInTheDocument();
    // The net: $108 - $5 - $36, both as the big number and as the last row.
    expect(screen.getAllByText("$67.00")).toHaveLength(2);
    // Our own $105.00 of fees is not shown in the card.
    expect(within(adds()).queryByText("$105.00")).not.toBeInTheDocument();
  });

  it("says where the figures come from: Stripe, marked Live", async () => {
    renderScreen();
    await screen.findByText("Fees collected");

    await waitFor(() =>
      expect(
        within(adds()).getByText(/Every figure above is Stripe's/),
      ).toBeInTheDocument(),
    );
    expect(within(adds()).getByText("Live")).toBeInTheDocument();
  });

  it("shows a net below zero as it is", async () => {
    api.getStripeSummary.mockResolvedValue(
      summaryDto({
        figures: {
          paymentCount: 3,
          refundCount: 0,
          feesCollectedCents: 1_000,
          feesReturnedCents: 0,
          stripeCostCents: 1_200,
          netCents: -200,
        },
      }),
    );
    renderScreen();
    await screen.findByText("Fees collected");

    await waitFor(() =>
      expect(screen.getAllByText("−$2.00").length).toBeGreaterThan(0),
    );
  });

  it("shows dashes, not zeros, while Stripe is still being asked", async () => {
    api.getStripeSummary.mockReturnValue(new Promise(() => undefined));
    renderScreen();
    await screen.findByText("Fees collected");

    expect(
      screen.getByText("Waiting for Stripe's processing cost."),
    ).toBeInTheDocument();
    expect(within(adds()).getAllByText("—").length).toBeGreaterThanOrEqual(4);
    expect(within(adds()).queryByText("$0.00")).not.toBeInTheDocument();
    // Our own figures are already there.
    expect(within(tile("Payments")).getByText("3")).toBeInTheDocument();
  });

  it("says Stripe is not answering, shows dashes and keeps every figure of our records", async () => {
    api.getStripeSummary.mockResolvedValue(
      summaryDto({ stripe: "unavailable", figures: null }),
    );
    renderScreen();
    await screen.findByText("Fees collected");

    expect(
      await screen.findByText(
        /Stripe is not answering, so its processing cost and the net are not shown/,
      ),
    ).toBeInTheDocument();
    expect(within(adds()).getAllByText("—").length).toBeGreaterThanOrEqual(4);
    expect(within(tile("Payments")).getByText("3")).toBeInTheDocument();
    expect(
      within(tile("Payment volume")).getByText("$505"),
    ).toBeInTheDocument();
  });

  it("treats a failure of our own server like Stripe not answering", async () => {
    api.getStripeSummary.mockRejectedValue(
      new ApiError(500, "INTERNAL", "boom"),
    );
    renderScreen();
    await screen.findByText("Fees collected");

    expect(
      await screen.findByText(
        /Stripe is not answering, so its processing cost/,
      ),
    ).toBeInTheDocument();
  });

  it("asks for a shorter range when there are too many Stripe lines to add up", async () => {
    api.getStripeSummary.mockResolvedValue(
      summaryDto({ stripe: "too_large", figures: null }),
    );
    renderScreen();
    await screen.findByText("Fees collected");

    expect(
      await screen.findByText(/too many Stripe lines to add up/),
    ).toBeInTheDocument();
    expect(within(adds()).getAllByText("—").length).toBeGreaterThanOrEqual(4);
  });
});

describe("RevenueOverviewScreen: no cross-check of our records against Stripe's", () => {
  it("shows no 'Matches Stripe' card and no 'records differ' notice, even when the two disagree", async () => {
    // Stripe says 4 payments and $110.00; our records say 3 and $105.00. Nothing compares them.
    api.getStripeSummary.mockResolvedValue(
      summaryDto({
        figures: {
          paymentCount: 4,
          refundCount: 1,
          feesCollectedCents: 11_000,
          feesReturnedCents: 0,
          stripeCostCents: 3_600,
          netCents: 7_400,
        },
      }),
    );
    renderScreen();
    await screen.findByText("Fees collected");
    await waitFor(() =>
      expect(within(adds()).getByText("$110.00")).toBeInTheDocument(),
    );

    expect(
      screen.queryByRole("region", { name: "Matches Stripe" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("All match")).not.toBeInTheDocument();
    expect(screen.queryByText("Some numbers differ")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Our records differ from Stripe"),
    ).not.toBeInTheDocument();
  });

  it("has no Preview picker", async () => {
    renderScreen();
    await screen.findByText("Fees collected");

    expect(screen.queryByLabelText("Preview state")).not.toBeInTheDocument();
  });
});

describe("RevenueOverviewScreen: no payout interval here", () => {
  it("leaves the payout interval, and the button to change it, to the Payouts tab", async () => {
    renderScreen();
    await waitFor(() =>
      expect(screen.getByText("Platform balance")).toBeInTheDocument(),
    );

    expect(screen.queryByText("Payout interval")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Change interval" }),
    ).not.toBeInTheDocument();
  });
});

describe("RevenueOverviewScreen: the platform balance (Stripe)", () => {
  it("shows Stripe's balance, including a pending amount below zero", async () => {
    renderScreen();
    await screen.findByText("Fees collected");

    const balance = await within(tile("Platform balance")).findByText("$3.21");
    expect(balance).toBeInTheDocument();
    expect(screen.getByText("Available · −$1.17 pending")).toBeInTheDocument();
  });

  it("shows money on its way to the bank", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({
        balances: {
          availableCents: 321,
          pendingCents: 0,
          inTransitCents: 70_000,
          inTransitArrivesAt: "2026-12-02T00:00:00.000Z",
        },
      }),
    );
    renderScreen();
    await screen.findByText("Fees collected");

    expect(
      await within(tile("On its way to the bank")).findByText("$700.00"),
    ).toBeInTheDocument();
    expect(screen.getByText("Arrives Wed 2 Dec")).toBeInTheDocument();
  });

  it("is not 'not answering' while Stripe is still being asked, and shows dashes", async () => {
    api.getBalance.mockReturnValue(new Promise(() => undefined));
    renderScreen();

    await screen.findByText("Fees collected");

    expect(
      screen.queryByText("Stripe is not answering"),
    ).not.toBeInTheDocument();
    expect(within(tile("Platform balance")).getByText("—")).toBeInTheDocument();
    expect(screen.getAllByText("Waiting for Stripe").length).toBeGreaterThan(0);
    // No "numbers are old" notice from a missing time.
    expect(screen.queryByText(/Showing numbers from/)).not.toBeInTheDocument();
  });

  it("says Stripe is not answering, hides the balance, and keeps our records", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({ stripe: "unavailable", balances: null }),
    );
    renderScreen();

    expect(
      await screen.findByText("Stripe is not answering"),
    ).toBeInTheDocument();
    expect(within(tile("Platform balance")).getByText("—")).toBeInTheDocument();
    expect(within(tile("Payments")).getByText("3")).toBeInTheDocument();
  });

  it("warns about a payout to the platform bank that failed", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({
        failedPayout: {
          id: "po_failedpayout01",
          sentAt: "2026-12-01T08:00:00.000Z",
          arrivesAt: null,
          amountCents: 8_000,
          bankLabel: "STRIPE TEST BANK ••0009",
          status: "failed",
        },
      }),
    );
    renderScreen();

    expect(
      await screen.findByText("A payout to the platform bank failed"),
    ).toBeInTheDocument();
    expect(screen.getByText(/The \$80\.00 sent on/)).toBeInTheDocument();
  });

  it("warns when the platform balance is below zero", async () => {
    api.getBalance.mockResolvedValue(
      balanceDto({
        balances: {
          availableCents: -500,
          pendingCents: 0,
          inTransitCents: 0,
          inTransitArrivesAt: null,
        },
      }),
    );
    renderScreen();

    expect(
      await screen.findByText("The Stripe balance is below zero"),
    ).toBeInTheDocument();
  });
});
