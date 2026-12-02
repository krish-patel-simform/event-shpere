/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { earningsApiService } from "../../api/earnings-api.service";
import type { EarningsOverviewDto } from "../../schemas/earnings-overview.schemas";
import { EarningsOverviewScreen } from "../EarningsOverviewScreen";

// ECharts needs a canvas (tested on its own in core/charts): a stand-in with the same name.
jest.mock("@/src/core/charts/EChart", () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => (
    <div role="img" aria-label={ariaLabel} />
  ),
}));
jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { getOverview: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

const LIVE: EarningsOverviewDto = {
  summary: {
    salesCents: 123_400,
    paymentCount: 7,
    refundedCents: 20_000,
    refundCount: 2,
  },
  days: [
    { date: "2026-12-01", count: 5, amountCents: 100_000 },
    { date: "2026-12-02", count: 2, amountCents: 3_400 },
  ],
  events: [
    {
      id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
      title: "Live Event From The API",
      tickets: 7,
      seats: 0,
      salesCents: 123_400,
      refundedCents: 20_000,
      netCents: 103_400,
    },
  ],
  transactionCount: 9,
};

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <EarningsOverviewScreen />
    </QueryClientProvider>,
  );
}

const tile = (label: string) =>
  screen.getByText(label, { selector: "p" }).parentElement!;

beforeEach(() => jest.clearAllMocks());

describe("EarningsOverviewScreen", () => {
  it("shows the skeleton first, then the organizer's own figures from the API", async () => {
    api.getOverview.mockResolvedValue(LIVE);
    renderScreen();

    expect(
      screen.getByRole("status", { name: "Loading earnings" }),
    ).toBeInTheDocument();

    expect(
      await screen.findByText("Live Event From The API"),
    ).toBeInTheDocument();
    expect(
      within(tile("Sales, last 30 days")).getByText("$1,234"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("7 payments for tickets and seats"),
    ).toBeInTheDocument();
    expect(within(tile("Refunded")).getByText("$200")).toBeInTheDocument();
    expect(
      screen.getByText("2 refunds, in full or in part"),
    ).toBeInTheDocument();
    // The sample events are gone: only the API's rows are listed.
    expect(screen.queryByText("DevFest Gujarat 2027")).not.toBeInTheDocument();
    // The Transactions tab count is the API's.
    expect(
      screen.getByRole("link", { name: /Transactions/ }),
    ).toHaveTextContent("9");
  });

  it("marks the live parts Live and the sample parts Static", async () => {
    api.getOverview.mockResolvedValue(LIVE);
    renderScreen();
    await screen.findByText("Live Event From The API");

    expect(
      within(tile("Sales, last 30 days")).getByText("Live"),
    ).toBeInTheDocument();
    expect(within(tile("Refunded")).getByText("Live")).toBeInTheDocument();
    expect(
      within(tile("Paid to your bank")).getByText("Static"),
    ).toBeInTheDocument();
    // The balance still comes from the sample.
    expect(
      within(tile("Available to pay out")).getByText("Static"),
    ).toBeInTheDocument();
  });

  it("asks the API for the period the person picks", async () => {
    const user = userEvent.setup();
    api.getOverview.mockResolvedValue(LIVE);
    renderScreen();
    await screen.findByText("Live Event From The API");
    expect(api.getOverview).toHaveBeenLastCalledWith({ period: "30_days" });

    await user.selectOptions(screen.getByLabelText("Period"), "90_days");

    await waitFor(() =>
      expect(api.getOverview).toHaveBeenLastCalledWith({ period: "90_days" }),
    );
  });

  it("says the money is not affected when the API fails, and tries again on request", async () => {
    const user = userEvent.setup();
    api.getOverview.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL", "boom"),
    );
    renderScreen();

    expect(
      await screen.findByText("We could not load your earnings"),
    ).toBeInTheDocument();

    api.getOverview.mockResolvedValue(LIVE);
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByText("Live Event From The API"),
    ).toBeInTheDocument();
  });

  it("still lets a reviewer preview the states that are sample data", async () => {
    const user = userEvent.setup();
    api.getOverview.mockResolvedValue(LIVE);
    renderScreen();
    await screen.findByText("Live Event From The API");

    const preview = screen.getByLabelText("Preview state");
    expect(
      within(preview).queryByRole("option", { name: "Loading" }),
    ).not.toBeInTheDocument();

    await user.selectOptions(preview, "restricted");
    expect(screen.getByText("Payouts are paused")).toBeInTheDocument();
    // The live figures stay while the sample situation changes.
    expect(screen.getByText("Live Event From The API")).toBeInTheDocument();
  });
});
