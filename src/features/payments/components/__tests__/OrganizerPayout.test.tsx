/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentApiService } from "../../api/payment-api.service";
import type { PayoutAccountDto } from "../../schemas/stripe-payout-account.schema";
import { goToStripe, openStripeTab } from "../../utils/go-to-stripe";
import { OrganizerPayout } from "../OrganizerPayout";

jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: {
    getCurrentPlatformFee: jest.fn(),
    getMyPayoutAccount: jest.fn(),
    startPayoutOnboarding: jest.fn(),
    syncMyPayoutAccount: jest.fn(),
    createPayoutDashboardLink: jest.fn(),
    disconnectMyPayoutAccount: jest.fn(),
    reconnectMyPayoutAccount: jest.fn(),
    replaceMyPayoutAccount: jest.fn(),
  },
}));
jest.mock("../../utils/go-to-stripe", () => ({
  goToStripe: jest.fn(),
  openStripeTab: jest.fn(),
}));

const replace = jest.fn();
let search = "";
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/organizer/payout",
  useSearchParams: () => new URLSearchParams(search),
}));

const api = jest.mocked(paymentApiService);
const go = jest.mocked(goToStripe);
const openTab = jest.mocked(openStripeTab);

const account = (over: Partial<PayoutAccountDto> = {}): PayoutAccountDto => ({
  organizerId: "11111111-1111-4111-8111-111111111111",
  stripeAccountId: "acct_1Q•••8Hx2",
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disabledReason: null,
  disconnectedAt: null,
  ...over,
});
const link = { url: "https://connect.stripe.com/setup/abc" };

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <OrganizerPayout />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  search = "";
  api.getCurrentPlatformFee.mockResolvedValue({
    currency: "INR",
    feeAmount: 5000,
    effectiveFrom: "2026-11-01T00:00:00.000Z",
  });
  // The real router.replace removes the parameter from the address; the fake does the same.
  replace.mockImplementation(() => {
    search = "";
  });
  go.mockReturnValue(true);
});

describe("OrganizerPayout: what it shows", () => {
  it("shows a skeleton while the account loads, then the not-connected state", async () => {
    api.getMyPayoutAccount.mockResolvedValue(null);
    renderPage();

    expect(screen.getByText("Loading your payout account")).toBeInTheDocument();
    expect(
      await screen.findByText("Connect a Stripe account to get paid"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Payout account" }),
    ).toBeInTheDocument();
  });

  it("shows the active state from the real account", async () => {
    api.getMyPayoutAccount.mockResolvedValue(account());
    renderPage();

    expect(
      await screen.findByText("Your Stripe account is ready"),
    ).toBeInTheDocument();
  });

  it("tells an unverified organizer to wait", async () => {
    api.getMyPayoutAccount.mockRejectedValue(
      new ApiError(403, "ORGANIZER_NOT_VERIFIED", "Not verified"),
    );
    renderPage();

    expect(
      await screen.findByText(
        "Your organizer account is waiting for verification",
      ),
    ).toBeInTheDocument();
  });

  it("shows an error with a way to try again, and loads again", async () => {
    api.getMyPayoutAccount.mockRejectedValueOnce(
      new ApiError(500, "INTERNAL", "boom"),
    );
    api.getMyPayoutAccount.mockResolvedValueOnce(null);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(
      await screen.findByText("Connect a Stripe account to get paid"),
    ).toBeInTheDocument();
    expect(api.getMyPayoutAccount).toHaveBeenCalledTimes(2);
  });
});

describe("OrganizerPayout: the buttons", () => {
  it("connect starts onboarding and sends the browser to Stripe", async () => {
    api.getMyPayoutAccount.mockResolvedValue(null);
    api.startPayoutOnboarding.mockResolvedValue(link);
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: /Connect with Stripe/ }),
    );

    await waitFor(() => expect(go).toHaveBeenCalledWith(link.url));
  });

  it("continue setup asks for a new link", async () => {
    api.getMyPayoutAccount.mockResolvedValue(
      account({ detailsSubmitted: false, transfersEnabled: false }),
    );
    api.startPayoutOnboarding.mockResolvedValue(link);
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: /Continue setup on Stripe/ }),
    );

    await waitFor(() => expect(go).toHaveBeenCalledWith(link.url));
  });

  it("connect on a disconnected account connects the same account again, with no new onboarding", async () => {
    api.getMyPayoutAccount.mockResolvedValue(
      account({ disconnectedAt: "2026-03-01T00:00:00.000Z" }),
    );
    api.reconnectMyPayoutAccount.mockResolvedValue(account());
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: /Connect Stripe again/ }),
    );

    expect(
      await screen.findByText("Your Stripe account is ready"),
    ).toBeInTheDocument();
    expect(api.startPayoutOnboarding).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });

  it("refresh reads Stripe and shows the new state", async () => {
    api.getMyPayoutAccount.mockResolvedValue(
      account({ transfersEnabled: false, payoutsEnabled: false }),
    );
    api.syncMyPayoutAccount.mockResolvedValue(account());
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: /Refresh status/ }),
    );

    expect(
      await screen.findByText("Your Stripe account is ready"),
    ).toBeInTheDocument();
  });

  describe("Open Stripe dashboard", () => {
    const dashboardUrl = "https://connect.stripe.com/express/abc";

    it("opens the tab from the click, then points it at the dashboard, and this page stays", async () => {
      const tab = { show: jest.fn().mockReturnValue(true), close: jest.fn() };
      openTab.mockReturnValue(tab);
      api.getMyPayoutAccount.mockResolvedValue(account());
      api.createPayoutDashboardLink.mockResolvedValue({ url: dashboardUrl });
      const user = userEvent.setup();
      renderPage();

      await user.click(
        await screen.findByRole("button", { name: /Open Stripe dashboard/ }),
      );

      await waitFor(() => expect(tab.show).toHaveBeenCalledWith(dashboardUrl));
      expect(go).not.toHaveBeenCalled();
      expect(
        screen.getByRole("button", { name: /Open Stripe dashboard/ }),
      ).toBeEnabled();
    });

    it("closes the blank tab when the dashboard is refused", async () => {
      const tab = { show: jest.fn(), close: jest.fn() };
      openTab.mockReturnValue(tab);
      api.getMyPayoutAccount.mockResolvedValue(account());
      api.createPayoutDashboardLink.mockRejectedValue(
        new ApiError(409, "ONBOARDING_INCOMPLETE", "x"),
      );
      const user = userEvent.setup();
      renderPage();

      await user.click(
        await screen.findByRole("button", { name: /Open Stripe dashboard/ }),
      );

      await waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
      expect(tab.show).not.toHaveBeenCalled();
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Finish setting up your Stripe account first",
      );
    });

    it("says so when the URL is refused", async () => {
      const tab = { show: jest.fn().mockReturnValue(false), close: jest.fn() };
      openTab.mockReturnValue(tab);
      api.getMyPayoutAccount.mockResolvedValue(account());
      api.createPayoutDashboardLink.mockResolvedValue({
        url: "http://evil.test",
      });
      const user = userEvent.setup();
      renderPage();

      await user.click(
        await screen.findByRole("button", { name: /Open Stripe dashboard/ }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "We could not open Stripe",
      );
    });

    it("falls back to this tab when the browser blocks the new one", async () => {
      openTab.mockReturnValue(null);
      api.getMyPayoutAccount.mockResolvedValue(account());
      api.createPayoutDashboardLink.mockResolvedValue({ url: dashboardUrl });
      const user = userEvent.setup();
      renderPage();

      await user.click(
        await screen.findByRole("button", { name: /Open Stripe dashboard/ }),
      );

      await waitFor(() => expect(go).toHaveBeenCalledWith(dashboardUrl));
    });
  });

  it("disconnects after the confirmation and shows the disconnected state", async () => {
    api.getMyPayoutAccount.mockResolvedValue(account());
    api.disconnectMyPayoutAccount.mockResolvedValue(
      account({ disconnectedAt: "2026-03-01T00:00:00.000Z" }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Disconnect Stripe" }),
    );
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByLabelText("I understand and want to disconnect."),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Disconnect Stripe" }),
    );

    expect(await screen.findByText("Stripe disconnected")).toBeInTheDocument();
  });

  it("replaces the account after the confirmation and goes to the new account's setup", async () => {
    api.getMyPayoutAccount.mockResolvedValue(account());
    api.replaceMyPayoutAccount.mockResolvedValue(link);
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Replace account" }),
    );
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByLabelText(
        "I understand the old account will be closed for good.",
      ),
    );
    await user.click(
      within(dialog).getByRole("button", {
        name: "Close it and set up a new one",
      }),
    );

    await waitFor(() => expect(go).toHaveBeenCalledWith(link.url));
  });
});

describe("OrganizerPayout: when something fails", () => {
  it("tells the organizer to wait when a buyer is paying, and keeps the account as it is", async () => {
    api.getMyPayoutAccount.mockResolvedValue(account());
    api.replaceMyPayoutAccount.mockRejectedValue(
      new ApiError(409, "PAYMENTS_IN_FLIGHT", "raw server text"),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Replace account" }),
    );
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByLabelText(
        "I understand the old account will be closed for good.",
      ),
    );
    await user.click(
      within(dialog).getByRole("button", {
        name: "Close it and set up a new one",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Someone is paying for one of your events right now",
    );
    expect(go).not.toHaveBeenCalled();
    expect(screen.queryByText(/raw server text/)).not.toBeInTheDocument();
  });

  it("says Stripe is unavailable, in our words, and lets the organizer try again", async () => {
    api.getMyPayoutAccount.mockResolvedValue(null);
    api.startPayoutOnboarding.mockRejectedValue(
      new ApiError(503, "STRIPE_UNAVAILABLE", "raw Stripe text"),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: /Connect with Stripe/ }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Stripe is not available right now",
    );
    expect(screen.queryByText(/raw Stripe text/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Connect with Stripe/ }),
    ).toBeEnabled();
  });

  it("explains an unfinished setup when the dashboard is refused", async () => {
    api.getMyPayoutAccount.mockResolvedValue(account());
    api.createPayoutDashboardLink.mockRejectedValue(
      new ApiError(409, "ONBOARDING_INCOMPLETE", "x"),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: /Open Stripe dashboard/ }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Finish setting up your Stripe account first",
    );
  });

  it("does not follow a URL that goToStripe refuses", async () => {
    api.getMyPayoutAccount.mockResolvedValue(null);
    api.startPayoutOnboarding.mockResolvedValue({ url: "http://evil.test" });
    go.mockReturnValue(false);
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: /Connect with Stripe/ }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not open Stripe",
    );
  });
});

describe("OrganizerPayout: coming back from Stripe", () => {
  it("syncs once on ?stripe=return and clears the parameter", async () => {
    search = "stripe=return";
    api.getMyPayoutAccount.mockResolvedValue(
      account({ detailsSubmitted: false, transfersEnabled: false }),
    );
    api.syncMyPayoutAccount.mockResolvedValue(account());
    renderPage();

    expect(
      await screen.findByText("Your Stripe account is ready"),
    ).toBeInTheDocument();
    expect(api.syncMyPayoutAccount).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/organizer/payout");
  });

  it("shows the skeleton, not the old state, while the return sync runs", async () => {
    search = "stripe=return";
    api.getMyPayoutAccount.mockResolvedValue(
      account({ detailsSubmitted: false, transfersEnabled: false }),
    );
    let finish: (value: PayoutAccountDto) => void = () => undefined;
    api.syncMyPayoutAccount.mockReturnValue(
      new Promise<PayoutAccountDto>((resolve) => {
        finish = resolve;
      }),
    );
    renderPage();

    // The saved account has loaded, yet the stale "Setup not finished" never shows.
    await waitFor(() => expect(api.getMyPayoutAccount).toHaveBeenCalled());
    expect(screen.getByText("Loading your payout account")).toBeInTheDocument();
    expect(
      screen.queryByText("Finish setting up your Stripe account"),
    ).not.toBeInTheDocument();

    finish(account());

    expect(
      await screen.findByText("Your Stripe account is ready"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Loading your payout account"),
    ).not.toBeInTheDocument();
  });

  it("shows the skeleton while Refresh status reads Stripe", async () => {
    api.getMyPayoutAccount.mockResolvedValue(
      account({ transfersEnabled: false, payoutsEnabled: false }),
    );
    let finish: (value: PayoutAccountDto) => void = () => undefined;
    api.syncMyPayoutAccount.mockReturnValue(
      new Promise<PayoutAccountDto>((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: /Refresh status/ }),
    );

    expect(
      await screen.findByText("Loading your payout account"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Stripe is checking your details"),
    ).not.toBeInTheDocument();

    finish(account());
    expect(
      await screen.findByText("Your Stripe account is ready"),
    ).toBeInTheDocument();
  });

  it("offers a new link on ?stripe=refresh and starts nothing by itself", async () => {
    search = "stripe=refresh";
    api.getMyPayoutAccount.mockResolvedValue(
      account({ detailsSubmitted: false, transfersEnabled: false }),
    );
    renderPage();

    expect(
      await screen.findByText("Your setup link expired"),
    ).toBeInTheDocument();
    expect(api.startPayoutOnboarding).not.toHaveBeenCalled();
    expect(api.syncMyPayoutAccount).not.toHaveBeenCalled();
  });

  it("does nothing special without the parameter", async () => {
    api.getMyPayoutAccount.mockResolvedValue(null);
    renderPage();

    await screen.findByText("Connect a Stripe account to get paid");
    expect(api.syncMyPayoutAccount).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
