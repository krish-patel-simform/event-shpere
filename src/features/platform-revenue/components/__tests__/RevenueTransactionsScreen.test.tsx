/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { describeStripeCursors } from "../../../../core/testing/describe-stripe-cursors";
import { renderWithQuery } from "../../../../core/testing/query-client";
import { bodyRows } from "../../../../core/testing/table";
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

const renderScreen = () => renderWithQuery(<RevenueTransactionsScreen />);

beforeEach(() => {
  jest.clearAllMocks();
  api.listTransactions.mockResolvedValue({
    items: [charge, fee],
    meta: meta(),
  });
});

describe("RevenueTransactionsScreen: Refresh", () => {
  it("asks Stripe again and shows the skeleton until it answers", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole("table");
    const firstAnswer = api.listTransactions.mock.results[0].value;
    let answer!: () => void;
    const gate = new Promise<void>((resolve) => (answer = resolve));
    api.listTransactions.mockImplementationOnce(() =>
      gate.then(() => firstAnswer),
    );

    await user.click(screen.getByRole("button", { name: "Refresh" }));

    expect(
      screen.getByRole("status", { name: "Loading transactions" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refreshing…" })).toBeDisabled();

    answer();
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled();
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

  const dayRange = {
    from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  };
  describeStripeCursors({
    noun: "lines",
    renderScreen,
    list: () => api.listTransactions,
    firstPage: {
      response: { items: [charge, fee], meta: meta() },
      rows: 2,
      nextCursor: "txn_3BBBBBB2",
    },
    lastPage: {
      response: {
        items: [transfer],
        meta: meta({
          hasPrevious: true,
          hasNext: false,
          previousCursor: "txn_3CCCCCC3",
          nextCursor: "txn_3CCCCCC3",
        }),
      },
      rows: 1,
      previousCursor: "txn_3CCCCCC3",
    },
    filterSteps: [
      {
        label: "Type",
        option: "refund",
        expected: { ...dayRange, type: "refund", pageSize: 10 },
      },
      {
        label: "Rows per page",
        option: "25",
        expected: { ...dayRange, type: "refund", pageSize: 25 },
      },
    ],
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
