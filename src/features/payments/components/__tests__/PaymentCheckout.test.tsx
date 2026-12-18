/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentApiService } from "../../api/payment-api.service";
import type {
  PaymentIntentDto,
  PaymentStatusDto,
} from "../../schemas/payment-checkout.schemas";
import type { SavedCardDto } from "../../schemas/payment-method.schema";
import { SLOW_AFTER_MS } from "../../utils/confirmation-polling";
import { PaymentCheckout } from "../PaymentCheckout";

jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: {
    getMyPayment: jest.fn(),
    createPaymentIntent: jest.fn(),
    syncMyPayment: jest.fn(),
    listSavedCards: jest.fn(),
  },
}));
const api = jest.mocked(paymentApiService);

// Stripe's iframe cannot run in jsdom: stand-ins with the same names.
const confirmCardPayment = jest.fn();
const confirmPayment = jest.fn();
jest.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => ({ confirmCardPayment, confirmPayment }),
  useElements: () => ({ stand: "in" }),
}));
jest.mock("../../utils/stripe-js", () => ({
  getStripe: () => Promise.resolve(null),
}));
jest.mock("@/src/features/auth", () => ({
  useMe: () => ({
    data: {
      firstName: "Rahul",
      lastName: "Sharma",
      email: "rahul.sharma@example.com",
    },
  }),
}));
// What the address says when a bank's full-page 3-D Secure sends the buyer back.
let mockSearch = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  usePathname: () => "/events/devfest/checkout/pay-1",
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

const PAYMENT_ID = "00000000-0000-4000-8000-0000000000b1";
const SECRET = "pi_3Abc_secret_xyz";

const status = (over: Partial<PaymentStatusDto> = {}): PaymentStatusDto => ({
  id: PAYMENT_ID,
  itemAmount: 150000,
  platformFeeAmount: 5000,
  totalAmount: 155000,
  currency: "USD",
  status: "pending",
  expired: false,
  expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  failureMessage: null,
  registrationStatus: "pending_payment",
  refundedAmount: 0,
  kind: "event_ticket",
  event: {
    id: "00000000-0000-4000-8000-0000000000e1",
    slug: "devfest",
    title: "DevFest Gujarat 2027",
  },
  session: null,
  ...over,
});
const paid = () =>
  status({ status: "succeeded", registrationStatus: "registered" });

const intent = (): PaymentIntentDto => ({
  paymentId: PAYMENT_ID,
  clientSecret: SECRET,
  itemAmount: 150000,
  platformFeeAmount: 5000,
  totalAmount: 155000,
  currency: "USD",
  expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
});

const visa: SavedCardDto = {
  id: "pm_visa",
  brand: "visa",
  last4: "4242",
  expMonth: 12,
  expYear: 2099,
};

function renderCheckout() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = jest.spyOn(queryClient, "invalidateQueries");
  render(
    <QueryClientProvider client={queryClient}>
      <PaymentCheckout
        paymentId={PAYMENT_ID}
        myTicketsHref="/my-tickets"
        eventsHref="/events"
      />
    </QueryClientProvider>,
  );
  return { invalidate };
}

const payButton = () => screen.getByRole("button", { name: /^Pay / });
const openForm = () =>
  screen.findByRole("heading", { name: "Complete your registration" });

beforeEach(() => {
  jest.resetAllMocks();
  mockSearch = "";
  api.getMyPayment.mockImplementation(async () => status());
  api.createPaymentIntent.mockImplementation(async () => intent());
  // "Ask Stripe" finds nothing new unless a test says Stripe has the payment as succeeded.
  api.syncMyPayment.mockImplementation(async () => status());
  api.listSavedCards.mockResolvedValue([visa]);
});

describe("PaymentCheckout: opening the page", () => {
  it("shows a skeleton while the payment loads", () => {
    api.getMyPayment.mockReturnValue(new Promise(() => undefined));
    renderCheckout();

    expect(
      screen.getByRole("status", { name: "Loading your checkout" }),
    ).toBeInTheDocument();
  });

  it("reads the payment by the id in the address and shows the form with the buyer's cards and name", async () => {
    renderCheckout();

    await openForm();
    expect(api.getMyPayment).toHaveBeenCalledWith(PAYMENT_ID);
    expect(api.createPaymentIntent).toHaveBeenCalledWith(PAYMENT_ID);
    expect(
      screen.getByRole("radio", { name: /Visa card ending in 4242/ }),
    ).toBeChecked();
    expect(screen.getByText("Rahul Sharma")).toBeInTheDocument();
    expect(screen.getByText("rahul.sharma@example.com")).toBeInTheDocument();
    expect(payButton()).toHaveTextContent("Pay $1,550");
  });

  it("says the payment cannot be found for a 404, with a way back to My tickets", async () => {
    api.getMyPayment.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "Payment not found"),
    );
    renderCheckout();

    expect(
      await screen.findByText("We could not find this payment"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to My tickets" }),
    ).toHaveAttribute("href", "/my-tickets");
    expect(api.createPaymentIntent).not.toHaveBeenCalled();
  });

  it("offers to try again when the payment cannot be loaded for another reason", async () => {
    const user = userEvent.setup();
    api.getMyPayment.mockRejectedValueOnce(
      new ApiError(500, "SERVER", "Server error"),
    );
    renderCheckout();

    await screen.findByText("We could not load your payment");
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await openForm();
    expect(api.getMyPayment).toHaveBeenCalledTimes(2);
  });

  it("still opens, on a new card, when the saved cards cannot be loaded", async () => {
    api.listSavedCards.mockRejectedValue(
      new ApiError(500, "SERVER", "Server error"),
    );
    renderCheckout();

    await openForm();
    expect(
      screen.getByText("We could not load your saved cards"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Pay with a new card/ }),
    ).toBeChecked();
    expect(screen.getByTestId("payment-element")).toBeInTheDocument();
  });

  it("does not ask Stripe for a key when the payment is already over", async () => {
    api.getMyPayment.mockResolvedValue(paid());
    renderCheckout();

    expect(
      await screen.findByRole("heading", { name: "You are registered" }),
    ).toBeInTheDocument();
    expect(api.createPaymentIntent).not.toHaveBeenCalled();
    expect(api.listSavedCards).toHaveBeenCalled();
  });

  it("shows 'Your seat hold ended' for an expired payment Stripe has no money for, and no key is asked", async () => {
    api.getMyPayment.mockResolvedValue(status({ expired: true }));
    // Stripe has nothing: asking changes nothing, the payment is still the ended one.
    api.syncMyPayment.mockResolvedValue(status({ expired: true }));
    renderCheckout();

    expect(
      await screen.findByRole("heading", { name: "Your seat hold ended" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Register again" }),
    ).toHaveAttribute("href", "/events/devfest");
    expect(api.createPaymentIntent).not.toHaveBeenCalled();
  });
});

describe("PaymentCheckout: opening a payment that looks ended (the webhook may have been lost)", () => {
  const ended = () => status({ expired: true });

  it("asks Stripe once before saying 'nothing was charged', and shows a checking screen meanwhile", async () => {
    let answer!: (value: ReturnType<typeof ended>) => void;
    api.getMyPayment.mockResolvedValue(ended());
    api.syncMyPayment.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderCheckout();

    expect(
      await screen.findByText("Checking whether your payment went through…"),
    ).toBeInTheDocument();
    // The sentence that would be a lie for a buyer whose money was taken is not on screen.
    expect(screen.queryByText(/Nothing was charged/)).not.toBeInTheDocument();
    expect(api.syncMyPayment).toHaveBeenCalledTimes(1);
    expect(api.syncMyPayment).toHaveBeenCalledWith(PAYMENT_ID);

    await act(async () => answer(ended()));
    expect(
      await screen.findByRole("heading", { name: "Your seat hold ended" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Nothing was charged/)).toBeInTheDocument();
    expect(api.syncMyPayment).toHaveBeenCalledTimes(1);
  });

  it("shows 'You are registered' when Stripe says the payment went through after all, never 'nothing was charged'", async () => {
    api.getMyPayment.mockResolvedValue(ended());
    api.syncMyPayment.mockResolvedValue(paid());
    const { invalidate } = renderCheckout();

    expect(
      await screen.findByRole("heading", { name: "You are registered" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was charged/)).not.toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations"] });
  });

  it("tells a buyer whose paid seat was lost that the money is coming back", async () => {
    api.getMyPayment.mockResolvedValue(ended());
    api.syncMyPayment.mockResolvedValue(
      status({ status: "succeeded", registrationStatus: "cancelled" }),
    );
    renderCheckout();

    expect(
      await screen.findByRole("heading", {
        name: "We could not keep your seat",
      }),
    ).toBeInTheDocument();
  });

  it("still says the hold ended when asking Stripe fails: it never hangs on the checking screen", async () => {
    api.getMyPayment.mockResolvedValue(ended());
    api.syncMyPayment.mockRejectedValue(
      new ApiError(503, "PAYMENT_SYNC_FAILED", "Try again"),
    );
    renderCheckout();

    expect(
      await screen.findByRole("heading", { name: "Your seat hold ended" }),
    ).toBeInTheDocument();
  });

  it("also asks for a payment the sweep already cancelled: money may have arrived late on it", async () => {
    api.getMyPayment.mockResolvedValue(status({ status: "cancelled" }));
    api.syncMyPayment.mockResolvedValue(status({ status: "cancelled" }));
    renderCheckout();

    await screen.findByRole("heading", { name: "Your seat hold ended" });

    expect(api.syncMyPayment).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a payment that can still be paid", () => status()],
    ["a payment that is already paid", () => paid()],
  ])("does not ask Stripe for %s", async (_name, make) => {
    api.getMyPayment.mockResolvedValue(make());
    renderCheckout();

    await screen.findByRole("heading", {
      name: /Complete your registration|You are registered/,
    });

    expect(api.syncMyPayment).not.toHaveBeenCalled();
  });
});

describe("PaymentCheckout: the key cannot be had", () => {
  it("says why and offers to try again when Stripe is down", async () => {
    const user = userEvent.setup();
    api.createPaymentIntent.mockRejectedValueOnce(
      new ApiError(
        503,
        "PAYMENT_PROVIDER_UNAVAILABLE",
        "Payments are unavailable",
      ),
    );
    renderCheckout();

    expect(
      await screen.findByText("We could not start your payment"),
    ).toBeInTheDocument();
    expect(screen.getByText("Payments are unavailable")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await openForm();
    expect(api.createPaymentIntent).toHaveBeenCalledTimes(2);
  });

  it("reads the payment again when the server says the hold has ended, and shows how it really stands", async () => {
    api.createPaymentIntent.mockRejectedValue(
      new ApiError(409, "HOLD_EXPIRED", "Your seat is no longer held"),
    );
    api.getMyPayment
      .mockResolvedValueOnce(status())
      .mockResolvedValue(status({ expired: true }));
    // Asked once before "nothing was charged": Stripe has nothing for it.
    api.syncMyPayment.mockResolvedValue(status({ expired: true }));
    renderCheckout();

    expect(
      await screen.findByRole("heading", { name: "Your seat hold ended" }),
    ).toBeInTheDocument();
    expect(api.getMyPayment).toHaveBeenCalledTimes(2);
  });
});

describe("PaymentCheckout: paying", () => {
  it("pays with the chosen saved card using this payment's key, then waits (never says paid at once)", async () => {
    const user = userEvent.setup();
    confirmCardPayment.mockResolvedValue({
      paymentIntent: { status: "succeeded" },
    });
    renderCheckout();
    await openForm();

    await user.click(payButton());

    expect(confirmCardPayment).toHaveBeenCalledWith(SECRET, {
      payment_method: "pm_visa",
    });
    expect(
      await screen.findByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "You are registered" }),
    ).not.toBeInTheDocument();
  });

  it("pays with a new card through the card form, without leaving the page, and not saving it", async () => {
    const user = userEvent.setup();
    confirmPayment.mockResolvedValue({
      paymentIntent: { status: "succeeded" },
    });
    renderCheckout();
    await openForm();

    await user.click(
      screen.getByRole("radio", { name: /Pay with a new card/ }),
    );
    expect(screen.getByTestId("payment-element")).toBeInTheDocument();
    await user.click(payButton());

    expect(confirmPayment).toHaveBeenCalledTimes(1);
    const call = confirmPayment.mock.calls[0][0];
    expect(call.redirect).toBe("if_required");
    expect(call.confirmParams.return_url).toMatch(
      /\/events\/devfest\/checkout\/pay-1$/,
    );
    expect(call.confirmParams.setup_future_usage).toBeUndefined();
    expect(confirmCardPayment).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
  });

  it("shows the bank's refusal, keeps the form and lets the buyer try again with the same key", async () => {
    const user = userEvent.setup();
    confirmCardPayment
      .mockResolvedValueOnce({
        error: {
          type: "card_error",
          message: "Your card has insufficient funds.",
        },
      })
      .mockResolvedValueOnce({ paymentIntent: { status: "succeeded" } });
    renderCheckout();
    await openForm();

    await user.click(payButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your card has insufficient funds.");
    expect(payButton()).toBeEnabled();

    await user.click(payButton());
    expect(confirmCardPayment).toHaveBeenCalledTimes(2);
    expect(confirmCardPayment).toHaveBeenLastCalledWith(SECRET, {
      payment_method: "pm_visa",
    });
    expect(api.createPaymentIntent).toHaveBeenCalledTimes(1);
  });

  it("says it cannot tell, and lets the buyer look again, when Stripe.js throws instead of answering", async () => {
    const user = userEvent.setup();
    confirmCardPayment.mockRejectedValue(new Error("Stripe.js broke"));
    renderCheckout();
    await openForm();

    await user.click(payButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We could not check your payment");
    expect(alert).not.toHaveTextContent("You have not been charged");
    // Nothing of Stripe's own text reaches the buyer, and the form is usable again.
    expect(screen.queryByText(/Stripe.js broke/)).not.toBeInTheDocument();
    expect(payButton()).toBeEnabled();
  });

  it("does not call a broken Stripe call a failure: it says it cannot tell", async () => {
    const user = userEvent.setup();
    confirmCardPayment.mockResolvedValue({
      error: { type: "api_connection_error", message: "Network down" },
    });
    renderCheckout();
    await openForm();

    await user.click(payButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We could not check your payment");
    expect(alert).not.toHaveTextContent("You have not been charged");
  });
});

describe("PaymentCheckout: waiting for the webhook", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("reads the payment again until the webhook has confirmed it, then says 'You are registered' and refreshes My tickets and the event page", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    confirmCardPayment.mockResolvedValue({
      paymentIntent: { status: "succeeded" },
    });
    // The webhook arrives some time after Stripe took the card.
    let webhookArrived = false;
    api.getMyPayment.mockImplementation(async () =>
      webhookArrived ? paid() : status(),
    );
    const { invalidate } = renderCheckout();
    await openForm();

    await user.click(payButton());
    await screen.findByRole("heading", { name: "We received your payment" });
    expect(invalidate).not.toHaveBeenCalled();
    webhookArrived = true;

    // Found by the page's own polling: the fake clock is moved along while it waits.
    expect(
      await screen.findByRole(
        "heading",
        { name: "You are registered" },
        { timeout: 10_000 },
      ),
    ).toBeInTheDocument();
    // The page of THIS ticket (the event's id under My tickets), not the list.
    expect(screen.getByRole("link", { name: "View ticket" })).toHaveAttribute(
      "href",
      "/my-tickets/00000000-0000-4000-8000-0000000000e1",
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations"] });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["events", "public", "detail"],
    });
  });

  describe("when the webhook does not come (ask Stripe)", () => {
    /** The buyer has paid, the webhook never arrives, and the wait turns slow. */
    async function waitUntilSlow() {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      confirmCardPayment.mockResolvedValue({
        paymentIntent: { status: "succeeded" },
      });
      const view = renderCheckout();
      await openForm();
      await user.click(payButton());
      await screen.findByRole("heading", { name: "We received your payment" });
      return { user, ...view };
    }
    const passSlowMark = () =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(SLOW_AFTER_MS + 100);
      });

    it("does not ask Stripe while the webhook can still be on its way", async () => {
      await waitUntilSlow();

      await act(async () => {
        await jest.advanceTimersByTimeAsync(SLOW_AFTER_MS - 5000);
      });

      expect(api.syncMyPayment).not.toHaveBeenCalled();
      expect(
        screen.queryByText(/taking longer than usual/),
      ).not.toBeInTheDocument();
    });

    it("asks Stripe on its own once the wait turns slow, for THIS payment, once", async () => {
      await waitUntilSlow();

      await passSlowMark();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(20_000);
      });

      expect(screen.getByText(/taking longer than usual/)).toBeInTheDocument();
      expect(api.syncMyPayment).toHaveBeenCalledTimes(1);
      expect(api.syncMyPayment).toHaveBeenCalledWith(PAYMENT_ID);
    });

    it("moves on to 'You are registered' when Stripe says the payment succeeded, with no webhook", async () => {
      const { invalidate } = await waitUntilSlow();
      api.syncMyPayment.mockResolvedValue(paid());
      // The page's own polling would still say pending: only the sync knows.
      api.getMyPayment.mockImplementation(async () => status());

      await passSlowMark();

      expect(
        await screen.findByRole("heading", { name: "You are registered" }),
      ).toBeInTheDocument();
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations"] });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["events", "public", "detail"],
      });
    });

    it("shows the refund notice when Stripe's payment found no seat left for it", async () => {
      await waitUntilSlow();
      api.syncMyPayment.mockResolvedValue(
        status({ status: "succeeded", registrationStatus: "cancelled" }),
      );

      await passSlowMark();

      expect(
        await screen.findByRole("heading", {
          name: "We could not keep your seat",
        }),
      ).toBeInTheDocument();
    });

    it("stays quiet when asking Stripe fails: the wait screen and 'Check again' remain", async () => {
      await waitUntilSlow();
      api.syncMyPayment.mockRejectedValue(
        new ApiError(503, "PAYMENT_SYNC_FAILED", "Try again"),
      );

      await passSlowMark();

      expect(screen.getByText(/taking longer than usual/)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
    });

    it("'Check again' asks Stripe right away and shows it is checking while it waits", async () => {
      const { user } = await waitUntilSlow();
      await passSlowMark();
      let finish!: (value: ReturnType<typeof paid>) => void;
      api.syncMyPayment.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      const before = api.syncMyPayment.mock.calls.length;

      await user.click(screen.getByRole("button", { name: "Check again" }));

      expect(api.syncMyPayment.mock.calls.length).toBe(before + 1);
      const checking = screen.getByRole("button", {
        name: "Checking with Stripe…",
      });
      expect(checking).toBeDisabled();

      await act(async () => finish(paid()));
      expect(
        await screen.findByRole("heading", { name: "You are registered" }),
      ).toBeInTheDocument();
    });

    it("'Check again' falls back to reading our own copy when asking Stripe fails", async () => {
      const { user } = await waitUntilSlow();
      await passSlowMark();
      api.syncMyPayment.mockRejectedValue(
        new ApiError(503, "PAYMENT_SYNC_FAILED", "Try again"),
      );
      const before = api.getMyPayment.mock.calls.length;
      api.getMyPayment.mockResolvedValue(paid());

      await user.click(screen.getByRole("button", { name: "Check again" }));

      expect(
        await screen.findByRole("heading", { name: "You are registered" }),
      ).toBeInTheDocument();
      expect(api.getMyPayment.mock.calls.length).toBeGreaterThan(before);
    });

    it("asks Stripe again for a NEW wait, but never twice for the same one", async () => {
      const { user } = await waitUntilSlow();
      await passSlowMark();
      const afterFirst = api.syncMyPayment.mock.calls.length;
      expect(afterFirst).toBe(1);

      await user.click(screen.getByRole("button", { name: "Check again" }));
      const afterClick = api.syncMyPayment.mock.calls.length;
      expect(afterClick).toBe(2);

      // The click starts a new wait; once it turns slow it may ask once more, and only once.
      await passSlowMark();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
      expect(api.syncMyPayment.mock.calls.length).toBe(3);
    });
  });

  it("tells the buyer the money is coming back when it arrived after the seat was lost", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    confirmCardPayment.mockResolvedValue({
      paymentIntent: { status: "succeeded" },
    });
    let webhookArrived = false;
    api.getMyPayment.mockImplementation(async () =>
      webhookArrived
        ? status({ status: "succeeded", registrationStatus: "cancelled" })
        : status(),
    );
    renderCheckout();
    await openForm();

    await user.click(payButton());
    await screen.findByRole("heading", { name: "We received your payment" });
    webhookArrived = true;

    expect(
      await screen.findByRole(
        "heading",
        { name: "We could not keep your seat" },
        { timeout: 10_000 },
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("You are registered")).not.toBeInTheDocument();
  });
});

describe("PaymentCheckout: back from a bank's full-page check", () => {
  const back = (redirectStatus: string) =>
    new URLSearchParams({
      payment_intent: "pi_3Abc123Def456",
      payment_intent_client_secret: "pi_3Abc123Def456_secret_xyz",
      redirect_status: redirectStatus,
    }).toString();

  it("goes straight to waiting when Stripe accepted the payment, with no form and no new key", async () => {
    mockSearch = back("succeeded");
    renderCheckout();

    expect(
      await screen.findByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Pay / }),
    ).not.toBeInTheDocument();
    expect(api.createPaymentIntent).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith("/events/devfest/checkout/pay-1");
  });

  it("shows 'You are registered' once the webhook has confirmed, even when the address said succeeded first", async () => {
    mockSearch = back("succeeded");
    api.getMyPayment.mockResolvedValue(paid());
    renderCheckout();

    expect(
      await screen.findByRole("heading", { name: "You are registered" }),
    ).toBeInTheDocument();
  });

  it("reopens the form with a message when the bank said no", async () => {
    mockSearch = back("failed");
    renderCheckout();

    await openForm();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your bank did not approve this payment.",
    );
    expect(payButton()).toBeEnabled();
    expect(mockReplace).toHaveBeenCalledWith("/events/devfest/checkout/pay-1");
  });

  it("does not believe the address about money: a forged 'succeeded' on a pending payment only shows waiting", async () => {
    mockSearch = back("succeeded");
    renderCheckout();

    await screen.findByRole("heading", { name: "We received your payment" });
    expect(
      screen.queryByRole("heading", { name: "You are registered" }),
    ).not.toBeInTheDocument();
  });
});

describe("PaymentCheckout: the hold runs out while money may be on its way", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const endingIn = (seconds: number) =>
    new Date(Date.now() + seconds * 1000).toISOString();

  it("keeps 'We received your payment' when the hold ends while the page waits for the webhook, never 'nothing was charged'", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    confirmCardPayment.mockResolvedValue({
      paymentIntent: { status: "succeeded" },
    });
    api.getMyPayment.mockImplementation(async () =>
      status({ expiresAt: endingIn(3) }),
    );
    renderCheckout();
    await openForm();
    await user.click(payButton());
    await screen.findByRole("heading", { name: "We received your payment" });

    // The hold runs out, and the server's copy now says so, but the webhook has not come yet.
    api.getMyPayment.mockImplementation(async () => status({ expired: true }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000);
    });

    expect(
      screen.getByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was charged/)).not.toBeInTheDocument();
    // This page paid: it has no reason to ask Stripe whether it did.
    expect(api.syncMyPayment).not.toHaveBeenCalled();

    // Then the webhook comes: the ticket.
    api.getMyPayment.mockImplementation(async () => paid());
    expect(
      await screen.findByRole(
        "heading",
        { name: "You are registered" },
        { timeout: 10_000 },
      ),
    ).toBeInTheDocument();
  });

  it("keeps 'Processing payment…' when the hold ends while a card payment is still in flight, then waits for the webhook", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    let finish!: (value: { paymentIntent: { status: string } }) => void;
    confirmCardPayment.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    api.getMyPayment.mockImplementation(async () =>
      status({ expiresAt: endingIn(3) }),
    );
    renderCheckout();
    await openForm();
    await user.click(payButton());
    expect(
      screen.getByRole("button", { name: "Processing payment…" }),
    ).toBeDisabled();

    // A 3-D Secure step that outlasts the hold: the server's copy now says it ended.
    api.getMyPayment.mockImplementation(async () => status({ expired: true }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000);
    });

    expect(
      screen.getByRole("button", { name: "Processing payment…" }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("heading", { name: "Your seat hold ended" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Nothing was charged/)).not.toBeInTheDocument();
    expect(api.syncMyPayment).not.toHaveBeenCalled();

    // The buyer finishes the bank's step: Stripe took the card.
    await act(async () => finish({ paymentIntent: { status: "succeeded" } }));
    expect(
      await screen.findByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was charged/)).not.toBeInTheDocument();
  });

  it("does say the hold ended when the card was refused after the hold had already run out", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    let finish!: (value: unknown) => void;
    confirmCardPayment.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    api.getMyPayment.mockImplementation(async () =>
      status({ expiresAt: endingIn(3) }),
    );
    api.syncMyPayment.mockImplementation(async () => status({ expired: true }));
    renderCheckout();
    await openForm();
    await user.click(payButton());
    api.getMyPayment.mockImplementation(async () => status({ expired: true }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000);
    });

    await act(async () =>
      finish({
        error: { type: "card_error", message: "Your card was declined." },
      }),
    );

    expect(
      await screen.findByRole("heading", { name: "Your seat hold ended" }),
    ).toBeInTheDocument();
  });

  it("stops counting the page as 'paying' when Stripe.js throws, so the ended hold can show and the buyer is told we cannot tell", async () => {
    // A THROWN confirmCardPayment (not a returned error): `StripeCheckout` must still clear the
    // "paying" flag in its `finally`. If it did not, the page would think money is in flight for
    // good and never show that the hold ended.
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    let fail!: (error: Error) => void;
    confirmCardPayment.mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    api.getMyPayment.mockImplementation(async () =>
      status({ expiresAt: endingIn(3) }),
    );
    api.syncMyPayment.mockImplementation(async () => status({ expired: true }));
    renderCheckout();
    await openForm();
    await user.click(payButton());
    expect(
      screen.getByRole("button", { name: "Processing payment…" }),
    ).toBeDisabled();

    // The hold runs out while the call is still open, then the call breaks.
    api.getMyPayment.mockImplementation(async () => status({ expired: true }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000);
    });
    await act(async () => fail(new Error("Stripe.js broke")));

    expect(
      await screen.findByRole("heading", { name: "Your seat hold ended" }),
    ).toBeInTheDocument();
    // The page is no longer "paying", so before saying "nothing was charged" it asks Stripe once
    // (the buyer may have paid, since the call broke). A page stuck on "paying" never asks.
    expect(api.syncMyPayment).toHaveBeenCalledTimes(1);
  });
});

describe("PaymentCheckout: when the countdown reaches 0", () => {
  it("reads the payment again so the server decides, and shows what it says", async () => {
    jest.useFakeTimers();
    try {
      api.getMyPayment.mockImplementation(async () =>
        status({ expiresAt: new Date(Date.now() + 3000).toISOString() }),
      );
      renderCheckout();
      await screen.findByRole("heading", {
        name: "Complete your registration",
      });
      const before = api.getMyPayment.mock.calls.length;
      api.getMyPayment.mockImplementation(async () =>
        status({ expired: true }),
      );
      api.syncMyPayment.mockImplementation(async () =>
        status({ expired: true }),
      );

      await act(async () => {
        await jest.advanceTimersByTimeAsync(4000);
      });

      expect(api.getMyPayment.mock.calls.length).toBeGreaterThan(before);
      await waitFor(() =>
        expect(
          screen.getByRole("heading", { name: "Your seat hold ended" }),
        ).toBeInTheDocument(),
      );
    } finally {
      jest.useRealTimers();
    }
  });
});
