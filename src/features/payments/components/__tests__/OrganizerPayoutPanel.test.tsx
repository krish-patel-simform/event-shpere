/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentApiService } from "../../api/payment-api.service";
import {
  PAYOUT_SCENARIOS,
  type PayoutScenarioKey,
} from "../../utils/organizer-payout.sample";
import { OrganizerPayoutPanel } from "../OrganizerPayoutPanel";

// The "How you get paid" card reads the platform fee: only that call is faked.
jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: { getCurrentPlatformFee: jest.fn() },
}));
const api = jest.mocked(paymentApiService);

beforeEach(() => {
  jest.resetAllMocks();
  api.getCurrentPlatformFee.mockResolvedValue({
    currency: "USD",
    feeAmount: 5000,
    effectiveFrom: "2026-11-01T00:00:00.000Z",
  });
});

const renderScenario = (
  key: PayoutScenarioKey,
  props: Partial<React.ComponentProps<typeof OrganizerPayoutPanel>> = {},
) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <OrganizerPayoutPanel view={PAYOUT_SCENARIOS[key].view} {...props} />
    </QueryClientProvider>,
  );

describe("How you get paid: the platform fee", () => {
  it("shows a skeleton for the fee while it loads, then the real amount", async () => {
    renderScenario("active");

    expect(screen.getByText("Loading the platform fee")).toBeInTheDocument();
    expect(await screen.findByText("$50")).toBeInTheDocument();
    expect(
      screen.queryByText("Loading the platform fee"),
    ).not.toBeInTheDocument();
  });

  it("shows whatever fee the API says now, not a fixed one", async () => {
    api.getCurrentPlatformFee.mockResolvedValue({
      currency: "USD",
      feeAmount: 7550,
      effectiveFrom: "2026-11-25T00:00:00.000Z",
    });
    renderScenario("active");

    expect(await screen.findByText("$75.50")).toBeInTheDocument();
  });

  it("says so when no fee is set yet", async () => {
    api.getCurrentPlatformFee.mockResolvedValue(null);
    renderScenario("active");

    expect(await screen.findByText("Not set yet")).toBeInTheDocument();
  });

  it("says so when the fee cannot be loaded, and the rest of the card still shows", async () => {
    api.getCurrentPlatformFee.mockRejectedValue(
      new ApiError(500, "INTERNAL", "boom"),
    );
    renderScenario("active");

    expect(await screen.findByText("Could not load")).toBeInTheDocument();
    expect(screen.getByText("Ticket price you set")).toBeInTheDocument();
  });
});

describe("OrganizerPayoutPanel", () => {
  it("shows a skeleton while loading, announced to screen readers", () => {
    renderScenario("loading");

    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading your payout account")).toBeInTheDocument();
  });

  it("shows an error with a way to try again", async () => {
    const onRetry = jest.fn();
    const user = userEvent.setup();
    renderScenario("error", { onRetry });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "We could not load your payout account",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("tells an unverified organizer to wait, and offers no button", () => {
    renderScenario("unverified");

    expect(
      screen.getByText("Your organizer account is waiting for verification"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    [
      "not_started",
      "Connect a Stripe account to get paid",
      "Connect with Stripe",
    ],
    [
      "not_ready",
      "Finish setting up your Stripe account",
      "Continue setup on Stripe",
    ],
    ["verifying", "Stripe is checking your details", "Refresh status"],
    ["restricted", "Stripe needs something from you", "Fix on Stripe"],
    ["active", "Your Stripe account is ready", "Open Stripe dashboard"],
  ] as const)("state %s says '%s' and offers '%s'", (key, headline, button) => {
    renderScenario(key);

    expect(screen.getByText(headline)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: button })).toBeInTheDocument();
  });

  it("says a disconnected account is disconnected and offers to connect again, with no disconnect", () => {
    renderScenario("closed");

    expect(screen.getByText("Stripe disconnected")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Connect Stripe again/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Disconnect Stripe" }),
    ).not.toBeInTheDocument();
  });

  it("explains how the organizer gets paid", () => {
    renderScenario("active");

    expect(screen.getByText("How you get paid")).toBeInTheDocument();
    expect(screen.queryByText("Your paid events")).not.toBeInTheDocument();
  });

  it("asks for confirmation before disconnecting, and the confirm needs the tick", async () => {
    const onAction = jest.fn();
    const user = userEvent.setup();
    renderScenario("active", { onAction });

    await user.click(screen.getByRole("button", { name: "Disconnect Stripe" }));
    const dialog = screen.getByRole("dialog");
    const confirm = within(dialog).getByRole("button", {
      name: "Disconnect Stripe",
    });
    expect(confirm).toBeDisabled();

    await user.click(
      within(dialog).getByLabelText("I understand and want to disconnect."),
    );
    await user.click(confirm);

    expect(onAction).toHaveBeenCalledWith("disconnect");
  });

  it("warns that replacing closes the old account for good, and needs the tick", async () => {
    const onAction = jest.fn();
    const user = userEvent.setup();
    renderScenario("active", { onAction });

    await user.click(screen.getByRole("button", { name: "Replace account" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/closed for good/);
    const confirm = within(dialog).getByRole("button", {
      name: "Close it and set up a new one",
    });
    expect(confirm).toBeDisabled();

    await user.click(
      within(dialog).getByLabelText(
        "I understand the old account will be closed for good.",
      ),
    );
    await user.click(confirm);

    expect(onAction).toHaveBeenCalledWith("replace");
  });

  it("lets a disconnected organizer replace the account but not disconnect it again", () => {
    renderScenario("closed");

    expect(
      screen.getByRole("button", { name: "Replace account" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Disconnect Stripe" }),
    ).not.toBeInTheDocument();
  });

  it("offers neither replace nor disconnect before an account exists", () => {
    renderScenario("not_started");

    expect(
      screen.queryByRole("button", { name: "Replace account" }),
    ).not.toBeInTheDocument();
  });

  it("offers no disconnect before an account exists", () => {
    renderScenario("not_started");

    expect(
      screen.queryByRole("button", { name: "Disconnect Stripe" }),
    ).not.toBeInTheDocument();
  });

  it("explains why a restricted account is blocked in words, never the raw Stripe code", () => {
    renderScenario("restricted");

    expect(screen.getByRole("alert")).toHaveTextContent(/missing information/);
    expect(screen.queryByText(/requirements_past_due/)).not.toBeInTheDocument();
  });

  it("lists what Stripe has on file, with a masked account id", () => {
    renderScenario("active");

    expect(screen.getByText("acct_1Q•••8Hx2")).toBeInTheDocument();
    expect(screen.getAllByText("Yes")).toHaveLength(3);
  });

  it("shows 'Not connected yet' and three Nos before the organizer starts", () => {
    renderScenario("not_started");

    expect(screen.getByText("Not connected yet")).toBeInTheDocument();
    expect(screen.getAllByText("No")).toHaveLength(3);
  });

  it("reports the pressed action to the container", async () => {
    const onAction = jest.fn();
    const user = userEvent.setup();
    renderScenario("not_started", { onAction });

    await user.click(
      screen.getByRole("button", { name: "Connect with Stripe" }),
    );

    expect(onAction).toHaveBeenCalledWith("connect");
  });

  it("switches every action button off when the actions are disabled, except the one that only opens the confirmation", () => {
    renderScenario("active", { actionsDisabled: true });

    for (const button of screen.getAllByRole("button")) {
      if (
        button.textContent === "Disconnect Stripe" ||
        button.textContent === "Replace account"
      ) {
        continue;
      }
      expect(button).toBeDisabled();
    }
  });

  it("disables the other buttons while one action runs, so nothing can be double-sent", () => {
    renderScenario("restricted", { pendingAction: "fix" });

    expect(
      screen.getByRole("button", { name: /Fix on Stripe/ }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Refresh status/ }),
    ).toBeDisabled();
  });
});
