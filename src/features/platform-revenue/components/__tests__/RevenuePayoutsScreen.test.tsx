/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { revenueApiService } from "../../api/revenue-api.service";
import type {
  PlatformPayoutDto,
  RevenueBalanceDto,
  RevenuePayoutsMeta,
} from "../../schemas/revenue-payouts.schemas";
import { RevenuePayoutsScreen } from "../RevenuePayoutsScreen";

jest.mock("../../api/revenue-api.service", () => ({
  revenueApiService: { listPayouts: jest.fn(), getBalance: jest.fn() },
}));
const api = jest.mocked(revenueApiService);

const row = (over: Partial<PlatformPayoutDto> = {}): PlatformPayoutDto => ({
  id: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  sentAt: "2026-12-02T08:08:25.000Z",
  arrivesAt: "2026-12-02T00:00:00.000Z",
  amountCents: 100,
  bankLabel: "STRIPE TEST BANK ••0009",
  status: "paid",
  ...over,
});

const meta = (over: Partial<RevenuePayoutsMeta> = {}): RevenuePayoutsMeta => ({
  pageSize: 10,
  hasNext: false,
  hasPrevious: false,
  nextCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  previousCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  ...over,
});

const balance = (over: Partial<RevenueBalanceDto> = {}): RevenueBalanceDto => ({
  stripe: "ok",
  balances: {
    availableCents: 321,
    pendingCents: -117,
    inTransitCents: 0,
    inTransitArrivesAt: null,
  },
  failedPayout: null,
  asOf: new Date().toISOString(),
  ...over,
});

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RevenuePayoutsScreen />
    </QueryClientProvider>,
  );
}

const tile = (label: string) =>
  screen.getByText(label, { selector: "p" }).parentElement!;
/** The body rows of the table (the header row is not counted). */
const bodyRows = () => screen.getAllByRole("row").slice(1);

beforeEach(() => {
  jest.clearAllMocks();
  api.listPayouts.mockResolvedValue({ items: [row()], meta: meta() });
  api.getBalance.mockResolvedValue(balance());
});

describe("RevenuePayoutsScreen (live): the payouts", () => {
  it("shows a skeleton, then the payouts Stripe lists, marked Live", async () => {
    renderScreen();

    expect(
      screen.getByRole("status", { name: "Loading payouts" }),
    ).toBeInTheDocument();

    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    const first = bodyRows()[0]!;
    expect(within(first).getByText("$1.00")).toBeInTheDocument();
    expect(within(first).getByText("Paid")).toBeInTheDocument();
    expect(
      within(first).getByText("STRIPE TEST BANK ••0009"),
    ).toBeInTheDocument();
    // None of the sample payouts is left.
    expect(screen.queryByText("HDFC Bank ••4821")).not.toBeInTheDocument();
  });

  it("shows a dash for the lines column, which needs the lines inside a payout", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    const cells = within(bodyRows()[0]!).getAllByRole("cell");
    expect(cells[3]).toHaveTextContent("—");
  });

  it("asks for the last 30 days, every status, ten payouts, the newest page (no cursor), to begin with", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(api.listPayouts).toHaveBeenCalledWith({
      status: "all",
      from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      pageSize: 10,
      after: undefined,
      before: undefined,
    });
  });

  describe("Stripe's cursors", () => {
    it("Next asks for the payouts OLDER than the last payout of the page (after); Previous is off on the newest page", async () => {
      api.listPayouts.mockResolvedValue({
        items: [row()],
        meta: meta({ hasNext: true, nextCursor: "po_OLDESTonPAGE001" }),
      });
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(1));
      expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Next" }));

      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith(
          expect.objectContaining({
            after: "po_OLDESTonPAGE001",
            before: undefined,
          }),
        ),
      );
    });

    it("Previous asks for the payouts NEWER than the first payout of the page (before); Next is off on the last page", async () => {
      api.listPayouts.mockResolvedValue({
        items: [row()],
        meta: meta({
          hasPrevious: true,
          hasNext: false,
          previousCursor: "po_NEWESTonPAGE001",
        }),
      });
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(1));
      expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Previous" }));

      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith(
          expect.objectContaining({
            before: "po_NEWESTonPAGE001",
            after: undefined,
          }),
        ),
      );
    });

    it("sends the status to the server and goes back to the newest page, because a cursor belongs to its list", async () => {
      api.listPayouts.mockResolvedValue({
        items: [row()],
        meta: meta({ hasNext: true, nextCursor: "po_OLDESTonPAGE001" }),
      });
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(1));
      await user.click(screen.getByRole("button", { name: "Next" }));
      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith(
          expect.objectContaining({ after: "po_OLDESTonPAGE001" }),
        ),
      );

      await user.selectOptions(screen.getByLabelText("Status"), "failed");

      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith(
          expect.objectContaining({
            status: "failed",
            after: undefined,
            before: undefined,
          }),
        ),
      );
    });

    it("goes back to the newest page when the page size changes", async () => {
      api.listPayouts.mockResolvedValue({
        items: [row()],
        meta: meta({ hasNext: true, nextCursor: "po_OLDESTonPAGE001" }),
      });
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(1));
      await user.click(screen.getByRole("button", { name: "Next" }));

      await user.selectOptions(screen.getByLabelText("Rows per page"), "25");

      await waitFor(() =>
        expect(api.listPayouts).toHaveBeenLastCalledWith(
          expect.objectContaining({
            pageSize: 25,
            after: undefined,
            before: undefined,
          }),
        ),
      );
    });
  });

  it("has no total and no tab counts: Stripe cannot count its payouts", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(screen.getByRole("link", { name: /Payouts/ })).not.toHaveTextContent(
      /\d/,
    );
    expect(
      screen.getByRole("link", { name: /Transactions/ }),
    ).not.toHaveTextContent(/\d/);
    expect(screen.queryByText(/^Showing /)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Page 2" })).toBeNull();
  });

  it("says no payouts in the range when Stripe has none, and no match when a filter hides them", async () => {
    const user = userEvent.setup();
    api.listPayouts.mockResolvedValue({
      items: [],
      meta: meta({ nextCursor: null, previousCursor: null }),
    });
    renderScreen();

    expect(
      await screen.findByText("No payouts in this date range"),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    expect(await screen.findByText("No payouts match")).toBeInTheDocument();
  });

  it("says the money is not affected when Stripe did not answer, never 'no payouts', and tries again", async () => {
    const user = userEvent.setup();
    api.listPayouts.mockRejectedValueOnce(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );
    renderScreen();

    expect(
      await screen.findByText("We could not load the payouts"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("No payouts in this date range"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(bodyRows()).toHaveLength(1));
  });
});

describe("RevenuePayoutsScreen (live): the balances", () => {
  it("shows Stripe's three balances, marked Live, including a pending amount below zero", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(
      await within(tile("Available now")).findByText("$3.21"),
    ).toBeInTheDocument();
    expect(within(tile("Pending")).getByText("−$1.17")).toBeInTheDocument();
    expect(within(tile("In transit")).getByText("$0.00")).toBeInTheDocument();
    expect(within(tile("Available now")).getByText("Live")).toBeInTheDocument();
    // No sample balance is left.
    expect(screen.queryByText("$1,053.52")).not.toBeInTheDocument();
  });

  it("says when money is on its way and when it arrives", async () => {
    api.getBalance.mockResolvedValue(
      balance({
        balances: {
          availableCents: 0,
          pendingCents: 0,
          inTransitCents: 70_000,
          inTransitArrivesAt: "2026-12-02T00:00:00.000Z",
        },
      }),
    );
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(
      await within(tile("In transit")).findByText("$700.00"),
    ).toBeInTheDocument();
    expect(screen.getByText("Arrives Wed 2 Dec")).toBeInTheDocument();
  });

  it("shows dashes, not zeros, while Stripe is asked and when it does not answer", async () => {
    api.getBalance.mockResolvedValue(
      balance({ stripe: "unavailable", balances: null }),
    );
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    await waitFor(() =>
      expect(within(tile("Available now")).getByText("—")).toBeInTheDocument(),
    );
    expect(
      screen.getAllByText("Stripe is not answering").length,
    ).toBeGreaterThan(0);
    // The list is unaffected by the balance failing.
    expect(bodyRows()).toHaveLength(1);
  });

  it("does not ask Stripe for the balance again when the filters change", async () => {
    const user = userEvent.setup();
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    await waitFor(() => expect(api.getBalance).toHaveBeenCalledTimes(1));

    await user.selectOptions(screen.getByLabelText("Status"), "paid");
    await waitFor(() =>
      expect(api.listPayouts).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: "paid" }),
      ),
    );

    expect(api.getBalance).toHaveBeenCalledTimes(1);
  });

  it("has no Preview picker", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    expect(screen.queryByLabelText("Preview state")).not.toBeInTheDocument();
  });
});
