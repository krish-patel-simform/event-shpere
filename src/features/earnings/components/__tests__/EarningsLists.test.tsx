/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { samplePayouts, sampleTransactions } from "../../utils/earnings.sample";
import { EarningsPayoutsScreen } from "../EarningsPayoutsScreen";
import { EarningsTransactionsScreen } from "../EarningsTransactionsScreen";
import { PayoutDetailScreen } from "../PayoutDetailScreen";

/** The body rows of the table (the header row is not counted). */
const bodyRows = () => screen.getAllByRole("row").slice(1);

describe("EarningsTransactionsScreen", () => {
  it("shows the first ten of 65 lines, newest first, with the tabs", () => {
    render(<EarningsTransactionsScreen />);

    expect(screen.getByRole("link", { name: /Transactions/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText("Showing 1–10 of 65")).toBeInTheDocument();
    // The newest line: 1 Dec, 14:18 in India, a pending payment.
    const first = bodyRows()[0];
    expect(within(first).getByText("1 Dec 2026")).toBeInTheDocument();
    expect(within(first).getByText("14:18")).toBeInTheDocument();
    expect(within(first).getByText("Pending")).toBeInTheDocument();
    expect(within(first).getByText("Available 4 Dec")).toBeInTheDocument();
  });

  it("shows a payment as money in and a refund as money out, with a minus sign", async () => {
    const user = userEvent.setup();
    render(<EarningsTransactionsScreen />);

    await user.selectOptions(screen.getByLabelText("Type"), "refund");

    const rows = bodyRows();
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(within(row).getByText("Refund")).toBeInTheDocument();
      expect(within(row).getByText(/^−\$/)).toBeInTheDocument();
    }
  });

  it("shows a paid-out line with a link to the payout that carried it", async () => {
    const user = userEvent.setup();
    render(<EarningsTransactionsScreen />);

    await user.selectOptions(screen.getByLabelText("Balance"), "paid_out");
    const link = within(bodyRows()[0]).getByRole("link");
    expect(link).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/organizer\/earnings\/payouts\/po_/),
    );
  });

  it("shows when available money goes out", async () => {
    const user = userEvent.setup();
    render(<EarningsTransactionsScreen />);

    await user.selectOptions(screen.getByLabelText("Balance"), "available");
    expect(
      within(bodyRows()[0]).getByText("In the next payout"),
    ).toBeInTheDocument();
  });

  it("goes to the next page and back to page 1 when a filter changes", async () => {
    const user = userEvent.setup();
    render(<EarningsTransactionsScreen />);

    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(screen.getByText("Showing 11–20 of 65")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Type"), "payment");
    expect(screen.getByText("Showing 1–10 of 61")).toBeInTheDocument();
  });

  it("changes the page size", async () => {
    const user = userEvent.setup();
    render(<EarningsTransactionsScreen />);

    await user.selectOptions(screen.getByLabelText("Rows per page"), "25");
    expect(bodyRows()).toHaveLength(25);
  });

  it("filters by event and searches", async () => {
    const user = userEvent.setup();
    render(<EarningsTransactionsScreen />);

    await user.selectOptions(
      screen.getByLabelText("Event"),
      "Surat Dev Meetup #14",
    );
    const surat = sampleTransactions.filter(
      (row) => row.eventTitle === "Surat Dev Meetup #14",
    );
    expect(
      screen.getByText(new RegExp(`of ${surat.length}$`)),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Event"), "all");
    await user.type(screen.getByLabelText("Search transactions"), "shreya");
    expect(within(bodyRows()[0]).getByText("Shreya Ghosh")).toBeInTheDocument();
  });

  it("says nothing matched and clears the filters", async () => {
    const user = userEvent.setup();
    render(<EarningsTransactionsScreen />);

    await user.type(screen.getByLabelText("Search transactions"), "kavita");
    expect(screen.getByText("No transactions match")).toBeInTheDocument();
    expect(
      screen.getByText("Nothing found for “kavita” in last 30 days."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByLabelText("Search transactions")).toHaveValue("");
  });

  it("explains pending, available and paid out", () => {
    render(<EarningsTransactionsScreen />);
    expect(
      screen.getByText(/Pending money is held briefly by Stripe/),
    ).toBeInTheDocument();
  });

  it("is marked Static and previews loading and error", async () => {
    const user = userEvent.setup();
    render(<EarningsTransactionsScreen />);

    expect(screen.getByText("Static")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Preview state"), "loading");
    expect(
      screen.getByRole("status", { name: "Loading transactions" }),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Preview state"), "error");
    expect(
      screen.getByText("We could not load your transactions"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(bodyRows()).toHaveLength(10);
  });
});

describe("EarningsPayoutsScreen", () => {
  it("lists the first ten of 13 payouts with their status, newest first", () => {
    render(<EarningsPayoutsScreen />);

    expect(screen.getByRole("link", { name: /Payouts/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText("Showing 1–10 of 13")).toBeInTheDocument();

    const first = bodyRows()[0];
    expect(within(first).getByText("$15,492")).toBeInTheDocument();
    expect(within(first).getByText("In transit")).toBeInTheDocument();
    expect(within(first).getByText("(expected)")).toBeInTheDocument();
    expect(within(first).getByText("HDFC Bank ••4821")).toBeInTheDocument();
  });

  it("explains a failed payout in the row", () => {
    render(<EarningsPayoutsScreen />);

    const failed = bodyRows().find((row) => within(row).queryByText("Failed"))!;
    expect(within(failed).getByText("$13,488")).toBeInTheDocument();
    expect(
      within(failed).getByText(/Your bank could not accept it/),
    ).toBeInTheDocument();
    expect(within(failed).getByText("—")).toBeInTheDocument();
  });

  it("opens a payout from its row", () => {
    render(<EarningsPayoutsScreen />);
    expect(within(bodyRows()[0]).getByRole("link")).toHaveAttribute(
      "href",
      `/organizer/earnings/payouts/${samplePayouts[0].id}`,
    );
  });

  it("filters by status", async () => {
    const user = userEvent.setup();
    render(<EarningsPayoutsScreen />);

    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByText("Showing 1–1 of 1")).toBeInTheDocument();
  });

  it("shows the third page of three payouts on page 2", async () => {
    const user = userEvent.setup();
    render(<EarningsPayoutsScreen />);

    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(bodyRows()).toHaveLength(3);
    expect(screen.getByText("Showing 11–13 of 13")).toBeInTheDocument();
  });

  it("says nothing matched and clears the filters", async () => {
    const user = userEvent.setup();
    render(<EarningsPayoutsScreen />);

    // The failed payout was sent on 13 Nov: outside the last 7 days.
    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    await user.selectOptions(screen.getByLabelText("Period"), "7_days");
    expect(screen.getByText("No payouts match")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(bodyRows()).toHaveLength(10);
  });

  it("previews loading and error", async () => {
    const user = userEvent.setup();
    render(<EarningsPayoutsScreen />);

    await user.selectOptions(screen.getByLabelText("Preview state"), "loading");
    expect(
      screen.getByRole("status", { name: "Loading payouts" }),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Preview state"), "error");
    expect(
      screen.getByText("We could not load your payouts"),
    ).toBeInTheDocument();
  });
});

describe("PayoutDetailScreen", () => {
  it("shows an in-transit payout: summary, progress and the payments inside it", () => {
    render(<PayoutDetailScreen payoutId={samplePayouts[0].id} />);

    expect(
      screen.getByRole("heading", { name: /Payout of \$15,492/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("In transit")).toBeInTheDocument();
    expect(
      screen.getByText(/Sent Fri 27 Nov 2026 · HDFC Bank ••4821/),
    ).toBeInTheDocument();

    const summary = screen.getByRole("region", { name: "Summary" });
    expect(within(summary).getByText("Expected to arrive")).toBeInTheDocument();
    expect(within(summary).getByText("2 Dec 2026")).toBeInTheDocument();
    expect(
      within(summary).getByText("15 payments, 0 refunds"),
    ).toBeInTheDocument();
    expect(within(summary).getByText(samplePayouts[0].id)).toBeInTheDocument();

    const progress = screen.getByRole("region", { name: "Progress" });
    expect(within(progress).getByText("Payout created")).toBeInTheDocument();
    expect(within(progress).getByText("Sent to your bank")).toBeInTheDocument();
    expect(
      within(progress).getByText("Expected to arrive"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("15 transactions that add up to $15,492"),
    ).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText("Showing 1–10 of 15")).toBeInTheDocument();
  });

  it("adds up the payments and refunds under the table", () => {
    render(<PayoutDetailScreen payoutId={samplePayouts[0].id} />);
    const footer = screen.getByText(/Payout total/).parentElement!;
    expect(footer).toHaveTextContent("Payout total $15,492");
    expect(footer).toHaveTextContent("Payments $15,492 (15)");
    expect(footer).toHaveTextContent("Refunds $0 (0)");
  });

  it("explains a failed payout: the bank's reason and the money back in the balance", () => {
    const failed = samplePayouts.find((p) => p.status === "failed")!;
    render(<PayoutDetailScreen payoutId={failed.id} />);

    expect(
      screen.getByText("Failed", { selector: "span" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Your bank could not accept this payout"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Account details could not be verified/),
    ).toBeInTheDocument();
    const progress = screen.getByRole("region", { name: "Progress" });
    expect(
      within(progress).getByText("Bank could not accept it"),
    ).toBeInTheDocument();
    expect(
      within(progress).getByText("Money returned to your balance"),
    ).toBeInTheDocument();
    expect(
      within(progress).queryByText("Sent to your bank"),
    ).not.toBeInTheDocument();
  });

  it("shows a paid payout as arrived", () => {
    render(<PayoutDetailScreen payoutId={samplePayouts[1].id} />);
    const progress = screen.getByRole("region", { name: "Progress" });
    expect(within(progress).getByText("Arrived")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Summary" })).toHaveTextContent(
      "Arrived",
    );
  });

  it("lists a refund inside a payout that carried one", () => {
    const withRefund = samplePayouts.find((p) => p.refundCount > 0)!;
    render(<PayoutDetailScreen payoutId={withRefund.id} />);
    const footer = screen.getByText(/Payout total/).parentElement!;
    expect(footer).toHaveTextContent(/Refunds \$499 \(1\)/);
  });

  it("goes to page 2 of the lines", async () => {
    const user = userEvent.setup();
    render(<PayoutDetailScreen payoutId={samplePayouts[0].id} />);

    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(bodyRows()).toHaveLength(5);
    expect(screen.getByText("Showing 11–15 of 15")).toBeInTheDocument();
  });

  it("keeps Export switched off until the export API exists", () => {
    render(<PayoutDetailScreen payoutId={samplePayouts[0].id} />);
    expect(
      screen.getByRole("button", { name: "Export transactions" }),
    ).toBeDisabled();
  });

  it("says it can't find a payout that is not there, and goes back", () => {
    render(<PayoutDetailScreen payoutId="po_someone_elses" />);

    expect(screen.getByText("We can't find this payout")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to payouts" }),
    ).toHaveAttribute("href", "/organizer/earnings/payouts");
  });

  it("links back up in the breadcrumb", () => {
    render(<PayoutDetailScreen payoutId={samplePayouts[0].id} />);
    const crumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(
      within(crumb).getByRole("link", { name: "Earnings" }),
    ).toHaveAttribute("href", "/organizer/earnings");
    expect(
      within(crumb).getByRole("link", { name: "Payouts" }),
    ).toHaveAttribute("href", "/organizer/earnings/payouts");
  });

  it("previews loading and error", async () => {
    const user = userEvent.setup();
    render(<PayoutDetailScreen payoutId={samplePayouts[0].id} />);

    await user.selectOptions(screen.getByLabelText("Preview state"), "loading");
    expect(
      screen.getByRole("status", { name: "Loading payout" }),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Preview state"), "error");
    expect(
      screen.getByText("We could not load this payout"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      screen.getByRole("heading", { name: /Payout of/ }),
    ).toBeInTheDocument();
  });
});
