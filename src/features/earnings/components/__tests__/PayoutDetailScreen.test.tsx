/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { earningsApiService } from "../../api/earnings-api.service";
import type {
  EarningsPayoutDetailDto,
  PayoutRowDto,
} from "../../schemas/earnings-payouts.schemas";
import { PayoutDetailScreen } from "../PayoutDetailScreen";

jest.mock("../../api/earnings-api.service", () => ({
  earningsApiService: { getPayout: jest.fn() },
}));
const api = jest.mocked(earningsApiService);

const PAYOUT_ID = "po_1Ui8aTC9BiGAPoUm8POdXMsH";

const detail = (over: Partial<PayoutRowDto> = {}): EarningsPayoutDetailDto => ({
  payout: {
    id: PAYOUT_ID,
    sentAt: "2026-12-02T08:08:25.000Z",
    arrivesAt: "2026-12-02T00:00:00.000Z",
    amountCents: 100,
    bankLabel: "STRIPE TEST BANK ••0009",
    status: "paid",
    failureMessage: null,
    ...over,
  },
  createdAt: "2026-12-02T08:08:25.000Z",
});

function renderScreen(payoutId = PAYOUT_ID) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <PayoutDetailScreen payoutId={payoutId} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  api.getPayout.mockResolvedValue(detail());
});

describe("PayoutDetailScreen (live)", () => {
  it("asks Stripe's data for the payout in the address, after a skeleton", async () => {
    renderScreen();

    expect(
      screen.getByRole("status", { name: "Loading payout" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: /Payout of \$1/ }),
    ).toBeInTheDocument();
    expect(api.getPayout).toHaveBeenCalledWith(PAYOUT_ID);
  });

  it("shows the header: amount, status, bank and the summary, marked Live", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: /Payout of \$1/ });

    expect(screen.getByText("Paid", { selector: "span" })).toBeInTheDocument();
    expect(
      screen.getByText(/Sent Wed 2 Dec 2026 · STRIPE TEST BANK ••0009/),
    ).toBeInTheDocument();
    const summary = screen.getByRole("region", { name: "Summary" });
    expect(within(summary).getByText("Arrived")).toBeInTheDocument();
    expect(within(summary).getByText(PAYOUT_ID)).toBeInTheDocument();
    expect(within(summary).getByText("Live")).toBeInTheDocument();
    const progress = screen.getByRole("region", { name: "Progress" });
    expect(within(progress).getByText("Payout created")).toBeInTheDocument();
    expect(within(progress).getByText("Arrived")).toBeInTheDocument();
    expect(within(progress).getByText("Live")).toBeInTheDocument();
  });

  it("shows no sample lines under a real payout: the payments inside it are marked Static", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: /Payout of \$1/ });

    const inside = screen.getByRole("region", {
      name: "Included in this payout",
    });
    expect(within(inside).getByText("Static")).toBeInTheDocument();
    expect(within(inside).getByText(/not shown yet/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/Payout total/)).not.toBeInTheDocument();
    // The count of transactions is not known, so it is a dash, not "0 payments".
    const summary = screen.getByRole("region", { name: "Summary" });
    expect(summary).not.toHaveTextContent("0 payments");
  });

  it("explains a failed payout in our words, with no made-up date", async () => {
    api.getPayout.mockResolvedValue(
      detail({
        status: "failed",
        arrivesAt: null,
        failureMessage: "The bank account number is not valid.",
      }),
    );
    renderScreen();

    expect(
      await screen.findByText("Your bank could not accept this payout"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The bank account number is not valid\./),
    ).toBeInTheDocument();
    const progress = screen.getByRole("region", { name: "Progress" });
    expect(
      within(progress).getByText("Bank could not accept it"),
    ).toBeInTheDocument();
    expect(
      within(progress).getByText("Money returned to your balance"),
    ).toBeInTheDocument();
    expect(
      within(progress).queryByText("Sent to your bank"),
    ).not.toBeInTheDocument();
  });

  it("shows a payout still on its way as expected to arrive", async () => {
    api.getPayout.mockResolvedValue(detail({ status: "in_transit" }));
    renderScreen();
    await screen.findByRole("heading", { name: /Payout of \$1/ });

    const progress = screen.getByRole("region", { name: "Progress" });
    expect(within(progress).getByText("Sent to your bank")).toBeInTheDocument();
    expect(
      within(progress).getByText("Expected to arrive"),
    ).toBeInTheDocument();
  });

  it("says it can't find a payout that is not the organizer's, and goes back", async () => {
    api.getPayout.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "Payout not found"),
    );
    renderScreen("po_someone_elses_1");

    expect(
      await screen.findByText("We can't find this payout"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to payouts" }),
    ).toHaveAttribute("href", "/organizer/earnings/payouts");
    expect(api.getPayout).toHaveBeenCalledWith("po_someone_elses_1");
  });

  it("says the money is not affected when Stripe did not answer, and tries again on request", async () => {
    const user = userEvent.setup();
    api.getPayout.mockRejectedValueOnce(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );
    renderScreen();

    expect(
      await screen.findByText("We could not load this payout"),
    ).toBeInTheDocument();
    // A Stripe outage is not a missing payout.
    expect(
      screen.queryByText("We can't find this payout"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("heading", { name: /Payout of \$1/ }),
    ).toBeInTheDocument();
  });

  it("links back up in the breadcrumb, and keeps Export switched off", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: /Payout of \$1/ });

    const crumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(
      within(crumb).getByRole("link", { name: "Payouts" }),
    ).toHaveAttribute("href", "/organizer/earnings/payouts");
    expect(
      screen.getByRole("button", { name: "Export transactions" }),
    ).toBeDisabled();
  });

  it("has no Preview picker", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: /Payout of \$1/ });

    expect(screen.queryByLabelText("Preview state")).not.toBeInTheDocument();
  });
});
