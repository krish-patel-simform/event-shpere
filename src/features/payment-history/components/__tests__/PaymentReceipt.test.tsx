/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import {
  paymentReceipt,
  receiptRefund,
  refundReceipt,
  uuid,
} from "../../__fixtures__/payment-history";
import { useGetMyReceipt } from "../../hooks/useGetMyReceipt";
import { PaymentReceiptScreen } from "../PaymentReceiptScreen";
import { PaymentReceiptView } from "../PaymentReceiptView";

jest.mock("../../hooks/useGetMyReceipt", () => ({
  useGetMyReceipt: jest.fn(),
}));
const useReceipt = jest.mocked(useGetMyReceipt);

describe("PaymentReceiptView: a payment receipt", () => {
  it("shows who paid, how, the lines and the total", () => {
    render(<PaymentReceiptView state="ready" receipt={paymentReceipt()} />);

    expect(
      screen.getByRole("heading", { name: "Receipt" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Cloud Native Day Bengaluru · Event ticket"),
    ).toBeInTheDocument();
    // The receipt number is the payment's own id.
    expect(screen.getAllByText(uuid(1482)).length).toBeGreaterThan(0);
    expect(screen.getByText("Paid")).toBeInTheDocument();
    // 2026-11-10T12:52Z is 18:22 in India.
    expect(
      screen.getByText("Paid on 10 Nov 2026, 18:22 IST"),
    ).toBeInTheDocument();
    expect(screen.getByText("Rahul Sharma")).toBeInTheDocument();
    expect(
      screen.getByText("Cloud Native Community, Bengaluru"),
    ).toBeInTheDocument();
    expect(screen.getByText("$999")).toBeInTheDocument();
    expect(screen.getByText("Kept by EventSphere")).toBeInTheDocument();
    expect(screen.getByText("$1,049")).toBeInTheDocument();
    expect(screen.getByText("Charged in USD")).toBeInTheDocument();
  });

  it("shows the card the way Saved cards does: the brand mark and the masked number", () => {
    render(<PaymentReceiptView state="ready" receipt={paymentReceipt()} />);

    expect(screen.getByText("Paid with")).toBeInTheDocument();
    expect(screen.getByText("VISA")).toBeInTheDocument();
    expect(screen.getByText("•••• •••• •••• 4242")).toBeInTheDocument();
    // Screen readers get the brand in words.
    expect(screen.getByText("Visa card ending in 4242")).toBeInTheDocument();
  });

  it("leaves the card line out when Stripe could not be asked", () => {
    render(
      <PaymentReceiptView
        state="ready"
        receipt={paymentReceipt({ card: null })}
      />,
    );

    expect(screen.queryByText("Paid with")).not.toBeInTheDocument();
    expect(screen.queryByText(/••••/)).not.toBeInTheDocument();
    // The rest of the receipt is still there.
    expect(screen.getByText("$1,049")).toBeInTheDocument();
  });

  it("never shows a Stripe id", () => {
    const { container } = render(
      <PaymentReceiptView state="ready" receipt={paymentReceipt()} />,
    );
    expect(container.textContent).not.toMatch(/\b(pi|re|ch|cus|acct)_/);
  });

  it("names the event of a session seat", () => {
    render(
      <PaymentReceiptView
        state="ready"
        receipt={paymentReceipt({
          itemKind: "session_seat",
          title: "Building Design Systems at Scale",
          eventTitle: "React Online Summit",
        })}
      />,
    );
    expect(
      screen.getByText(
        "Session seat · React Online Summit · goes to the organiser",
      ),
    ).toBeInTheDocument();
  });

  it("shows no refunds section on a payment nothing went back from", () => {
    render(<PaymentReceiptView state="ready" receipt={paymentReceipt()} />);

    expect(screen.queryByText("Refunds")).not.toBeInTheDocument();
    expect(screen.queryByText("Net paid")).not.toBeInTheDocument();
    expect(screen.getByText("Kept by EventSphere")).toBeInTheDocument();
  });
});

describe("PaymentReceiptView: a payment that was refunded", () => {
  const partial = () =>
    paymentReceipt({
      status: "partially_refunded",
      refunds: [receiptRefund()],
    });

  it("shows a partial refund inside the table, and the net that is left", () => {
    render(<PaymentReceiptView state="ready" receipt={partial()} />);

    expect(
      screen.getByText("Partially refunded", { selector: "span" }),
    ).toBeInTheDocument();
    // The item says how much of the price went back.
    expect(screen.getByText("$200 refunded")).toBeInTheDocument();
    // Only the price goes back on a partial refund, so the fee stays.
    expect(
      screen.getByText(
        "Kept by EventSphere. A partial refund does not return it.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Refunds" }),
    ).toBeInTheDocument();

    const row = screen.getByText("Partial refund").closest("tr")!;
    expect(within(row).getByText("Succeeded")).toBeInTheDocument();
    // 2026-11-03T06:10Z is 3 Nov in India.
    expect(
      within(row).getByText(
        `3 Nov 2026 · to Visa ending 4242 · refund number ${uuid(211)}`,
      ),
    ).toBeInTheDocument();
    expect(within(row).getByText("−$200")).toBeInTheDocument();

    const net = screen.getByText("Net paid").closest("tr")!;
    expect(
      within(net).getByText("Total paid minus refunds"),
    ).toBeInTheDocument();
    // $1,049 paid minus $200.
    expect(within(net).getByText("$849")).toBeInTheDocument();
  });

  it("says the receipt is still valid for what was not refunded", () => {
    render(<PaymentReceiptView state="ready" receipt={partial()} />);

    expect(
      screen.getByText("Part of this payment was refunded"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/still valid for the \$849 that was not refunded/),
    ).toBeInTheDocument();
  });

  it("links to the refund's own receipt", () => {
    render(<PaymentReceiptView state="ready" receipt={partial()} />);

    expect(
      screen.getByRole("link", { name: "View refund receipt" }),
    ).toHaveAttribute("href", `/payment-history/${uuid(211)}`);
  });

  it("shows a refund on its way as processing, with no receipt link yet", () => {
    render(
      <PaymentReceiptView
        state="ready"
        receipt={paymentReceipt({
          refunds: [receiptRefund({ status: "pending" })],
        })}
      />,
    );

    expect(
      screen.getByText("Refund in progress", { selector: "span" }),
    ).toBeInTheDocument();
    expect(screen.getByText("$200 refund in progress")).toBeInTheDocument();
    const row = screen.getByText("Partial refund").closest("tr")!;
    expect(within(row).getByText("Processing")).toBeInTheDocument();
    expect(within(row).queryByRole("link")).not.toBeInTheDocument();
    expect(
      screen.getByText("Net paid once the refund completes"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Your bank has not confirmed the refund yet"),
    ).toBeInTheDocument();
    expect(screen.getByText("Your refund is on its way")).toBeInTheDocument();
    expect(
      screen.getByText(/Press Refresh to check again/),
    ).toBeInTheDocument();
  });

  it("shows a full refund: the fee came back too, and nothing is left", () => {
    render(
      <PaymentReceiptView
        state="ready"
        receipt={paymentReceipt({
          status: "refunded",
          refunds: [
            receiptRefund({
              id: uuid(187),
              amount: 104_900,
              includesFee: true,
            }),
          ],
        })}
      />,
    );

    expect(
      screen.getByText("Refunded", { selector: "span" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Returned with a full refund")).toBeInTheDocument();
    const row = screen.getByText("Full refund").closest("tr")!;
    expect(
      within(row).getByText(/includes the \$50 platform fee/),
    ).toBeInTheDocument();
    expect(within(row).getByText("−$1,049")).toBeInTheDocument();
    const net = screen.getByText("Net paid").closest("tr")!;
    expect(
      within(net).getByText("Nothing is left to pay for this order"),
    ).toBeInTheDocument();
    expect(within(net).getByText("$0")).toBeInTheDocument();
    expect(
      screen.getByText("This payment was refunded in full"),
    ).toBeInTheDocument();
    expect(screen.getByText(/The ticket was cancelled/)).toBeInTheDocument();
  });

  it("says seat, not ticket, for a session seat refunded in full", () => {
    render(
      <PaymentReceiptView
        state="ready"
        receipt={paymentReceipt({
          status: "refunded",
          itemKind: "session_seat",
          eventTitle: "React Online Summit",
          refunds: [receiptRefund({ amount: 104_900, includesFee: true })],
        })}
      />,
    );
    expect(screen.getByText(/The seat was cancelled/)).toBeInTheDocument();
  });

  it("leaves the card out of a refund row when Stripe could not be asked", () => {
    render(
      <PaymentReceiptView
        state="ready"
        receipt={paymentReceipt({ card: null, refunds: [receiptRefund()] })}
      />,
    );
    const row = screen.getByText("Partial refund").closest("tr")!;
    expect(within(row).queryByText(/to Visa/)).not.toBeInTheDocument();
    expect(
      within(row).getByText(`3 Nov 2026 · refund number ${uuid(211)}`),
    ).toBeInTheDocument();
  });
});

describe("PaymentReceiptView: a refund receipt", () => {
  it("shows where the money went, why, and what happened", () => {
    render(<PaymentReceiptView state="ready" receipt={refundReceipt()} />);

    expect(
      screen.getByRole("heading", { name: "Refund receipt" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Refund succeeded")).toBeInTheDocument();
    expect(screen.getAllByText(uuid(187)).length).toBeGreaterThan(0);
    expect(
      screen.getByText("Event cancelled by the organiser", { selector: "dd" }),
    ).toBeInTheDocument();
    expect(screen.getByText(uuid(1204))).toBeInTheDocument();
    // 2026-10-05T06:30Z is 12:00 in India.
    expect(
      screen.getByText("Refunded on 5 Oct 2026, 12:00 IST"),
    ).toBeInTheDocument();
    expect(screen.getByText("•••• •••• •••• 4242")).toBeInTheDocument();

    const steps = screen.getByRole("region", { name: "What happened" });
    expect(within(steps).getAllByRole("listitem")).toHaveLength(3);
    expect(within(steps).getByText("Refund requested")).toBeInTheDocument();
    expect(
      within(steps).getByText("Refund issued to your card"),
    ).toBeInTheDocument();
  });

  it("sets the refund against the payment, so it does not read like a payment", () => {
    render(<PaymentReceiptView state="ready" receipt={refundReceipt()} />);

    const table = screen.getByRole("table", {
      name: "What was paid and what was refunded",
    });
    // Two money columns: what was paid and what went back.
    expect(
      within(table).getByRole("columnheader", { name: "Paid" }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: "Refunded" }),
    ).toBeInTheDocument();
    // The organiser cancelled, so price and fee went back in full: paid equals refunded per row.
    expect(within(table).getAllByText("$1,200")).toHaveLength(2);
    expect(within(table).getAllByText("$50")).toHaveLength(2);
    expect(within(table).getAllByText("$1,250")).toHaveLength(2);
    expect(
      within(table).getByText("Returned with a full refund"),
    ).toBeInTheDocument();
    expect(within(table).queryByText("Not refunded")).not.toBeInTheDocument();
    // It is not the payment table.
    expect(screen.queryByText("Total paid")).not.toBeInTheDocument();
    expect(screen.queryByText("Charged in USD")).not.toBeInTheDocument();
  });

  it("shows what was not refunded when only the price went back", () => {
    render(
      <PaymentReceiptView
        state="ready"
        receipt={refundReceipt({
          reason: "user_cancelled",
          priceRefundedAmount: 120_000,
          feeReturnedAmount: 0,
          totalRefundedAmount: 120_000,
        })}
      />,
    );

    const table = screen.getByRole("table", {
      name: "What was paid and what was refunded",
    });
    // Paid $1,200 + $50 = $1,250; refunded $1,200 + $0 = $1,200; $50 was not refunded. So $1,200
    // is the price paid, the price refunded and the total refunded.
    expect(within(table).getAllByText("$1,200")).toHaveLength(3);
    expect(within(table).getByText("$1,250")).toBeInTheDocument();
    expect(within(table).getByText("$0")).toBeInTheDocument();
    expect(
      within(table).queryByText("Returned with a full refund"),
    ).not.toBeInTheDocument();
    expect(within(table).getAllByText("Not refunded")).toHaveLength(2);
    const notRefunded = within(table).getByText("Not refunded", {
      selector: "td",
    });
    expect(notRefunded.closest("tr")).toHaveTextContent("$50");
    expect(
      screen.getByText("Cancelled by you", { selector: "dd" }),
    ).toBeInTheDocument();
  });

  it("leaves the card out when Stripe could not be asked", () => {
    render(
      <PaymentReceiptView
        state="ready"
        receipt={refundReceipt({ card: null })}
      />,
    );
    expect(screen.queryByText("Refunded to")).not.toBeInTheDocument();
  });
});

describe("PaymentReceiptView: actions and states", () => {
  it("prints with the browser, and offers no Download", async () => {
    const user = userEvent.setup();
    const print = jest.spyOn(window, "print").mockImplementation(() => {});
    render(<PaymentReceiptView state="ready" receipt={paymentReceipt()} />);

    expect(
      screen.queryByRole("button", { name: /download/i }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it("reads the receipt again on Refresh, and shows it is running", async () => {
    const user = userEvent.setup();
    const onRefresh = jest.fn();
    const { rerender } = render(
      <PaymentReceiptView
        state="ready"
        receipt={paymentReceipt()}
        onRefresh={onRefresh}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <PaymentReceiptView
        state="ready"
        receipt={paymentReceipt()}
        onRefresh={onRefresh}
        isRefreshing
      />,
    );
    expect(screen.getByRole("button", { name: "Refreshing…" })).toBeDisabled();
    // The receipt stays on screen while it is read again, and Print still works.
    expect(screen.getByRole("button", { name: "Print" })).toBeEnabled();
    expect(screen.getByText("$1,049")).toBeInTheDocument();
  });

  it("shows loading, not found and an error with retry", async () => {
    const user = userEvent.setup();
    const onRetry = jest.fn();
    const { rerender } = render(
      <PaymentReceiptView state="loading" receipt={null} />,
    );
    expect(
      screen.getByRole("status", { name: "Loading receipt" }),
    ).toBeInTheDocument();

    rerender(<PaymentReceiptView state="not_found" receipt={null} />);
    expect(screen.getByText("We can't find this receipt")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to payment history" }),
    ).toHaveAttribute("href", "/payment-history");

    rerender(
      <PaymentReceiptView state="error" receipt={null} onRetry={onRetry} />,
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("links back to the history in the breadcrumb", () => {
    render(<PaymentReceiptView state="ready" receipt={paymentReceipt()} />);
    expect(
      screen.getByRole("link", { name: "Payment history" }),
    ).toHaveAttribute("href", "/payment-history");
  });
});

describe("PaymentReceiptScreen", () => {
  const query = (over: Record<string, unknown>) =>
    ({
      refetch: jest.fn(),
      isFetching: false,
      ...over,
    }) as unknown as ReturnType<typeof useGetMyReceipt>;

  beforeEach(() => jest.clearAllMocks());

  it("reads the receipt by the id in the address", () => {
    useReceipt.mockReturnValue(
      query({ isPending: false, isError: false, data: paymentReceipt() }),
    );
    render(<PaymentReceiptScreen id={uuid(1482)} />);

    expect(useReceipt).toHaveBeenCalledWith(uuid(1482));
    expect(
      screen.getByText("Paid on 10 Nov 2026, 18:22 IST"),
    ).toBeInTheDocument();
  });

  it("shows a skeleton while it loads", () => {
    useReceipt.mockReturnValue(query({ isPending: true, isError: false }));
    render(<PaymentReceiptScreen id={uuid(1)} />);
    expect(
      screen.getByRole("status", { name: "Loading receipt" }),
    ).toBeInTheDocument();
  });

  it("says it can't find the receipt for a 404", () => {
    useReceipt.mockReturnValue(
      query({
        isPending: false,
        isError: true,
        error: new ApiError(404, "NOT_FOUND", "Receipt not found"),
      }),
    );
    render(<PaymentReceiptScreen id={uuid(1)} />);
    expect(screen.getByText("We can't find this receipt")).toBeInTheDocument();
  });

  it("shows an error for any other failure, and reads again on Try again", async () => {
    const user = userEvent.setup();
    const refetch = jest.fn();
    useReceipt.mockReturnValue(
      query({
        isPending: false,
        isError: true,
        error: new ApiError(500, "INTERNAL", "Something went wrong"),
        refetch,
      }),
    );
    render(<PaymentReceiptScreen id={uuid(1)} />);

    expect(
      screen.getByText("We could not load this receipt"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
