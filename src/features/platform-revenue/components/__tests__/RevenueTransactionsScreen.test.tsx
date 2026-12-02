/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { revenueApiService } from "../../api/revenue-api.service";
import type {
  RevenueLedgerLineDto,
  RevenueTransactionsMeta,
} from "../../schemas/revenue-transactions.schemas";
import { RevenueTransactionsScreen } from "../RevenueTransactionsScreen";

jest.mock("../../api/revenue-api.service", () => ({
  revenueApiService: { listTransactions: jest.fn() },
}));
const api = jest.mocked(revenueApiService);

const charge: RevenueLedgerLineDto = {
  id: "txn_3AAAAAA1",
  type: "charge",
  amountCents: 10_000,
  stripeCostCents: 59,
  netCents: 9_941,
  status: "available",
  availableOn: "2026-11-30T10:27:46.000Z",
  createdAt: "2026-11-30T10:27:46.000Z",
};
const fee: RevenueLedgerLineDto = {
  id: "txn_3BBBBBB2",
  type: "application_fee",
  amountCents: 500,
  stripeCostCents: 0,
  netCents: 500,
  status: "pending",
  availableOn: "2026-12-04T00:00:00.000Z",
  createdAt: "2026-11-30T10:27:47.000Z",
};
const transfer: RevenueLedgerLineDto = {
  id: "txn_3CCCCCC3",
  type: "transfer",
  amountCents: -10_000,
  stripeCostCents: 0,
  netCents: -10_000,
  status: "available",
  availableOn: "2026-11-30T10:27:46.000Z",
  createdAt: "2026-11-30T10:27:46.000Z",
};

const meta = (
  over: Partial<RevenueTransactionsMeta> = {},
): RevenueTransactionsMeta => ({
  pageSize: 10,
  hasNext: true,
  hasPrevious: false,
  nextCursor: "txn_3BBBBBB2",
  previousCursor: "txn_3AAAAAA1",
  ...over,
});

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RevenueTransactionsScreen />
    </QueryClientProvider>,
  );
}

/** The body rows of the table (the header row is not counted). */
const bodyRows = () => screen.getAllByRole("row").slice(1);

beforeEach(() => {
  jest.clearAllMocks();
  api.listTransactions.mockResolvedValue({
    items: [charge, fee],
    meta: meta(),
  });
});

describe("RevenueTransactionsScreen (live, Stripe's ledger)", () => {
  it("shows a skeleton, then the ledger lines, marked Live", async () => {
    renderScreen();

    expect(
      screen.getByRole("status", { name: "Loading transactions" }),
    ).toBeInTheDocument();

    await waitFor(() => expect(bodyRows()).toHaveLength(2));
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(
      screen.getAllByRole("columnheader").map((header) => header.textContent),
    ).toEqual(["Date", "Type", "Amount", "Stripe cost", "Net", "Status"]);
  });

  it("names each ledger type in words, and shows Stripe's cost and the net", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    const first = bodyRows()[0]!;
    expect(within(first).getByText("Payment received")).toBeInTheDocument();
    expect(within(first).getByText("$100.00")).toBeInTheDocument();
    expect(within(first).getByText("−$0.59")).toBeInTheDocument();
    expect(within(first).getByText("$99.41")).toBeInTheDocument();
    expect(within(first).getByText("Available")).toBeInTheDocument();
  });

  it("shows no cost as a dash (not $0.00) and when pending money becomes available", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    const second = bodyRows()[1]!;
    expect(within(second).getByText("Platform fee kept")).toBeInTheDocument();
    expect(within(second).getByText("—")).toBeInTheDocument();
    expect(within(second).getByText("Pending")).toBeInTheDocument();
    expect(within(second).getByText(/^Available /)).toBeInTheDocument();
  });

  it("shows money out as negative, and a type Stripe adds later in readable words", async () => {
    api.listTransactions.mockResolvedValue({
      items: [transfer, { ...fee, id: "txn_3DDDDDD4", type: "payout_failure" }],
      meta: meta(),
    });
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    expect(
      within(bodyRows()[0]!).getByText("Sent to organizer"),
    ).toBeInTheDocument();
    expect(within(bodyRows()[0]!).getAllByText("−$100.00")).toHaveLength(2);
    expect(
      within(bodyRows()[1]!).getByText("Payout failure"),
    ).toBeInTheDocument();
  });

  it("starts at the newest page: the last 30 days, ten lines, every type, no cursor", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    expect(api.listTransactions).toHaveBeenCalledWith({
      from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      pageSize: 10,
      type: "all",
      after: undefined,
      before: undefined,
    });
  });

  it("has no search box and no organizer filter: Stripe's ledger names neither", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    expect(screen.queryByLabelText("Search transactions")).toBeNull();
    expect(screen.queryByLabelText("Organizer")).toBeNull();
    expect(screen.getByLabelText("Type")).toBeInTheDocument();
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
            after: "txn_3BBBBBB2",
            before: undefined,
          }),
        ),
      );
    });

    it("Previous asks for the lines NEWER than the first line of the page (before)", async () => {
      api.listTransactions.mockResolvedValue({
        items: [transfer],
        meta: meta({
          hasPrevious: true,
          hasNext: false,
          previousCursor: "txn_3CCCCCC3",
          nextCursor: "txn_3CCCCCC3",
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
            before: "txn_3CCCCCC3",
            after: undefined,
          }),
        ),
      );
    });

    it("goes back to the newest page when the type changes, because a cursor belongs to its list", async () => {
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(2));
      await user.click(screen.getByRole("button", { name: "Next" }));
      await waitFor(() =>
        expect(api.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({ after: "txn_3BBBBBB2" }),
        ),
      );

      await user.selectOptions(screen.getByLabelText("Type"), "refund");

      await waitFor(() =>
        expect(api.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({
            type: "refund",
            after: undefined,
            before: undefined,
          }),
        ),
      );
    });

    it("goes back to the newest page when the page size changes", async () => {
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(2));
      await user.click(screen.getByRole("button", { name: "Next" }));

      await user.selectOptions(screen.getByLabelText("Rows per page"), "25");

      await waitFor(() =>
        expect(api.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({
            pageSize: 25,
            after: undefined,
            before: undefined,
          }),
        ),
      );
    });
  });

  it("says when nothing is in the range, and when nothing is of the chosen type", async () => {
    api.listTransactions.mockResolvedValue({
      items: [],
      meta: meta({
        hasNext: false,
        nextCursor: null,
        previousCursor: null,
      }),
    });
    const user = userEvent.setup();
    renderScreen();

    expect(
      await screen.findByText("No transactions in this date range"),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Type"), "payout");
    expect(
      await screen.findByText("No transactions of this type"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show all types" }));
    expect(
      await screen.findByText("No transactions in this date range"),
    ).toBeInTheDocument();
  });

  it("says Stripe may not be answering, and tries again, when the read fails", async () => {
    api.listTransactions.mockRejectedValueOnce(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );
    const user = userEvent.setup();
    renderScreen();

    expect(
      await screen.findByText("We could not load the transactions"),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("row")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(bodyRows()).toHaveLength(2));
  });

  it("explains that Stripe cannot count or search its ledger", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));
    expect(
      screen.getByText(/Stripe cannot count or search its ledger/),
    ).toBeInTheDocument();
  });
});
