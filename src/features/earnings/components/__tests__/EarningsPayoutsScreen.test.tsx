/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { describeStripeCursors } from "../../../../core/testing/describe-stripe-cursors";
import { renderWithQuery } from "../../../../core/testing/query-client";
import { bodyRows } from "../../../../core/testing/table";
import { earningsApiService } from "../../api/earnings-api.service";
import type {
  EarningsPayoutsMeta,
  PayoutRowDto,
} from "../../schemas/earnings-payouts.schemas";
import { EarningsPayoutsScreen } from "../EarningsPayoutsScreen";

jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { listPayouts: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

const row = (over: Partial<PayoutRowDto> = {}): PayoutRowDto => ({
  id: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  sentAt: "2026-12-02T08:08:25.000Z",
  arrivesAt: "2026-12-02T00:00:00.000Z",
  amountCents: 100,
  bankLabel: "STRIPE TEST BANK ••0009",
  status: "paid",
  failureMessage: null,
  ...over,
});

const meta = (
  over: Partial<EarningsPayoutsMeta> = {},
): EarningsPayoutsMeta => ({
  pageSize: 10,
  hasNext: true,
  hasPrevious: false,
  nextCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  previousCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsA",
  hasClosedAccounts: false,
  ...over,
});

const renderScreen = () => renderWithQuery(<EarningsPayoutsScreen />);

beforeEach(() => {
  jest.clearAllMocks();
  api.listPayouts.mockResolvedValue({ items: [row()], meta: meta() });
});

describe("EarningsPayoutsScreen: Refresh", () => {
  it("asks Stripe again and shows the skeleton until it answers", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole("table");
    const firstAnswer = api.listPayouts.mock.results[0].value;
    let answer!: () => void;
    const gate = new Promise<void>((resolve) => (answer = resolve));
    api.listPayouts.mockImplementationOnce(() => gate.then(() => firstAnswer));

    await user.click(screen.getByRole("button", { name: "Refresh" }));

    expect(
      screen.getByRole("status", { name: "Loading payouts" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refreshing…" })).toBeDisabled();

    answer();
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled();
  });
});

describe("EarningsPayoutsScreen (live)", () => {
  it("shows a skeleton, then the payouts Stripe lists, marked Live", async () => {
    renderScreen();

    expect(
      screen.getByRole("status", { name: "Loading payouts" }),
    ).toBeInTheDocument();

    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    const first = bodyRows()[0]!;
    expect(within(first).getByText("$1")).toBeInTheDocument();
    expect(within(first).getByText("Paid")).toBeInTheDocument();
    expect(
      within(first).getByText("STRIPE TEST BANK ••0009"),
    ).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    // None of the sample payouts is left.
    expect(screen.queryByText("HDFC Bank ••4821")).not.toBeInTheDocument();
    expect(screen.queryByText("$15,492")).not.toBeInTheDocument();
  });

  it("starts at the newest page: every status, all time, ten payouts, no cursor", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(api.listPayouts).toHaveBeenCalledWith({
      status: "all",
      period: "all_time",
      pageSize: 10,
      after: undefined,
      before: undefined,
    });
  });

  it("links each payout to its own page by the id Stripe gave", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(within(bodyRows()[0]!).getByRole("link")).toHaveAttribute(
      "href",
      "/organizer/earnings/payouts/po_1Ui8aTC9BiGAPoUm8POdXMsH",
    );
  });

  it("shows no count on any tab, and no page numbers or total: Stripe has none", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(screen.getByRole("link", { name: /Payouts/ })).toHaveTextContent(
      /^Payouts$/,
    );
    expect(
      screen.getByRole("link", { name: /Transactions/ }),
    ).toHaveTextContent(/^Transactions$/);
    expect(screen.queryByRole("button", { name: "Page 2" })).toBeNull();
    expect(screen.queryByText(/Showing \d/)).toBeNull();
  });

  describeStripeCursors({
    noun: "payouts",
    renderScreen,
    list: () => api.listPayouts,
    firstPage: {
      response: { items: [row()], meta: meta() },
      rows: 1,
      nextCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
    },
    lastPage: {
      response: {
        items: [row()],
        meta: meta({ hasNext: false, hasPrevious: true }),
      },
      rows: 1,
      previousCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsA",
    },
    filterSteps: [
      {
        label: "Status",
        option: "failed",
        expected: { status: "failed", period: "all_time", pageSize: 10 },
      },
      {
        label: "Period",
        option: "90_days",
        expected: { status: "failed", period: "90_days", pageSize: 10 },
      },
      {
        label: "Rows per page",
        option: "25",
        expected: { status: "failed", period: "90_days", pageSize: 25 },
      },
    ],
  });

  it("disables Next on the last page and Previous on the first", async () => {
    api.listPayouts.mockResolvedValue({
      items: [row()],
      meta: meta({ hasNext: false, hasPrevious: false }),
    });
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  });

  it("shows a new page's skeleton, never the previous rows", async () => {
    const user = userEvent.setup();
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    api.listPayouts.mockReturnValue(new Promise(() => undefined));

    await user.selectOptions(screen.getByLabelText("Status"), "paid");

    expect(
      await screen.findByRole("status", { name: "Loading payouts" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("STRIPE TEST BANK ••0009"),
    ).not.toBeInTheDocument();
  });

  it("explains a failed payout in our words", async () => {
    api.listPayouts.mockResolvedValue({
      items: [
        row({
          id: "po_failedpayout01",
          status: "failed",
          arrivesAt: null,
          amountCents: 8_000,
          failureMessage: "The bank account number is not valid.",
        }),
      ],
      meta: meta(),
    });
    renderScreen();

    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    const failed = bodyRows()[0]!;
    expect(within(failed).getByText("Failed")).toBeInTheDocument();
    expect(
      within(failed).getByText(/Your bank could not accept it/),
    ).toBeInTheDocument();
    expect(
      within(failed).getByText(
        /Reason: The bank account number is not valid\./,
      ),
    ).toBeInTheDocument();
    expect(within(failed).getByText("—")).toBeInTheDocument();
  });

  it("says no payouts yet when Stripe has none, and no match when a filter hides them all", async () => {
    const user = userEvent.setup();
    api.listPayouts.mockResolvedValue({
      items: [],
      meta: meta({
        hasNext: false,
        hasPrevious: false,
        nextCursor: null,
        previousCursor: null,
      }),
    });
    renderScreen();

    expect(await screen.findByText("No payouts yet")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    expect(await screen.findByText("No payouts match")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("No payouts yet")).toBeInTheDocument();
  });

  it("says the money is not affected when Stripe did not answer (503), and tries again on request", async () => {
    const user = userEvent.setup();
    api.listPayouts.mockRejectedValueOnce(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );
    renderScreen();

    expect(
      await screen.findByText("We could not load your payouts"),
    ).toBeInTheDocument();
    expect(screen.queryByText("No payouts yet")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(bodyRows()).toHaveLength(1));
  });

  it("says an earlier closed payout account is not listed, only when there is one", async () => {
    api.listPayouts.mockResolvedValue({
      items: [row()],
      meta: meta({ hasClosedAccounts: true }),
    });
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(
      screen.getByText(
        "Payouts of an earlier, closed payout account are not listed here.",
      ),
    ).toBeInTheDocument();
  });

  it("does not mention a closed account when there is none", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(screen.queryByText(/closed payout account/)).not.toBeInTheDocument();
  });

  it("has no Preview picker", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(screen.queryByLabelText("Preview state")).not.toBeInTheDocument();
  });
});
