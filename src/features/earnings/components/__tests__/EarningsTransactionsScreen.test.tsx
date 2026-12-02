/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { earningsApiService } from "../../api/earnings-api.service";
import type {
  EarningsLedgerLineDto,
  EarningsTransactionsMeta,
} from "../../schemas/earnings-transactions.schemas";
import { EarningsTransactionsScreen } from "../EarningsTransactionsScreen";

jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { listTransactions: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

/** A $10.00 ticket: the buyer's whole charge, $1.00 for the platform, $9.00 for the organizer. */
const payment: EarningsLedgerLineDto = {
  id: "txn_1Payment01",
  type: "payment",
  amountCents: 1_000,
  platformFeeCents: 100,
  netCents: 900,
  status: "pending",
  availableOn: "2026-12-04T00:00:00.000Z",
  createdAt: "2026-11-30T10:27:46.000Z",
};
const refund: EarningsLedgerLineDto = {
  id: "txn_1Refund002",
  type: "payment_refund",
  amountCents: -400,
  platformFeeCents: 0,
  netCents: -400,
  status: "available",
  availableOn: "2026-11-30T10:27:46.000Z",
  createdAt: "2026-11-30T11:00:00.000Z",
};

const meta = (
  over: Partial<EarningsTransactionsMeta> = {},
): EarningsTransactionsMeta => ({
  pageSize: 10,
  hasNext: true,
  hasPrevious: false,
  nextCursor: "txn_1Refund002",
  previousCursor: "txn_1Payment01",
  hasClosedAccounts: false,
  ...over,
});

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <EarningsTransactionsScreen />
    </QueryClientProvider>,
  );
}

/** The body rows of the table (the header row is not counted). */
const bodyRows = () => screen.getAllByRole("row").slice(1);

beforeEach(() => {
  jest.clearAllMocks();
  api.listTransactions.mockResolvedValue({
    items: [payment, refund],
    meta: meta(),
  });
});

describe("EarningsTransactionsScreen (live, the organizer's Stripe ledger)", () => {
  it("shows a skeleton, then the ledger lines, marked Live", async () => {
    renderScreen();

    expect(
      screen.getByRole("status", { name: "Loading transactions" }),
    ).toBeInTheDocument();

    await waitFor(() => expect(bodyRows()).toHaveLength(2));
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(
      screen.getAllByRole("columnheader").map((header) => header.textContent),
    ).toEqual([
      "Date",
      "Type",
      "Amount",
      "Platform fee",
      "You receive",
      "Balance",
    ]);
    // The sample is gone.
    expect(screen.queryByText("Static")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Preview state")).not.toBeInTheDocument();
  });

  it("splits a payment into the charge, the platform fee and what the organizer receives", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    const first = bodyRows()[0]!;
    expect(within(first).getByText("Payment received")).toBeInTheDocument();
    expect(within(first).getByText("+$10.00")).toBeInTheDocument();
    expect(within(first).getByText("−$1.00")).toBeInTheDocument();
    // "You receive" is Stripe's net, not the amount.
    expect(within(first).getByText("+$9.00")).toBeInTheDocument();
    expect(within(first).getByText("Pending")).toBeInTheDocument();
    expect(within(first).getByText(/^Available /)).toBeInTheDocument();
  });

  it("shows a refund as money out with no platform fee (a dash, not $0.00)", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    const second = bodyRows()[1]!;
    expect(within(second).getByText("Refund to buyer")).toBeInTheDocument();
    expect(within(second).getAllByText("−$4.00")).toHaveLength(2);
    expect(within(second).getByText("—")).toBeInTheDocument();
    expect(within(second).getByText("Available")).toBeInTheDocument();
  });

  it("names a payout, and a type Stripe adds later in readable words", async () => {
    api.listTransactions.mockResolvedValue({
      items: [
        {
          ...refund,
          id: "txn_1Payout003",
          type: "payout",
          amountCents: -900,
          netCents: -900,
        },
        { ...refund, id: "txn_1Adjust004", type: "adjustment" },
      ],
      meta: meta(),
    });
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    expect(
      within(bodyRows()[0]!).getByText("Payout to your bank"),
    ).toBeInTheDocument();
    expect(within(bodyRows()[1]!).getByText("Adjustment")).toBeInTheDocument();
  });

  it("starts at the newest page: every period, ten lines, every type, no cursor", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    expect(api.listTransactions).toHaveBeenCalledWith({
      period: "all_time",
      type: "all",
      pageSize: 10,
      after: undefined,
      before: undefined,
    });
  });

  it("has no search, no event filter and no page numbers: Stripe's ledger offers none", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    expect(screen.queryByLabelText("Search transactions")).toBeNull();
    expect(screen.queryByLabelText("Event")).toBeNull();
    expect(screen.queryByLabelText("Balance")).toBeNull();
    expect(screen.queryByRole("button", { name: "Page 2" })).toBeNull();
    expect(screen.getByLabelText("Type")).toBeInTheDocument();
    expect(screen.getByLabelText("Period")).toBeInTheDocument();
  });

  describe("Stripe's cursors", () => {
    it("Next asks for the lines OLDER than the last line of the page (after)", async () => {
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(2));
      expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Next" }));

      await waitFor(() =>
        expect(api.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({
            after: "txn_1Refund002",
            before: undefined,
          }),
        ),
      );
    });

    it("Previous asks for the lines NEWER than the first line of the page (before)", async () => {
      api.listTransactions.mockResolvedValue({
        items: [refund],
        meta: meta({
          hasPrevious: true,
          hasNext: false,
          previousCursor: "txn_1Refund002",
          nextCursor: "txn_1Refund002",
        }),
      });
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(1));
      expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Previous" }));

      await waitFor(() =>
        expect(api.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({
            before: "txn_1Refund002",
            after: undefined,
          }),
        ),
      );
    });

    it("goes back to the newest page when the type, the period or the page size changes", async () => {
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(2));

      await user.click(screen.getByRole("button", { name: "Next" }));
      await user.selectOptions(screen.getByLabelText("Type"), "payout");
      await waitFor(() =>
        expect(api.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({
            type: "payout",
            after: undefined,
            before: undefined,
          }),
        ),
      );

      await user.click(await screen.findByRole("button", { name: "Next" }));
      await user.selectOptions(screen.getByLabelText("Period"), "30_days");
      await waitFor(() =>
        expect(api.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({ period: "30_days", after: undefined }),
        ),
      );

      await user.click(await screen.findByRole("button", { name: "Next" }));
      await user.selectOptions(screen.getByLabelText("Rows per page"), "25");
      await waitFor(() =>
        expect(api.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({ pageSize: 25, after: undefined }),
        ),
      );
    });
  });

  it("says nothing is there, and offers to clear the filters when some are on", async () => {
    api.listTransactions.mockResolvedValue({
      items: [],
      meta: meta({ hasNext: false, nextCursor: null, previousCursor: null }),
    });
    const user = userEvent.setup();
    renderScreen();

    expect(await screen.findByText("No transactions yet")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Type"), "payout");
    expect(
      await screen.findByText("No transactions match"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("No transactions yet")).toBeInTheDocument();
  });

  it("says Stripe may not be answering, and tries again, when the read fails", async () => {
    api.listTransactions.mockRejectedValueOnce(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );
    const user = userEvent.setup();
    renderScreen();

    expect(
      await screen.findByText("We could not load your transactions"),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("row")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(bodyRows()).toHaveLength(2));
  });

  it("says an earlier closed payout account is not listed, only when there is one", async () => {
    api.listTransactions.mockResolvedValue({
      items: [payment],
      meta: meta({ hasClosedAccounts: true }),
    });
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(
      screen.getByText(/earlier, closed payout account are not listed here/),
    ).toBeInTheDocument();
  });

  it("does not mention a closed account when there is none", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    expect(screen.queryByText(/closed payout account/)).not.toBeInTheDocument();
  });

  it("explains that Stripe cannot count or search its ledger", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));
    expect(
      screen.getByText(/Stripe cannot count or search its ledger/),
    ).toBeInTheDocument();
  });
});
