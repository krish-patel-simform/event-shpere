/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import {
  failedLine,
  paymentLine,
  refundLine,
  summary,
  uuid,
} from "../../__fixtures__/payment-history";
import { DEFAULT_FILTERS } from "../../utils/payment-history-view";
import { PaymentHistory } from "../PaymentHistory";

type Props = ComponentProps<typeof PaymentHistory>;

function setup(over: Partial<Props> = {}) {
  const handlers = {
    onFiltersChange: jest.fn(),
    onPageChange: jest.fn(),
    onPageSizeChange: jest.fn(),
    onRetry: jest.fn(),
    onRefresh: jest.fn(),
  };
  const props: Props = {
    role: "attendee",
    state: "ready",
    rows: [paymentLine()],
    total: 1,
    summary: summary(),
    waiting: [],
    filters: DEFAULT_FILTERS,
    page: 1,
    pageSize: 10,
    isRefreshing: false,
    ...handlers,
    ...over,
  };
  render(<PaymentHistory {...props} />);
  return handlers;
}

/** The body rows of the table (the header row is not counted). */
const bodyRows = () => screen.getAllByRole("row").slice(1);

describe("PaymentHistory: the lines", () => {
  it("shows a payment with its date in India time, price, fee, status and receipt number", () => {
    setup();

    expect(
      screen.getByRole("heading", { name: "Payment history" }),
    ).toBeInTheDocument();
    const row = bodyRows()[0];
    expect(within(row).getByText("10 Nov 2026")).toBeInTheDocument();
    expect(within(row).getByText("18:22")).toBeInTheDocument();
    expect(
      within(row).getByText("Cloud Native Day Bengaluru"),
    ).toBeInTheDocument();
    expect(within(row).getByText("Event ticket")).toBeInTheDocument();
    expect(within(row).getByText("$1,049")).toBeInTheDocument();
    expect(within(row).getByText("$999 + $50 fee")).toBeInTheDocument();
    expect(within(row).getByText("Succeeded")).toBeInTheDocument();
    // The receipt number is the payment's own id.
    expect(within(row).getByText(uuid(1482))).toBeInTheDocument();
  });

  it("says whether the id belongs to a payment or to a refund", () => {
    setup({
      rows: [paymentLine(), refundLine()],
      total: 2,
    });
    const [payment, refund] = bodyRows();

    expect(within(payment).getByText("Payment ID")).toBeInTheDocument();
    expect(within(payment).queryByText("Refund ID")).not.toBeInTheDocument();
    expect(within(payment).getByText(uuid(1482))).toBeInTheDocument();

    expect(within(refund).getByText("Refund ID")).toBeInTheDocument();
    expect(within(refund).queryByText("Payment ID")).not.toBeInTheDocument();
    expect(within(refund).getByText(uuid(264))).toBeInTheDocument();
  });

  it("shows no id, and so no label, for a failed attempt (it has no receipt)", () => {
    setup({ rows: [failedLine()] });
    const row = bodyRows()[0];

    expect(within(row).queryByText("Payment ID")).not.toBeInTheDocument();
  });

  it("links to the receipt by the line's id", () => {
    setup();
    expect(screen.getByRole("link", { name: "View receipt" })).toHaveAttribute(
      "href",
      `/payment-history/${uuid(1482)}`,
    );
  });

  it("offers no Download, no card and no expected date", () => {
    setup({
      rows: [paymentLine(), refundLine({ status: "refund_processing" })],
      total: 2,
    });
    expect(
      screen.queryByRole("button", { name: /download/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/ending/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/expected/i)).not.toBeInTheDocument();
  });

  it("shows a refund as money coming back, with why and for what", () => {
    setup({ rows: [refundLine()] });

    const row = bodyRows()[0];
    expect(
      within(row).getByText("Refund · Rust for Backend Engineers"),
    ).toBeInTheDocument();
    expect(
      within(row).getByText(
        "Cancelled by you · Session seat · Cloud Native Day Bengaluru",
      ),
    ).toBeInTheDocument();
    expect(within(row).getByText("+$549")).toBeInTheDocument();
    expect(within(row).getByText("Back to you")).toBeInTheDocument();
    expect(within(row).getByText("Refund succeeded")).toBeInTheDocument();
  });

  it("names what the organiser cancelled", () => {
    setup({
      rows: [
        refundLine({
          refundReason: "organizer_cancelled",
          itemKind: "event_ticket",
          eventTitle: null,
          title: "Hack Pune 2026",
        }),
      ],
    });
    expect(
      screen.getByText("Event cancelled by the organiser · Event ticket"),
    ).toBeInTheDocument();
  });

  it("makes a refund on its way wait for its receipt", () => {
    setup({ rows: [refundLine({ status: "refund_processing" })] });

    const row = bodyRows()[0];
    expect(within(row).getByText("Refund processing")).toBeInTheDocument();
    expect(within(row).getByText("Receipt after refund")).toBeInTheDocument();
    expect(within(row).queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows a failed attempt as not charged, with the reason and no receipt", () => {
    setup({ rows: [failedLine()] });

    const row = bodyRows()[0];
    expect(within(row).getByText("Failed")).toBeInTheDocument();
    expect(within(row).getByText("Not charged")).toBeInTheDocument();
    expect(
      within(row).getByText("Your card was declined."),
    ).toBeInTheDocument();
    expect(
      within(row).getByText("No receipt · not charged"),
    ).toBeInTheDocument();
    expect(within(row).queryByText(uuid(900))).not.toBeInTheDocument();
  });

  it("notes how much of a payment was refunded and when", () => {
    setup({
      rows: [
        paymentLine({
          status: "partially_refunded",
          refundedAmount: 20_000,
          // 06:10 UTC on 3 Nov is 11:40 in India, still 3 Nov.
          refundedAt: "2026-11-03T06:10:00.000Z",
        }),
      ],
    });
    const row = bodyRows()[0];
    expect(within(row).getByText("Partially refunded")).toBeInTheDocument();
    expect(within(row).getByText("$200 refunded on 3 Nov")).toBeInTheDocument();
  });

  it("shows the refunded amount as the value of a refunded payment, with what was paid under it", () => {
    setup({
      rows: [
        paymentLine({
          status: "partially_refunded",
          amount: 104_900,
          refundedAmount: 20_000,
          refundedAt: "2026-11-03T06:10:00.000Z",
        }),
      ],
    });
    const amount = within(bodyRows()[0]).getAllByRole("cell")[2];

    expect(within(amount).getByText("$200")).toBeInTheDocument();
    expect(within(amount).getByText("of $1,049 paid")).toBeInTheDocument();
    // The amount paid is not the value any more, and the price + fee split is not shown.
    expect(within(amount).queryByText("$1,049")).not.toBeInTheDocument();
    expect(within(amount).queryByText(/fee/)).not.toBeInTheDocument();
  });

  it("shows the amount paid when there is no refund and no refund date", () => {
    setup({
      rows: [
        paymentLine({ amount: 104_900, refundedAmount: 0, refundedAt: null }),
        paymentLine({
          id: uuid(1483),
          amount: 20_000,
          refundedAmount: 5_000,
          refundedAt: null,
        }),
      ],
    });
    const [plain, undated] = bodyRows().map(
      (row) => within(row).getAllByRole("cell")[2],
    );

    expect(within(plain).getByText("$1,049")).toBeInTheDocument();
    expect(within(plain).getByText("$999 + $50 fee")).toBeInTheDocument();
    // A refunded amount without its date is not trusted: the amount paid shows.
    expect(within(undated).getByText("$200")).toBeInTheDocument();
    expect(within(undated).queryByText(/of .* paid/)).not.toBeInTheDocument();
  });

  it("notes a refund that is on its way", () => {
    setup({
      rows: [
        paymentLine({
          status: "refund_in_progress",
          pendingRefundAmount: 54_900,
        }),
      ],
    });
    expect(screen.getByText("Refund of $549 on its way")).toBeInTheDocument();
    // The receipt of the payment itself is already valid.
    expect(
      screen.getByRole("link", { name: "View receipt" }),
    ).toBeInTheDocument();
  });

  it("warns about a refund the bank refused", () => {
    setup({ rows: [refundLine({ status: "refund_failed" })] });

    expect(
      screen.getByText("We could not refund $549 to your card"),
    ).toBeInTheDocument();
    const row = bodyRows()[0];
    expect(within(row).getByText("Refund failed")).toBeInTheDocument();
    expect(within(row).getByText("Contact support")).toBeInTheDocument();
    expect(within(row).getByText("No receipt")).toBeInTheDocument();
  });
});

describe("PaymentHistory: the figures and the waiting payments", () => {
  it("shows the three figures", () => {
    setup();
    expect(screen.getByText("$7,492")).toBeInTheDocument();
    expect(screen.getByText("9 payments · last 12 months")).toBeInTheDocument();
    expect(screen.getByText("$1,999")).toBeInTheDocument();
    expect(
      screen.getByText("Refund in progress", { selector: "p" }),
    ).toBeInTheDocument();
    expect(screen.getByText("$549")).toBeInTheDocument();
  });

  it("counts failed attempts when no refund is on its way", () => {
    setup({
      summary: summary({ refundInProgressAmount: 0, refundInProgressCount: 0 }),
    });
    expect(screen.getByText("Failed attempts")).toBeInTheDocument();
    expect(
      screen.getByText("Not charged", { selector: "p" }),
    ).toBeInTheDocument();
  });

  it("shows a dash for each figure while loading", () => {
    setup({ state: "loading", summary: undefined, rows: [], total: 0 });
    expect(screen.getAllByText("—")).toHaveLength(3);
  });

  it("shows one waiting payment with the time its hold ends and a way back to checkout", () => {
    setup({
      waiting: [
        {
          paymentId: uuid(7),
          title: "DevFest Gujarat 2027",
          eventSlug: "devfest-gujarat-2027",
          // 09:04 UTC is 14:34 in India.
          holdEndsAt: "2026-12-01T09:04:00.000Z",
        },
      ],
    });
    expect(
      screen.getByText("1 payment is waiting for you"),
    ).toBeInTheDocument();
    expect(screen.getByText(/held until 14:34/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Complete payment" }),
    ).toHaveAttribute(
      "href",
      `/events/devfest-gujarat-2027/checkout/${uuid(7)}`,
    );
  });

  it("shows every waiting payment", () => {
    setup({
      waiting: [
        {
          paymentId: uuid(7),
          title: "DevFest Gujarat 2027",
          eventSlug: "devfest",
          holdEndsAt: "2026-12-01T09:04:00.000Z",
        },
        {
          paymentId: uuid(8),
          title: "Rust for Backend Engineers",
          eventSlug: "cloud-native-day",
          holdEndsAt: "2026-12-01T09:10:00.000Z",
        },
      ],
    });
    expect(
      screen.getByText("2 payments are waiting for you"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Complete payment" }),
    ).toHaveLength(2);
  });
});

describe("PaymentHistory: refresh", () => {
  it("reads the page again when Refresh is pressed", async () => {
    const user = userEvent.setup();
    const { onRefresh } = setup();

    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("shows it is refreshing and cannot be pressed again meanwhile", () => {
    setup({ isRefreshing: true });

    const button = screen.getByRole("button", { name: "Refreshing…" });
    expect(button).toBeDisabled();
    // The page is still there while it is read again.
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("can be pressed after an error too", () => {
    setup({ state: "error", rows: [], total: 0 });
    expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled();
  });
});

describe("PaymentHistory: states", () => {
  it("shows a loading state and no table", () => {
    setup({ state: "loading", rows: [], total: 0 });
    expect(
      screen.getByRole("status", { name: "Loading your payments" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    const user = userEvent.setup();
    const { onRetry } = setup({ state: "error", rows: [], total: 0 });

    expect(
      screen.getByText("We could not load your payments"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("explains an empty history to an attendee", () => {
    setup({ rows: [], total: 0 });
    expect(screen.getByText("No payments yet")).toBeInTheDocument();
    expect(
      screen.getByText(/Free registrations are not listed/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse events" })).toHaveAttribute(
      "href",
      "/events",
    );
  });

  it("explains to a speaker that their own tickets are free", () => {
    setup({ role: "speaker", rows: [], total: 0 });
    expect(screen.getByText("Nothing to show yet")).toBeInTheDocument();
    expect(
      screen.getByText(/complimentary speaker tickets are free/),
    ).toBeInTheDocument();
  });

  it("says nothing matched and clears the filters", async () => {
    const user = userEvent.setup();
    const { onFiltersChange } = setup({
      rows: [],
      total: 0,
      filters: { ...DEFAULT_FILTERS, search: "zzz" },
    });

    expect(screen.getByText("No payments match")).toBeInTheDocument();
    expect(
      screen.getByText("Nothing found for “zzz” in this period."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onFiltersChange).toHaveBeenCalledWith(DEFAULT_FILTERS);
  });
});

describe("PaymentHistory: filters and paging", () => {
  it("reports each filter the person changes", async () => {
    const user = userEvent.setup();
    const { onFiltersChange } = setup();

    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    expect(onFiltersChange).toHaveBeenLastCalledWith({ status: "failed" });

    await user.selectOptions(screen.getByLabelText("Activity"), "refunds");
    expect(onFiltersChange).toHaveBeenLastCalledWith({ activity: "refunds" });

    await user.selectOptions(screen.getByLabelText("For"), "session_seat");
    expect(onFiltersChange).toHaveBeenLastCalledWith({ item: "session_seat" });

    await user.selectOptions(screen.getByLabelText("Period"), "30_days");
    expect(onFiltersChange).toHaveBeenLastCalledWith({ period: "30_days" });

    await user.type(screen.getByLabelText("Search payments"), "h");
    expect(onFiltersChange).toHaveBeenLastCalledWith({ search: "h" });
  });

  it("shows the two date fields only for a custom range", () => {
    setup({ filters: { ...DEFAULT_FILTERS, period: "custom" } });
    expect(screen.getByLabelText("From")).toBeInTheDocument();
    expect(screen.getByLabelText("To")).toBeInTheDocument();
  });

  it("does not show the date fields for a ready-made period", () => {
    setup();
    expect(screen.queryByLabelText("From")).not.toBeInTheDocument();
  });

  it("shows where the page sits and goes to another page", async () => {
    const user = userEvent.setup();
    const { onPageChange } = setup({
      rows: Array.from({ length: 4 }, (_, n) =>
        paymentLine({ id: uuid(100 + n) }),
      ),
      total: 14,
      page: 2,
    });

    expect(screen.getByText("Showing 11–14 of 14")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPageChange).toHaveBeenLastCalledWith(1);
    await user.click(screen.getByRole("button", { name: "Page 1" }));
    expect(onPageChange).toHaveBeenLastCalledWith(1);
  });

  it("reports a new page size", async () => {
    const user = userEvent.setup();
    const { onPageSizeChange } = setup();

    await user.selectOptions(screen.getByLabelText("Rows per page"), "25");
    expect(onPageSizeChange).toHaveBeenCalledWith(25);
  });
});
