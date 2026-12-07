/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { useHasPermission } from "@/src/features/auth";
import { describeStripeCursors } from "../../../../core/testing/describe-stripe-cursors";
import { renderWithQuery } from "../../../../core/testing/query-client";
import { bodyRows } from "../../../../core/testing/table";
import { revenueApiService } from "../../api/revenue-api.service";
import type {
  PlatformPayoutDto,
  RevenueBalanceDto,
  RevenuePayoutsMeta,
} from "../../schemas/revenue-payouts.schemas";
import { RevenuePayoutsScreen } from "../RevenuePayoutsScreen";

jest.mock("../../api/revenue-api.service", () => ({
  revenueApiService: {
    listPayouts: jest.fn(),
    getBalance: jest.fn(),
    updatePayoutSchedule: jest.fn(),
  },
}));
// The "Change interval" button shows only for who may manage the platform's payout interval.
jest.mock("@/src/features/auth", () => ({ useHasPermission: jest.fn() }));
const api = jest.mocked(revenueApiService);
const hasPermission = jest.mocked(useHasPermission);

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
  scheduleLabel: "Weekly on Fridays",
  schedule: { interval: "weekly", weeklyDay: "friday", monthlyDay: null },
  asOf: new Date().toISOString(),
  ...over,
});

const renderScreen = () => renderWithQuery(<RevenuePayoutsScreen />);

const tile = (label: string) =>
  screen.getByText(label, { selector: "p" }).parentElement!;

beforeEach(() => {
  jest.clearAllMocks();
  hasPermission.mockReturnValue(true);
  api.listPayouts.mockResolvedValue({ items: [row()], meta: meta() });
  api.getBalance.mockResolvedValue(balance());
});

describe("RevenuePayoutsScreen: Refresh", () => {
  it("reads the payouts and the balances again, with a skeleton until both answered", async () => {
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
    expect(api.getBalance).toHaveBeenCalledTimes(2);

    answer();
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled();
  });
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

  const dayRange = {
    from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  };
  describeStripeCursors({
    noun: "payouts",
    renderScreen,
    list: () => api.listPayouts,
    firstPage: {
      response: {
        items: [row()],
        meta: meta({ hasNext: true, nextCursor: "po_OLDESTonPAGE001" }),
      },
      rows: 1,
      nextCursor: "po_OLDESTonPAGE001",
    },
    lastPage: {
      response: {
        items: [row()],
        meta: meta({
          hasPrevious: true,
          hasNext: false,
          previousCursor: "po_NEWESTonPAGE001",
        }),
      },
      rows: 1,
      previousCursor: "po_NEWESTonPAGE001",
    },
    filterSteps: [
      {
        label: "Status",
        option: "failed",
        expected: { ...dayRange, status: "failed", pageSize: 10 },
      },
      {
        label: "Rows per page",
        option: "25",
        expected: { ...dayRange, status: "failed", pageSize: 25 },
      },
    ],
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

describe("RevenuePayoutsScreen: change the payout interval", () => {
  const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    renderScreen();
    await user.click(
      await screen.findByRole("button", { name: "Change interval" }),
    );
    return within(await screen.findByRole("dialog"));
  };
  /** The tile's own figure, read by its label: the dialog sits inside the tile in the page. */
  const intervalFigure = () =>
    screen.getByText("Payout interval", { selector: "p" }).nextElementSibling;

  it("offers the change under the Payout interval tile to an admin who may manage it", async () => {
    renderScreen();

    const button = await screen.findByRole("button", {
      name: "Change interval",
    });

    expect(within(tile("Payout interval")).getByRole("button")).toBe(button);
  });

  it.each([
    [
      "an admin without the permission",
      () => hasPermission.mockReturnValue(false),
      // The balance still loads, so the tile shows the interval, just without a button.
      "Weekly on Fridays",
    ],
    [
      "Stripe not answering",
      () =>
        api.getBalance.mockResolvedValue(
          balance({
            stripe: "unavailable",
            balances: null,
            scheduleLabel: null,
            schedule: null,
          }),
        ),
      "Stripe is not answering",
    ],
  ])("has no button for %s", async (_name, arrange, settled) => {
    arrange();
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    // Wait until the balance read has settled, so "no button" is not just "not loaded yet".
    await within(tile("Payout interval")).findByText(settled);

    expect(
      screen.queryByRole("button", { name: "Change interval" }),
    ).not.toBeInTheDocument();
  });

  it("asks for the permission the server checks, so the button and the API agree", async () => {
    renderScreen();
    await screen.findByRole("button", { name: "Change interval" });

    expect(hasPermission).toHaveBeenCalledWith(
      "PLATFORM_PAYOUT_SCHEDULE_MANAGE",
    );
  });

  it("starts from the platform's schedule, says whose money it is, and cannot save until something changes", async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    expect(dialog.getByText("Now:")).toHaveTextContent(
      "Now: Weekly on Fridays",
    );
    expect(dialog.getByLabelText("How often")).toHaveValue("weekly");
    expect(dialog.getByLabelText("Day of the week")).toHaveValue("friday");
    expect(dialog.getByText(/platform fees/)).toBeInTheDocument();
    expect(
      dialog.getByRole("button", { name: "No change to save" }),
    ).toBeDisabled();
  });

  it("sends only the interval and its day, shows Stripe's answer on the tile and closes", async () => {
    const user = userEvent.setup();
    api.updatePayoutSchedule.mockResolvedValue({
      schedule: { interval: "daily", weeklyDay: null, monthlyDay: null },
      scheduleLabel: "Daily",
    });
    const dialog = await openDialog(user);

    await user.selectOptions(dialog.getByLabelText("How often"), "daily");
    await user.click(dialog.getByRole("button", { name: "Save interval" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(api.updatePayoutSchedule).toHaveBeenCalledTimes(1);
    // No day, and no account: the platform's own account is the only one there is.
    expect(api.updatePayoutSchedule.mock.calls[0]?.[0]).toEqual({
      interval: "daily",
    });
    expect(intervalFigure()).toHaveTextContent("Daily");
    // Stripe's answer is written into the page: no second read of the balance.
    expect(api.getBalance).toHaveBeenCalledTimes(1);
  });

  it("keeps the dialog open and says nothing changed when Stripe does not answer", async () => {
    const user = userEvent.setup();
    api.updatePayoutSchedule.mockRejectedValue(
      new ApiError(
        503,
        "STRIPE_UNAVAILABLE",
        "Stripe is not answering. Nothing was changed. Try again in a moment.",
      ),
    );
    const dialog = await openDialog(user);
    await user.selectOptions(dialog.getByLabelText("How often"), "daily");

    await user.click(dialog.getByRole("button", { name: "Save interval" }));

    expect(
      await dialog.findByText(/Nothing was changed\. Try again in a moment/),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(intervalFigure()).toHaveTextContent("Weekly on Fridays");
  });

  it("forgets an old error when the dialog is opened again", async () => {
    const user = userEvent.setup();
    api.updatePayoutSchedule.mockRejectedValue(
      new ApiError(
        409,
        "PAYOUT_SCHEDULE_REJECTED",
        "Stripe did not accept this.",
      ),
    );
    const dialog = await openDialog(user);
    await user.selectOptions(dialog.getByLabelText("How often"), "daily");
    await user.click(dialog.getByRole("button", { name: "Save interval" }));
    await dialog.findByText("Stripe did not accept this.");
    await user.click(dialog.getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Change interval" }));

    expect(
      within(await screen.findByRole("dialog")).queryByText(
        "Stripe did not accept this.",
      ),
    ).not.toBeInTheDocument();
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

  it("shows the payout interval Stripe reports for the platform, marked Live", async () => {
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    const interval = tile("Payout interval");
    expect(
      await within(interval).findByText("Weekly on Fridays"),
    ).toBeInTheDocument();
    expect(within(interval).getByText("Live")).toBeInTheDocument();
  });

  it("shows a dash for the interval, and says so, when Stripe did not give a schedule", async () => {
    api.getBalance.mockResolvedValue(balance({ scheduleLabel: null }));
    renderScreen();
    await waitFor(() => expect(bodyRows()).toHaveLength(1));

    const interval = tile("Payout interval");
    expect(await within(interval).findByText("—")).toBeInTheDocument();
    expect(
      within(interval).getByText("Stripe did not say"),
    ).toBeInTheDocument();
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
