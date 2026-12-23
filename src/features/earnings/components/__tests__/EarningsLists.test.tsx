/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithClient as render } from "../../__fixtures__/render";
import { samplePayouts } from "../../utils/earnings.sample";
import {
  SamplePayoutDetailHarness,
  SamplePayoutsHarness,
} from "../../__fixtures__/sample-harness";

/** The body rows of the table (the header row is not counted). */
const bodyRows = () => screen.getAllByRole("row").slice(1);

// The Transactions tab has no sample-data test any more: it is live and has its own test file,
// EarningsTransactionsScreen.test.tsx (one page of Stripe's cursor-paged ledger, mocked API).

// The payouts view on sample data (see sample-harness.tsx); the live screen has its own test file.
describe("EarningsPayoutsView", () => {
  it("lists the first ten of 13 payouts with their status, newest first", () => {
    render(<SamplePayoutsHarness />);

    expect(screen.getByRole("link", { name: /Payouts/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText(/10 payouts on this page/)).toBeInTheDocument();
    // First page: nothing newer; there are older payouts. No total, no page numbers.
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Page 2" })).toBeNull();

    const first = bodyRows()[0];
    expect(within(first).getByText("$15,492")).toBeInTheDocument();
    expect(within(first).getByText("In transit")).toBeInTheDocument();
    expect(within(first).getByText("(expected)")).toBeInTheDocument();
    expect(within(first).getByText("HDFC Bank ••4821")).toBeInTheDocument();
  });

  it("explains a failed payout in the row", () => {
    render(<SamplePayoutsHarness />);

    const failed = bodyRows().find((row) => within(row).queryByText("Failed"))!;
    expect(within(failed).getByText("$13,488")).toBeInTheDocument();
    expect(
      within(failed).getByText(/Your bank could not accept it/),
    ).toBeInTheDocument();
    expect(within(failed).getByText("—")).toBeInTheDocument();
  });

  it("opens a payout from its row", () => {
    render(<SamplePayoutsHarness />);
    expect(within(bodyRows()[0]).getByRole("link")).toHaveAttribute(
      "href",
      `/organizer/earnings/payouts/${samplePayouts[0].id}`,
    );
  });

  it("filters by status", async () => {
    const user = userEvent.setup();
    render(<SamplePayoutsHarness />);

    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByText(/1 payout on this page/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("goes to the next page of three payouts, and back with Previous", async () => {
    const user = userEvent.setup();
    render(<SamplePayoutsHarness />);

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(bodyRows()).toHaveLength(3);
    expect(screen.getByText(/3 payouts on this page/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  });

  it("shows no count next to any tab", () => {
    render(<SamplePayoutsHarness />);

    expect(screen.getByRole("link", { name: /Payouts/ })).toHaveTextContent(
      /^Payouts$/,
    );
    expect(
      screen.getByRole("link", { name: /Transactions/ }),
    ).toHaveTextContent(/^Transactions$/);
  });

  it("says an earlier closed payout account is not listed only when told so", () => {
    render(<SamplePayoutsHarness />);
    expect(screen.queryByText(/closed payout account/)).toBeNull();
  });

  it("says nothing matched and clears the filters", async () => {
    const user = userEvent.setup();
    render(<SamplePayoutsHarness />);

    // The failed payout was sent on 13 Nov: outside the last 7 days.
    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    await user.selectOptions(screen.getByLabelText("Period"), "7_days");
    expect(screen.getByText("No payouts match")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(bodyRows()).toHaveLength(10);
  });

  it("offers every status and no custom range", () => {
    render(<SamplePayoutsHarness />);

    const statuses = within(screen.getByLabelText("Status"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(statuses).toEqual([
      "All statuses",
      "Pending",
      "In transit",
      "Paid",
      "Failed",
      "Canceled",
    ]);
    const periods = within(screen.getByLabelText("Period"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(periods).not.toContain("Custom range…");
  });
});

// The payout detail view on sample data (see sample-harness.tsx); the live screen has its own test
// file.
describe("PayoutDetailView", () => {
  it("shows an in-transit payout: summary, progress and the payments inside it", () => {
    render(<SamplePayoutDetailHarness payoutId={samplePayouts[0].id} />);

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
    render(<SamplePayoutDetailHarness payoutId={samplePayouts[0].id} />);
    const footer = screen.getByText(/Payout total/).parentElement!;
    expect(footer).toHaveTextContent("Payout total $15,492");
    expect(footer).toHaveTextContent("Payments $15,492 (15)");
    expect(footer).toHaveTextContent("Refunds $0 (0)");
  });

  it("explains a failed payout: the bank's reason and the money back in the balance", () => {
    const failed = samplePayouts.find((p) => p.status === "failed")!;
    render(<SamplePayoutDetailHarness payoutId={failed.id} />);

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
    render(<SamplePayoutDetailHarness payoutId={samplePayouts[1].id} />);
    const progress = screen.getByRole("region", { name: "Progress" });
    expect(within(progress).getByText("Arrived")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Summary" })).toHaveTextContent(
      "Arrived",
    );
  });

  it("lists a refund inside a payout that carried one", () => {
    const withRefund = samplePayouts.find((p) => p.refundCount > 0)!;
    render(<SamplePayoutDetailHarness payoutId={withRefund.id} />);
    const footer = screen.getByText(/Payout total/).parentElement!;
    expect(footer).toHaveTextContent(/Refunds \$499 \(1\)/);
  });

  it("goes to page 2 of the lines", async () => {
    const user = userEvent.setup();
    render(<SamplePayoutDetailHarness payoutId={samplePayouts[0].id} />);

    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(bodyRows()).toHaveLength(5);
    expect(screen.getByText("Showing 11–15 of 15")).toBeInTheDocument();
  });

  it("has no Export button (an export is not a requirement)", () => {
    render(<SamplePayoutDetailHarness payoutId={samplePayouts[0].id} />);
    expect(
      screen.queryByRole("button", { name: "Export transactions" }),
    ).toBeNull();
  });

  it("says it can't find a payout that is not there, and goes back", () => {
    render(<SamplePayoutDetailHarness payoutId="po_someone_elses" />);

    expect(screen.getByText("We can't find this payout")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to payouts" }),
    ).toHaveAttribute("href", "/organizer/earnings/payouts");
  });

  it("links back up in the breadcrumb", () => {
    render(<SamplePayoutDetailHarness payoutId={samplePayouts[0].id} />);
    const crumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(
      within(crumb).getByRole("link", { name: "Earnings" }),
    ).toHaveAttribute("href", "/organizer/earnings");
    expect(
      within(crumb).getByRole("link", { name: "Payouts" }),
    ).toHaveAttribute("href", "/organizer/earnings/payouts");
  });
});
