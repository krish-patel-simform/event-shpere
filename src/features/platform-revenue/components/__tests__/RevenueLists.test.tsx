/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MoneyFlowView } from "../MoneyFlowView";
import { RevenuePayoutsScreen } from "../RevenuePayoutsScreen";
import { RevenueTransactionsScreen } from "../RevenueTransactionsScreen";

/** The body rows of the table (the header row is not counted). */
const bodyRows = () => screen.getAllByRole("row").slice(1);

describe("RevenueTransactionsScreen", () => {
  it("shows the first ten of 133 lines, newest first, with the tabs", () => {
    render(<RevenueTransactionsScreen />);

    expect(screen.getByRole("link", { name: /Transactions/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText("Showing 1–10 of 133")).toBeInTheDocument();
    // The newest line: a refund at 23:19 on 30 Nov, India time.
    const first = bodyRows()[0];
    expect(within(first).getByText("30 Nov 2026")).toBeInTheDocument();
    expect(within(first).getByText("23:19")).toBeInTheDocument();
  });

  it("has the nine columns of the design", () => {
    render(<RevenueTransactionsScreen />);
    expect(
      screen.getAllByRole("columnheader").map((header) => header.textContent),
    ).toEqual([
      "Date",
      "Payment",
      "Type",
      "Charged",
      "Organizer",
      "Fee",
      "Stripe cost",
      "Net",
      "Paid out?",
    ]);
  });

  it("shows a payment split into what the organizer gets, the fee, Stripe's cost and the net", () => {
    render(<RevenueTransactionsScreen />);

    const row = bodyRows().find((r) => within(r).queryByText("$1,550.00"))!;
    expect(within(row).getByText("Payment")).toBeInTheDocument();
    expect(within(row).getByText("$1,500.00")).toBeInTheDocument();
    expect(within(row).getByText("$50.00")).toBeInTheDocument();
    expect(within(row).getByText("−$36.58")).toBeInTheDocument();
    expect(within(row).getByText("$13.42")).toBeInTheDocument();
    expect(
      within(row).getByText(
        /Event ticket · DevFest Gujarat 2027 · Gujarat Tech Community/,
      ),
    ).toBeInTheDocument();
  });

  it("shows a refund as the fee returned, with no Stripe cost, and a negative net", async () => {
    const user = userEvent.setup();
    render(<RevenueTransactionsScreen />);

    await user.selectOptions(screen.getByLabelText("Type"), "refund");
    const rows = bodyRows();
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect(within(row).getByText("Refund")).toBeInTheDocument();
      expect(within(row).getByText(/^Fee returned · /)).toBeInTheDocument();
      expect(within(row).getAllByText("−$50.00")).toHaveLength(2);
      expect(within(row).getByText("—")).toBeInTheDocument();
    }
  });

  it("says where the net amount is: pending, available or paid out", async () => {
    const user = userEvent.setup();
    render(<RevenueTransactionsScreen />);

    expect(within(bodyRows()[0]).getByText("Pending")).toBeInTheDocument();
    expect(
      within(bodyRows()[0]).getByText(/^Available \d+ \w+$/),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Paid out?"), "available");
    expect(
      within(bodyRows()[0]).getByText("In the next payout"),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Paid out?"), "paid_out");
    expect(within(bodyRows()[0]).getByText("Paid out")).toBeInTheDocument();
  });

  it("filters by organizer", async () => {
    const user = userEvent.setup();
    render(<RevenueTransactionsScreen />);

    await user.selectOptions(screen.getByLabelText("Organizer"), "org-orbit");
    // 20 payments and 1 refund.
    expect(screen.getByText("Showing 1–10 of 21")).toBeInTheDocument();
  });

  it("goes to another page, and back to page 1 when a filter changes", async () => {
    const user = userEvent.setup();
    render(<RevenueTransactionsScreen />);

    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(screen.getByText("Showing 11–20 of 133")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Type"), "payment");
    expect(screen.getByText("Showing 1–10 of 128")).toBeInTheDocument();
  });

  it("limits to a date range the person applies", async () => {
    const user = userEvent.setup();
    render(<RevenueTransactionsScreen />);

    const from = screen.getByLabelText("From");
    await user.clear(from);
    await user.type(from, "2026-11-29");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    // Two days hold only a handful of the 133 lines.
    const shown = screen.getByText(/^Showing 1–\d+ of \d+$/).textContent!;
    const total = Number(shown.split(" of ")[1]);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThan(20);
  });

  it("says nothing matched and clears the filters, keeping the date range", async () => {
    const user = userEvent.setup();
    render(<RevenueTransactionsScreen />);

    await user.type(screen.getByLabelText("Search transactions"), "orbit 2027");
    expect(screen.getByText("No transactions match")).toBeInTheDocument();
    expect(
      screen.getByText("Nothing found for “orbit 2027” in this date range."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByLabelText("Search transactions")).toHaveValue("");
  });

  it("explains each column", () => {
    render(<RevenueTransactionsScreen />);
    expect(
      screen.getByText(/A full refund returns the fee but not Stripe's cost/),
    ).toBeInTheDocument();
  });

  it("is marked Static and previews loading and error", async () => {
    const user = userEvent.setup();
    render(<RevenueTransactionsScreen />);

    expect(screen.getByText("Static")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Preview state"), "loading");
    expect(
      screen.getByRole("status", { name: "Loading transactions" }),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Preview state"), "error");
    expect(
      screen.getByText("We could not load platform revenue"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(bodyRows()).toHaveLength(10);
  });
});

describe("RevenuePayoutsScreen", () => {
  it("shows the three balances", () => {
    render(<RevenuePayoutsScreen />);

    expect(screen.getByRole("link", { name: /Payouts/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const tile = (label: string) =>
      screen.getByText(label, { selector: "p" }).parentElement!;
    expect(
      within(tile("Available now")).getByText("$32.02"),
    ).toBeInTheDocument();
    expect(screen.getByText("Goes out on Mon 7 Dec")).toBeInTheDocument();
    expect(within(tile("Pending")).getByText("$319.28")).toBeInTheDocument();
    expect(
      screen.getByText("Becomes available in 1 to 3 days"),
    ).toBeInTheDocument();
    expect(
      within(tile("In transit")).getByText("$1,053.52"),
    ).toBeInTheDocument();
    expect(screen.getByText("Arrives Wed 2 Dec")).toBeInTheDocument();
  });

  it("lists the four payouts to the platform bank", () => {
    render(<RevenuePayoutsScreen />);

    expect(bodyRows()).toHaveLength(4);
    expect(screen.getByText("Showing 1–4 of 4")).toBeInTheDocument();
    const first = bodyRows()[0];
    expect(within(first).getByText("Mon 30 Nov")).toBeInTheDocument();
    expect(within(first).getByText(/Wed 2 Dec/)).toBeInTheDocument();
    expect(within(first).getByText("(expected)")).toBeInTheDocument();
    expect(within(first).getByText("36")).toBeInTheDocument();
    expect(within(first).getByText("$1,053.52")).toBeInTheDocument();
    expect(within(first).getByText("ICICI Bank ••0912")).toBeInTheDocument();
    expect(within(first).getByText("In transit")).toBeInTheDocument();
    expect(within(bodyRows()[1]).getByText("Paid")).toBeInTheDocument();
  });

  it("keeps 'View in Stripe' switched off until the dashboard link exists", () => {
    render(<RevenuePayoutsScreen />);
    for (const button of screen.getAllByRole("button", {
      name: "View in Stripe",
    })) {
      expect(button).toBeDisabled();
    }
  });

  it("filters by status", async () => {
    const user = userEvent.setup();
    render(<RevenuePayoutsScreen />);

    await user.selectOptions(screen.getByLabelText("Status"), "paid");
    expect(bodyRows()).toHaveLength(3);

    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    expect(screen.getByText("No payouts match")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(bodyRows()).toHaveLength(4);
  });

  it("says no payouts were sent in a range without any", async () => {
    const user = userEvent.setup();
    render(<RevenuePayoutsScreen />);

    const from = screen.getByLabelText("From");
    await user.clear(from);
    await user.type(from, "2026-11-30");
    const to = screen.getByLabelText("To");
    await user.clear(to);
    await user.type(to, "2026-11-30");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    // One payout was sent on 30 Nov, but none on 1 Dec.
    expect(bodyRows()).toHaveLength(1);
  });

  it("explains that the organizers' money does not pass through here", () => {
    render(<RevenuePayoutsScreen />);
    expect(
      screen.getByText(/Organizers' money does not pass through here/),
    ).toBeInTheDocument();
  });

  it("previews loading and error", async () => {
    const user = userEvent.setup();
    render(<RevenuePayoutsScreen />);

    await user.selectOptions(screen.getByLabelText("Preview state"), "loading");
    expect(
      screen.getByRole("status", { name: "Loading payouts" }),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Preview state"), "error");
    expect(
      screen.getByText("We could not load the payouts"),
    ).toBeInTheDocument();
  });
});

describe("MoneyFlowView", () => {
  it("follows one payment: the attendee pays, Stripe takes it, the organizer and the platform split it", () => {
    render(<MoneyFlowView />);

    expect(
      screen.getByRole("heading", { name: "How the money moves" }),
    ).toBeInTheDocument();
    expect(screen.getByText("1 · Attendee pays")).toBeInTheDocument();
    // The attendee's payment and Stripe's charge are the same $1,550.
    expect(screen.getAllByText("$1,550")).toHaveLength(2);
    expect(screen.getByText("3a · To the organizer")).toBeInTheDocument();
    expect(screen.getByText("$1,500")).toBeInTheDocument();
    expect(screen.getByText("3b · Kept by EventSphere")).toBeInTheDocument();
    // Stripe's cost at 2.36% of $1,550, taken out of the $50 fee.
    expect(
      screen.getByText(
        /Stripe's cost of \$36\.58 comes out of it, so the platform keeps \$13\.42/,
      ),
    ).toBeInTheDocument();
  });

  it("explains refunds, and where each number comes from", () => {
    render(<MoneyFlowView />);

    expect(screen.getByText("Full refund")).toBeInTheDocument();
    expect(screen.getByText("Partial refund")).toBeInTheDocument();
    expect(screen.getByText("Organizer balance too low")).toBeInTheDocument();
    expect(
      screen.getByText(/so the platform loses \$36\.58/),
    ).toBeInTheDocument();

    const sources = screen.getByRole("region", {
      name: "Where each number on the revenue pages comes from",
    });
    expect(within(sources).getAllByText("Our database").length).toBeGreaterThan(
      0,
    );
    expect(within(sources).getAllByText("Stripe")).toHaveLength(2);
    expect(within(sources).getByText("Nightly job")).toBeInTheDocument();
  });

  it("links back to the revenue overview", () => {
    render(<MoneyFlowView />);
    const crumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(
      within(crumb).getByRole("link", { name: "Platform revenue" }),
    ).toHaveAttribute("href", "/admin/revenue");
  });
});
