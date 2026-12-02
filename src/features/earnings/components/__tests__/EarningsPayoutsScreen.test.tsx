/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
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

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <EarningsPayoutsScreen />
    </QueryClientProvider>,
  );
}

/** The body rows of the table (the header row is not counted). */
const bodyRows = () => screen.getAllByRole("row").slice(1);

beforeEach(() => {
  jest.clearAllMocks();
  api.listPayouts.mockResolvedValue({ items: [row()], meta: meta() });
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

  describe("Stripe's cursors", () => {
    it("Next asks for the payouts OLDER than the last payout of the page (after)", async () => {
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(1));
      expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Next" }));

      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith(
          expect.objectContaining({
            after: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
            before: undefined,
          }),
        ),
      );
    });

    it("Previous asks for the payouts NEWER than the first payout of the page (before)", async () => {
      api.listPayouts.mockResolvedValue({
        items: [row()],
        meta: meta({ hasNext: false, hasPrevious: true }),
      });
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(1));
      expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Previous" }));

      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith(
          expect.objectContaining({
            before: "po_1Ui8aTC9BiGAPoUm8POdXMsA",
            after: undefined,
          }),
        ),
      );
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

    it("goes back to the newest page when the status, the period or the page size changes", async () => {
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(1));

      await user.click(screen.getByRole("button", { name: "Next" }));
      await user.selectOptions(screen.getByLabelText("Status"), "failed");
      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith({
          status: "failed",
          period: "all_time",
          pageSize: 10,
          after: undefined,
          before: undefined,
        }),
      );

      await user.click(await screen.findByRole("button", { name: "Next" }));
      await user.selectOptions(screen.getByLabelText("Period"), "90_days");
      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith(
          expect.objectContaining({
            status: "failed",
            period: "90_days",
            after: undefined,
          }),
        ),
      );

      await user.click(await screen.findByRole("button", { name: "Next" }));
      await user.selectOptions(screen.getByLabelText("Rows per page"), "25");
      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith(
          expect.objectContaining({ pageSize: 25, after: undefined }),
        ),
      );
    });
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
