/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { formatMoney } from "@/src/features/payments";
import {
  revenueFor,
  sampleRevenueOverview,
  SAMPLE_NOW,
  STALE_NOW,
  type RevenueScenario,
} from "../../utils/revenue.sample";
import { DEFAULT_RANGE } from "../../utils/revenue-view";
import { RevenueOverviewScreen } from "../RevenueOverviewScreen";
import { RevenueOverviewView } from "../RevenueOverviewView";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));

type Props = ComponentProps<typeof RevenueOverviewView>;

const exact = (cents: number) => formatMoney(cents, { fixed: true });

function setup(
  scenario: RevenueScenario = "normal",
  over: Partial<Props> = {},
) {
  const handlers = {
    onRangeApply: jest.fn(),
    onRefresh: jest.fn(),
    onRetry: jest.fn(),
  };
  render(
    <RevenueOverviewView
      state="ready"
      overview={revenueFor(scenario)}
      range={DEFAULT_RANGE}
      now={scenario === "stale" ? STALE_NOW : SAMPLE_NOW}
      {...handlers}
      {...over}
    />,
  );
  return handlers;
}

const { breakdown } = sampleRevenueOverview;

describe("RevenueOverviewView: the normal overview", () => {
  it("has the title, the tabs with their counts, and the actions switched off for now", () => {
    setup();

    expect(
      screen.getByRole("heading", { name: "Platform revenue" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: /Transactions/ })).toHaveAttribute(
      "href",
      "/admin/revenue/transactions",
    );
    expect(screen.getByText("133")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Payouts/ })).toHaveAttribute(
      "href",
      "/admin/revenue/payouts",
    );
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Open Stripe dashboard" }),
    ).toBeDisabled();
  });

  it("shows net revenue and how it adds up", () => {
    setup();

    expect(
      screen.getByText("Net revenue · 1 – 30 Nov 2026"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("After refunds and Stripe's processing cost"),
    ).toBeInTheDocument();

    const rows = screen.getByText("How it adds up").parentElement!;
    expect(within(rows).getByText("Fees collected")).toBeInTheDocument();
    expect(
      within(rows).getByText(/128 payments × \$50\.00/),
    ).toBeInTheDocument();
    expect(within(rows).getByText("$6,400.00")).toBeInTheDocument();
    expect(within(rows).getByText(/5 refunds/)).toBeInTheDocument();
    expect(within(rows).getByText("−$250.00")).toBeInTheDocument();
    expect(within(rows).getByText(/paid by the platform/)).toBeInTheDocument();
    expect(
      within(rows).getByText(`−${exact(breakdown.stripeCostCents)}`),
    ).toBeInTheDocument();
    // The big number and the last row are both the net.
    expect(screen.getAllByText(exact(breakdown.netCents))).toHaveLength(2);
  });

  it("shows the fee in force and the change that is scheduled", () => {
    setup();
    expect(
      screen.getByText(/Fee in force: \$50 per payment\./),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/A change to \$60 starts on Fri 1 Jan 2027, 00:00/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Payments before then keep \$50\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Platform fee" })).toHaveAttribute(
      "href",
      "/admin/platform-fee",
    );
    expect(
      screen.getByRole("link", { name: "How the money moves" }),
    ).toHaveAttribute("href", "/admin/revenue/money-flow");
  });

  it("shows the four tiles: two from our records, two from Stripe", () => {
    setup();
    const tile = (label: string) =>
      screen.getByText(label, { selector: "p" }).parentElement!;

    expect(within(tile("Payments")).getByText("128")).toBeInTheDocument();
    expect(screen.getByText("5 refunds in the range")).toBeInTheDocument();
    expect(
      within(tile("Payment volume")).getByText(
        formatMoney(sampleRevenueOverview.volumeCents),
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Charged to attendees, fees included"),
    ).toBeInTheDocument();
    expect(
      within(tile("Platform balance")).getByText("$32.02"),
    ).toBeInTheDocument();
    expect(screen.getByText("Available · $319.28 pending")).toBeInTheDocument();
    expect(
      within(tile("On its way to the bank")).getByText("$1,053.52"),
    ).toBeInTheDocument();
    expect(screen.getByText("Arrives Wed 2 Dec")).toBeInTheDocument();
  });

  it("shows fees per day as a chart a screen reader can read", async () => {
    setup();
    expect(screen.getByText("Fees collected per day")).toBeInTheDocument();
    expect(
      screen.getByText(
        "1 – 30 Nov 2026 · $6,400 in total, before refunds and Stripe's cost",
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("img", {
        name: "Fees collected per day, 1 – 30 Nov 2026",
      }),
    ).toBeInTheDocument();
  });

  it("ranks the top organizers by fees", () => {
    setup();
    const card = screen.getByRole("region", { name: "Top organizers" });
    const rows = within(card).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(6);
    expect(
      within(rows[0]).getByText("Gujarat Tech Community"),
    ).toBeInTheDocument();
    expect(within(rows[0]).getByText("Kavya Menon")).toBeInTheDocument();
    expect(within(rows[0]).getByText("61")).toBeInTheDocument();
    expect(within(rows[0]).getByText("$2,900")).toBeInTheDocument();
    expect(
      within(card).getByRole("link", { name: "All organizers" }),
    ).toHaveAttribute("href", "/admin/organizers");
  });

  it("says our records match Stripe's, and when it was last checked", () => {
    setup();
    const card = screen.getByRole("region", { name: "Matches Stripe" });
    expect(within(card).getByText("All match")).toBeInTheDocument();
    expect(within(card).getByText(/128 = 128/)).toBeInTheDocument();
    expect(
      within(card).getByText(/\$6,400\.00 = \$6,400\.00/),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/−\$250\.00 = −\$250\.00/),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/Last check 1 Dec 2026, 06:00/),
    ).toBeInTheDocument();
  });

  it("says the organizers keep the full price, so none of the fee is theirs", () => {
    setup();
    expect(
      screen.getByText(/Organizers always receive the full price they set/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("RevenueOverviewView: the states", () => {
  it("says there are no payments in the range and offers the last 30 days", async () => {
    const user = userEvent.setup();
    const { onRangeApply } = setup("no_payments");

    expect(
      screen.getByText("No payments in this date range"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Fees show up here once attendees pay/),
    ).toBeInTheDocument();
    expect(screen.queryByText("How it adds up")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show last 30 days" }));
    expect(onRangeApply).toHaveBeenCalledWith({
      from: "2026-11-02",
      to: "2026-12-01",
    });
  });

  it("warns that every payment costs money when the fee is zero", () => {
    setup("zero_fee");
    expect(
      screen.getByText("The fee is $0, so every payment costs money"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Net revenue · 1 – 30 Jun 2026"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("−$412.38").length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Fee in force: \$0 per payment\./),
    ).toBeInTheDocument();
  });

  it("shows a net below zero as it is, with a minus sign and the reason", () => {
    setup("net_negative");
    expect(
      screen.getByText("Refunds returned more fees than were collected"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("−$62.40").length).toBeGreaterThan(0);
    const rows = screen.getByText("How it adds up").parentElement!;
    expect(within(rows).getByText("$150.00")).toBeInTheDocument();
    expect(within(rows).getByText("−$150.00")).toBeInTheDocument();
  });

  it("hides the Stripe figures when Stripe does not answer, and keeps ours", async () => {
    const user = userEvent.setup();
    const { onRefresh } = setup("stripe_unavailable");

    expect(screen.getByText("Stripe is not answering")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Fees and the chart come from our records and are correct/,
      ),
    ).toBeInTheDocument();
    const tile = (label: string) =>
      screen.getByText(label, { selector: "p" }).parentElement!;
    expect(within(tile("Platform balance")).getByText("—")).toBeInTheDocument();
    expect(
      within(tile("On its way to the bank")).getByText("—"),
    ).toBeInTheDocument();
    expect(within(tile("Payments")).getByText("128")).toBeInTheDocument();
    expect(screen.getByText("$6,400.00")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("says our records differ from Stripe's and by how much", () => {
    setup("mismatch");
    expect(
      screen.getByText("Our records differ from Stripe"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /we count 128 payments and Stripe counts 127\. The gap is \$50\.00 in fees/,
      ),
    ).toBeInTheDocument();
    const card = screen.getByRole("region", { name: "Matches Stripe" });
    expect(within(card).getByText("Some numbers differ")).toBeInTheDocument();
    expect(within(card).getByText(/128 ≠ 127/)).toBeInTheDocument();
    expect(
      within(card).getByText(/\$6,400\.00 ≠ \$6,350\.00/),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/−\$250\.00 = −\$250\.00/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Show the missing payment" }),
    ).toBeDisabled();
  });

  it("warns that the platform balance is below zero", () => {
    setup("balance_negative");
    expect(
      screen.getByText("The Stripe balance is below zero"),
    ).toBeInTheDocument();
    expect(screen.getByText("−$118.40", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Available · $212.00 pending")).toBeInTheDocument();
  });

  it("says the balance is a few minutes old, and refreshes on request", async () => {
    const user = userEvent.setup();
    const { onRefresh } = setup("stale");

    expect(screen.getByText("Showing numbers from 11:42")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("does not call fresh numbers old", () => {
    setup("normal");
    expect(screen.queryByText(/Showing numbers from/)).not.toBeInTheDocument();
  });

  it("adds up both fees of a range that spans a fee change", () => {
    setup("fee_change");
    const note = screen
      .getByText("The fee changed during this period")
      .closest("[role]")!;
    expect(
      within(note as HTMLElement).getByText(/Dec 2026 · 96 payments × \$50/),
    ).toBeInTheDocument();
    expect(
      within(note as HTMLElement).getByText("$4,800.00"),
    ).toBeInTheDocument();
    expect(
      within(note as HTMLElement).getByText(/Jan 2027 · 40 payments × \$60/),
    ).toBeInTheDocument();
    expect(
      within(note as HTMLElement).getByText("$2,400.00"),
    ).toBeInTheDocument();
    expect(
      within(note as HTMLElement).getByText("$7,200.00"),
    ).toBeInTheDocument();
  });

  it("says a payout to the platform bank failed, and links to the payouts", () => {
    setup("payout_failed");
    expect(
      screen.getByText("A payout to the platform bank failed"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The \$610\.60 sent on Mon 23 Nov did not arrive/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View payouts" })).toHaveAttribute(
      "href",
      "/admin/revenue/payouts",
    );
  });

  it("shows a skeleton while loading, and an error that can be retried", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <RevenueOverviewView
        state="loading"
        overview={sampleRevenueOverview}
        range={DEFAULT_RANGE}
        now={SAMPLE_NOW}
        onRangeApply={jest.fn()}
        onRefresh={jest.fn()}
        onRetry={jest.fn()}
      />,
    );
    expect(
      screen.getByRole("status", { name: "Loading revenue" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("How it adds up")).not.toBeInTheDocument();

    const onRetry = jest.fn();
    rerender(
      <RevenueOverviewView
        state="error"
        overview={sampleRevenueOverview}
        range={DEFAULT_RANGE}
        now={SAMPLE_NOW}
        onRangeApply={jest.fn()}
        onRefresh={jest.fn()}
        onRetry={onRetry}
      />,
    );
    expect(
      screen.getByText("We could not load platform revenue"),
    ).toBeInTheDocument();
    expect(screen.getByText(/No money is affected/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("the date range", () => {
  it("applies a valid range the person picks", async () => {
    const user = userEvent.setup();
    const { onRangeApply } = setup();

    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Date range"), "7_days");
    expect(screen.getByLabelText("From")).toHaveValue("2026-11-25");
    expect(screen.getByLabelText("To")).toHaveValue("2026-12-01");

    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(onRangeApply).toHaveBeenCalledWith({
      from: "2026-11-25",
      to: "2026-12-01",
    });
  });

  it("refuses a start after the end, with the board's words, and keeps Apply off", async () => {
    const user = userEvent.setup();
    const { onRangeApply } = setup();

    const from = screen.getByLabelText("From");
    await user.clear(from);
    await user.type(from, "2026-11-21");
    const to = screen.getByLabelText("To");
    await user.clear(to);
    await user.type(to, "2026-11-09");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "The start date is after the end date. Pick a start date on or before 9 Nov 2026.",
    );
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    expect(onRangeApply).not.toHaveBeenCalled();
  });

  it("refuses a range longer than 12 months, and says how long it is", async () => {
    const user = userEvent.setup();
    setup();

    const from = screen.getByLabelText("From");
    await user.clear(from);
    await user.type(from, "2026-01-01");
    const to = screen.getByLabelText("To");
    await user.clear(to);
    await user.type(to, "2027-03-01");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Pick a range of 12 months or less. This one is 14 months.",
    );
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("says what the chosen range is and how the chart groups it", () => {
    setup();
    expect(
      screen.getByText(
        /1 – 30 Nov 2026 · 30 days\. Up to 12 months\. India time\./,
      ),
    ).toBeInTheDocument();
  });
});

describe("RevenueOverviewScreen", () => {
  it("is marked Static and lets a reviewer preview each state", async () => {
    const user = userEvent.setup();
    render(<RevenueOverviewScreen />);

    expect(screen.getByText("Static")).toBeInTheDocument();
    const preview = screen.getByLabelText("Preview state");

    await user.selectOptions(preview, "loading");
    expect(
      screen.getByRole("status", { name: "Loading revenue" }),
    ).toBeInTheDocument();

    await user.selectOptions(preview, "error");
    expect(
      screen.getByText("We could not load platform revenue"),
    ).toBeInTheDocument();

    await user.selectOptions(preview, "mismatch");
    expect(
      screen.getByText("Our records differ from Stripe"),
    ).toBeInTheDocument();

    await user.selectOptions(preview, "stale");
    expect(screen.getByText("Showing numbers from 11:42")).toBeInTheDocument();
  });

  it("follows the range the person applies: the label and the chart grouping", async () => {
    const user = userEvent.setup();
    render(<RevenueOverviewScreen />);

    const from = screen.getByLabelText("From");
    await user.clear(from);
    await user.type(from, "2026-09-01");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    // (en-GB writes September as "Sept", like everywhere else in the app.)
    expect(
      screen.getByText(/Net revenue · 1 Sept – 30 Nov 2026/),
    ).toBeInTheDocument();
    // 91 days: one bar per week.
    expect(screen.getByText("Fees collected per week")).toBeInTheDocument();
  });
});
