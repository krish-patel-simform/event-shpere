/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SampleRevenuePayoutsHarness as RevenuePayoutsScreen } from "../../__fixtures__/sample-harness";
import { MoneyFlowView } from "../MoneyFlowView";

/** The body rows of the table (the header row is not counted). */
const bodyRows = () => screen.getAllByRole("row").slice(1);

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
    expect(screen.getByText("Held for a few days")).toBeInTheDocument();
    expect(
      within(tile("In transit")).getByText("$1,053.52"),
    ).toBeInTheDocument();
    expect(screen.getByText("Arrives Wed 2 Dec")).toBeInTheDocument();
  });

  it("lists the four payouts to the platform bank", () => {
    render(<RevenuePayoutsScreen />);

    expect(bodyRows()).toHaveLength(4);
    // Stripe has no total: the list says how many are on THIS page, and has Previous and Next only.
    expect(
      screen.getByText("4 payouts on this page, newest first"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.queryByText(/^Showing /)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Page 2" })).toBeNull();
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

  it("offers every status", () => {
    render(<RevenuePayoutsScreen />);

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
    expect(within(sources).queryByText("Nightly job")).not.toBeInTheDocument();
  });

  it("links back to the revenue overview", () => {
    render(<MoneyFlowView />);
    const crumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(
      within(crumb).getByRole("link", { name: "Platform revenue" }),
    ).toHaveAttribute("href", "/admin/revenue");
  });
});
