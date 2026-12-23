/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { renderWithClient as render } from "../../__fixtures__/render";
import { earningsApiService } from "../../api/earnings-api.service";
import {
  overviewFor,
  SAMPLE_NOW,
  STALE_NOW,
  type OverviewScenario,
} from "../../utils/earnings.sample";
import { EarningsOverviewView } from "../EarningsOverviewView";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));

// The "Earnings by event" card reads its own page from the server.
jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { listEventEarnings: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

/** What the API answers for the sample figures of the old design: three events, with the Total. */
const SAMPLE_EVENT_PAGE = {
  items: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      title: "DevFest Gujarat 2027",
      tickets: 25,
      seats: 14,
      salesCents: 4_448_600,
      refundedCents: 320_000,
      netCents: 4_128_600,
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Ahmedabad Web Summit 2026",
      tickets: 12,
      seats: 0,
      salesCents: 958_800,
      refundedCents: 0,
      netCents: 958_800,
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      title: "Surat Dev Meetup #14",
      tickets: 10,
      seats: 0,
      salesCents: 299_000,
      refundedCents: 20_000,
      netCents: 279_000,
    },
  ],
  meta: {
    page: 1,
    pageSize: 10,
    total: 3,
    totals: {
      tickets: 47,
      seats: 14,
      salesCents: 5_706_400,
      refundedCents: 340_000,
      netCents: 5_366_400,
    },
  },
};

beforeEach(() => {
  jest.resetAllMocks();
  api.listEventEarnings.mockResolvedValue(SAMPLE_EVENT_PAGE);
});

type Props = ComponentProps<typeof EarningsOverviewView>;

function setup(
  scenario: OverviewScenario = "normal",
  over: Partial<Props> = {},
) {
  const handlers = {
    onPeriodChange: jest.fn(),
    onRefresh: jest.fn(),
    onRetry: jest.fn(),
  };
  render(
    <EarningsOverviewView
      state="ready"
      overview={overviewFor(scenario)}
      period="30_days"
      now={scenario === "stale" ? STALE_NOW : SAMPLE_NOW}
      {...handlers}
      {...over}
    />,
  );
  return handlers;
}

describe("EarningsOverviewView: the normal overview", () => {
  it("has the title, the tabs without counts, the dashboard button and no CSV export", () => {
    setup();

    expect(
      screen.getByRole("heading", { name: "Earnings" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: /Transactions/ })).toHaveAttribute(
      "href",
      "/organizer/earnings/transactions",
    );
    expect(screen.getByRole("link", { name: /Payouts/ })).toHaveAttribute(
      "href",
      "/organizer/earnings/payouts",
    );
    // No count beside a tab: Stripe's lists have no total.
    expect(
      screen.getByRole("link", { name: /Transactions/ }),
    ).toHaveTextContent(/^Transactions$/);
    expect(screen.getByRole("link", { name: /Payouts/ })).toHaveTextContent(
      /^Payouts$/,
    );
    expect(screen.queryByRole("button", { name: /Export CSV/ })).toBeNull();
    // The dashboard button is live (the same API as the Payout account page).
    expect(
      screen.getByRole("button", { name: "Open Stripe dashboard" }),
    ).toBeEnabled();
  });

  it("says payouts are on, with the schedule and the bank", () => {
    setup();
    expect(screen.getByText("Payouts are on")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Weekly on Fridays to HDFC Bank ••4821. Stripe sets the exact timing.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Payout account" }),
    ).toHaveAttribute("href", "/organizer/payout");
  });

  it("shows where the money is", () => {
    setup();
    // The big card and the "Available" tile both say $8,395.
    expect(screen.getAllByText("$8,395")).toHaveLength(2);
    expect(
      screen.getByText("Next payout Fri 4 Dec · to HDFC Bank ••4821"),
    ).toBeInTheDocument();
    const where = screen.getByRole("region", { name: "Where your money is" });
    expect(within(where).getByText("$7,999")).toBeInTheDocument();
    expect(within(where).getByText("Held for a few days")).toBeInTheDocument();
    expect(within(where).getByText("$15,492")).toBeInTheDocument();
    expect(
      within(where).getByText("On its way to your bank"),
    ).toBeInTheDocument();
  });

  it("shows the sales, refunds and what reached the bank", () => {
    setup();
    // Each figure is a tile: its label, its value and its note sit in one box (the same sales
    // figure is also the event table's total, so the queries stay inside the tile).
    const tile = (label: string) =>
      screen.getByText(label, { selector: "p" }).parentElement!;
    expect(
      within(tile("Sales, last 30 days")).getByText("$57,064"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("61 payments for tickets and seats"),
    ).toBeInTheDocument();
    expect(within(tile("Refunded")).getByText("$3,400")).toBeInTheDocument();
    expect(
      screen.getByText("4 refunds, in full or in part"),
    ).toBeInTheDocument();
    expect(
      within(tile("Paid to your bank")).getByText("$44,764"),
    ).toBeInTheDocument();
    expect(screen.getByText("3 payouts reached your bank")).toBeInTheDocument();
  });

  it("shows earnings per day after refunds, as a chart a screen reader can read", async () => {
    setup();
    expect(screen.getByText("Earnings per day")).toBeInTheDocument();
    expect(
      screen.getByText(
        "After refunds · Mon 2 Nov – Tue 1 Dec · $53,664 in total",
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("img", {
        name: "Earnings per day, Mon 2 Nov – Tue 1 Dec",
      }),
    ).toBeInTheDocument();
  });

  // The table is its own paged read (EarningsByEventTable.test.tsx tests it in depth).
  it("shows earnings per event, read from the server for the chosen period, without the platform fee", async () => {
    setup();
    const card = screen.getByRole("region", { name: "Earnings by event" });
    expect(
      within(card).getByText(/what you receive, without the platform fee/),
    ).toBeInTheDocument();
    expect(
      await within(card).findByText("DevFest Gujarat 2027"),
    ).toBeInTheDocument();
    expect(within(card).getByText("−$3,200")).toBeInTheDocument();
    const total = within(card).getByText("Total").closest("tr")!;
    expect(within(total).getByText("47")).toBeInTheDocument();
    expect(within(total).getByText("$53,664")).toBeInTheDocument();
    expect(api.listEventEarnings).toHaveBeenCalledWith({
      period: "30_days",
      search: undefined,
      page: 1,
      pageSize: 10,
    });
  });

  it("asks for the table of the period the view shows", async () => {
    setup("normal", { period: "90_days" });

    await screen.findByText("DevFest Gujarat 2027");
    expect(api.listEventEarnings).toHaveBeenCalledWith(
      expect.objectContaining({ period: "90_days" }),
    );
  });

  it("lists the latest payouts, each linking to its payments", () => {
    setup();
    const card = screen.getByRole("region", { name: "Recent payouts" });
    expect(within(card).getAllByRole("link", { name: /Sent/ })).toHaveLength(4);
    expect(
      within(card).getByText("Sent 27 Nov · Arrives Wed 2 Dec"),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("Sent 13 Nov · Returned to your balance"),
    ).toBeInTheDocument();
    expect(within(card).getByText("In transit")).toBeInTheDocument();
    expect(
      within(card).getByRole("link", { name: "All payouts" }),
    ).toHaveAttribute("href", "/organizer/earnings/payouts");
    expect(
      within(card).getByText("Next payout: Fri 4 Dec, about $8,395."),
    ).toBeInTheDocument();
  });

  it("says the platform fee never appears here", () => {
    setup();
    expect(screen.getByText(/so it never appears here/)).toBeInTheDocument();
  });

  it("reports the period the person picks", async () => {
    const user = userEvent.setup();
    const { onPeriodChange } = setup();
    await user.selectOptions(screen.getByLabelText("Period"), "90_days");
    expect(onPeriodChange).toHaveBeenCalledWith("90_days");
  });

  it("does not offer a custom range, which has no date inputs yet", () => {
    setup();
    const options = within(screen.getByLabelText("Period"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toEqual([
      "Last 7 days",
      "Last 30 days",
      "Last 90 days",
      "This year",
      "All time",
    ]);
  });

  it("marks what is live and what is still sample data", () => {
    setup();
    const tile = (label: string) =>
      screen.getByText(label, { selector: "p" }).parentElement!;
    expect(
      within(tile("Sales, last 30 days")).getByText("Live"),
    ).toBeInTheDocument();
    expect(within(tile("Refunded")).getByText("Live")).toBeInTheDocument();
    expect(
      within(tile("Paid to your bank")).getByText("Static"),
    ).toBeInTheDocument();
  });
});

describe("EarningsOverviewView: the account's situations", () => {
  it("asks an organizer with no payout account to connect one", () => {
    setup("not_connected");
    expect(
      screen.getByText("Connect a payout account to get paid"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/your events cannot take paid registrations/),
    ).toBeInTheDocument();
    expect(screen.getByText("Nothing earned yet")).toBeInTheDocument();
    expect(screen.queryByText("Payouts are on")).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Connect payout account" })[0],
    ).toHaveAttribute("href", "/organizer/payout");
  });

  it("says payouts are paused when Stripe needs more, and that nothing is lost", () => {
    setup("restricted");
    expect(screen.getByText("Payouts are paused")).toBeInTheDocument();
    expect(screen.getByText(/Nothing is lost/)).toBeInTheDocument();
    expect(
      screen.getByText("Held until Stripe has what it needs"),
    ).toBeInTheDocument();
    expect(screen.getByText("Next payout: paused")).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Finish on Stripe" })[0],
    ).toHaveAttribute("href", "/organizer/payout");
  });

  it("says when the account was disconnected and that the history stays", () => {
    setup("disconnected");
    expect(screen.getByText("Payout account disconnected")).toBeInTheDocument();
    expect(
      screen.getByText(/You disconnected it on 20 Nov/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Will go out once an account is connected"),
    ).toBeInTheDocument();
  });

  it("names a failed payout, with links to fix the bank and to see the payout", () => {
    setup("payout_failed");
    expect(
      screen.getByText("Your payout of $13,488 on 13 Nov failed"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Update bank details" }),
    ).toHaveAttribute("href", "/organizer/payout");
    expect(screen.getByRole("link", { name: "View payout" })).toHaveAttribute(
      "href",
      expect.stringContaining("/organizer/earnings/payouts/po_hy9qxeR2mNcZs"),
    );
    // The money came back: $8,395 + $13,488.
    expect(screen.getAllByText("$21,883")).toHaveLength(2);
    expect(screen.queryByText("Payouts are on")).not.toBeInTheDocument();
  });

  it("warns that refunds are more than the balance, and who is owed", () => {
    setup("negative_balance");
    expect(
      screen.getByText("Refunds are more than your available balance"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Owed to the platform: $1,500"),
    ).toBeInTheDocument();
    expect(screen.getByText(/The next sales cover it/)).toBeInTheDocument();
  });

  it("says a new account's first payout is held", () => {
    setup("first_payout_held");
    expect(
      screen.getByText("Your first payout can take longer"),
    ).toBeInTheDocument();
    expect(screen.getByText("First payout from 8 Dec")).toBeInTheDocument();
  });

  it("says numbers are a few minutes old, and refreshes on request", async () => {
    const user = userEvent.setup();
    const { onRefresh } = setup("stale");
    expect(screen.getByText("Showing numbers from 11:42")).toBeInTheDocument();

    // The page header has a Refresh button too: this one is the notice's.
    const notice = screen
      .getByText("Showing numbers from 11:42")
      .closest<HTMLElement>("[role=status]");
    await user.click(within(notice!).getByRole("button", { name: "Refresh" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("does not call fresh numbers old", () => {
    setup("normal");
    expect(screen.queryByText(/Showing numbers from/)).not.toBeInTheDocument();
  });
});

describe("EarningsOverviewView: a period with no sales", () => {
  it("keeps the balance and offers a longer period", async () => {
    const user = userEvent.setup();
    const { onPeriodChange } = setup("no_sales", { period: "7_days" });

    expect(screen.getByText("No sales in last 7 days")).toBeInTheDocument();
    expect(
      screen.getByText(/Your balance and payouts do not depend on the period/),
    ).toBeInTheDocument();
    expect(screen.getAllByText("$8,395").length).toBeGreaterThan(0);
    expect(
      screen.queryByRole("region", { name: "Earnings by event" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show last 30 days" }));
    expect(onPeriodChange).toHaveBeenCalledWith("30_days");
  });
});

describe("EarningsOverviewView: loading and error", () => {
  it("shows a skeleton and no figures while loading", () => {
    setup("normal", { state: "loading" });
    expect(
      screen.getByRole("status", { name: "Loading earnings" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Where your money is")).not.toBeInTheDocument();
  });

  it("says the money is not affected and retries", async () => {
    const user = userEvent.setup();
    const { onRetry } = setup("normal", { state: "error" });

    expect(
      screen.getByText("We could not load your earnings"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Your money is not affected/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

// The routed screen (live figures from the API, sample parts marked Static) is tested in
// EarningsOverviewScreen.test.tsx.
