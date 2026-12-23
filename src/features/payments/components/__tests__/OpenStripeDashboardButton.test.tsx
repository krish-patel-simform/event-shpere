/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentApiService } from "../../api/payment-api.service";
import { goToStripe, openStripeTab } from "../../utils/go-to-stripe";
import { OpenStripeDashboardButton } from "../OpenStripeDashboardButton";

jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: { createPayoutDashboardLink: jest.fn() },
}));
jest.mock("../../utils/go-to-stripe", () => ({
  goToStripe: jest.fn(),
  openStripeTab: jest.fn(),
}));

const api = jest.mocked(paymentApiService);
const go = jest.mocked(goToStripe);
const openTab = jest.mocked(openStripeTab);

const dashboardUrl = "https://connect.stripe.com/express/abc";

function renderButton() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <OpenStripeDashboardButton />
    </QueryClientProvider>,
  );
}

const button = () =>
  screen.getByRole("button", { name: /Open Stripe dashboard/ });

beforeEach(() => jest.resetAllMocks());

// The same API and the same new-tab behaviour as the Payout account page (OrganizerPayout.test).
describe("OpenStripeDashboardButton", () => {
  it("is switched on, and asks the payout dashboard API for the link", async () => {
    const tab = { show: jest.fn().mockReturnValue(true), close: jest.fn() };
    openTab.mockReturnValue(tab);
    api.createPayoutDashboardLink.mockResolvedValue({ url: dashboardUrl });
    renderButton();
    expect(button()).toBeEnabled();

    await userEvent.click(button());

    await waitFor(() => expect(tab.show).toHaveBeenCalledWith(dashboardUrl));
    expect(api.createPayoutDashboardLink).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    expect(button()).toBeEnabled();
  });

  it("opens the tab from the click, before the answer arrives", async () => {
    const tab = { show: jest.fn().mockReturnValue(true), close: jest.fn() };
    openTab.mockReturnValue(tab);
    // Never answers: the tab must already be open.
    api.createPayoutDashboardLink.mockReturnValue(new Promise(() => undefined));
    renderButton();

    await userEvent.click(button());

    expect(openTab).toHaveBeenCalledTimes(1);
    expect(tab.show).not.toHaveBeenCalled();
    expect(button()).toBeDisabled();
  });

  it("closes the blank tab and says why when setup is not finished", async () => {
    const tab = { show: jest.fn(), close: jest.fn() };
    openTab.mockReturnValue(tab);
    api.createPayoutDashboardLink.mockRejectedValue(
      new ApiError(409, "ONBOARDING_INCOMPLETE", "x"),
    );
    renderButton();

    await userEvent.click(button());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Finish setting up your Stripe account first",
    );
    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(tab.show).not.toHaveBeenCalled();
  });

  it("says so when the link is not a safe https URL", async () => {
    const tab = { show: jest.fn().mockReturnValue(false), close: jest.fn() };
    openTab.mockReturnValue(tab);
    api.createPayoutDashboardLink.mockResolvedValue({
      url: "http://evil.test",
    });
    renderButton();

    await userEvent.click(button());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not open Stripe",
    );
  });

  it("falls back to this tab when the browser blocks the new one", async () => {
    openTab.mockReturnValue(null);
    api.createPayoutDashboardLink.mockResolvedValue({ url: dashboardUrl });
    renderButton();

    await userEvent.click(button());

    await waitFor(() => expect(go).toHaveBeenCalledWith(dashboardUrl));
  });

  it("clears an old message when it is clicked again", async () => {
    const tab = { show: jest.fn().mockReturnValue(true), close: jest.fn() };
    openTab.mockReturnValue(tab);
    api.createPayoutDashboardLink
      .mockRejectedValueOnce(new ApiError(503, "STRIPE_UNAVAILABLE", "x"))
      .mockResolvedValueOnce({ url: dashboardUrl });
    renderButton();

    await userEvent.click(button());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Stripe is not available right now",
    );

    await userEvent.click(button());
    await waitFor(() => expect(tab.show).toHaveBeenCalledWith(dashboardUrl));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
