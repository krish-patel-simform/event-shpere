/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PaymentStatusDto } from "../../schemas/payment-checkout.schemas";
import type { SavedCardDto } from "../../schemas/payment-method.schema";
import { Checkout, type PayOutcome } from "../Checkout";
import type { CheckoutMethod } from "../CheckoutMethods";

const EVENT_HREF = "/events/devfest-gujarat-2027";
const TICKETS_HREF = "/my-tickets";

const inSeconds = (seconds: number) =>
  new Date(Date.now() + seconds * 1000).toISOString();

const paymentOf = (over: Partial<PaymentStatusDto> = {}): PaymentStatusDto => ({
  id: "00000000-0000-4000-8000-0000000000b1",
  itemAmount: 150000,
  platformFeeAmount: 5000,
  totalAmount: 155000,
  currency: "USD",
  status: "pending",
  expired: false,
  expiresAt: inSeconds(15 * 60),
  failureMessage: null,
  registrationStatus: "pending_payment",
  refundedAmount: 0,
  kind: "event_ticket",
  event: {
    id: "00000000-0000-4000-8000-0000000000e1",
    slug: "devfest-gujarat-2027",
    title: "DevFest Gujarat 2027",
  },
  session: null,
  ...over,
});

const visa: SavedCardDto = {
  id: "pm_visa",
  brand: "visa",
  last4: "4242",
  expMonth: 12,
  expYear: 2099,
};
const mastercard: SavedCardDto = {
  id: "pm_mc",
  brand: "mastercard",
  last4: "4444",
  expMonth: 8,
  expYear: 2098,
};
const expiredCard: SavedCardDto = {
  id: "pm_old",
  brand: "visa",
  last4: "0341",
  expMonth: 1,
  expYear: 2020,
};

type Setup = {
  payment?: PaymentStatusDto;
  cards?: SavedCardDto[];
  onPay?: (method: CheckoutMethod) => Promise<PayOutcome>;
  onHoldEnd?: () => void;
  canPay?: boolean;
  startMessage?: string | null;
  confirmingSlow?: boolean;
  onCheckAgain?: () => void;
};

// Stripe's card form cannot run here: a stand-in that shows where it goes.
const CARD_FORM = <div data-testid="card-form">Stripe card form</div>;

function renderCheckout({
  payment = paymentOf(),
  cards = [visa, mastercard],
  onPay = jest.fn().mockResolvedValue({ kind: "confirming" }),
  onHoldEnd,
  canPay,
  startMessage,
  confirmingSlow,
  onCheckAgain,
}: Setup = {}) {
  const element = (current: PaymentStatusDto) => (
    <Checkout
      payment={current}
      cards={cards}
      onPay={onPay}
      newCardSlot={CARD_FORM}
      canPay={canPay}
      onHoldEnd={onHoldEnd}
      startMessage={startMessage}
      confirmingSlow={confirmingSlow}
      onCheckAgain={onCheckAgain}
      myTicketsHref={TICKETS_HREF}
      eventHref={EVENT_HREF}
    />
  );
  const view = render(element(payment));
  return {
    onPay,
    /** The server's copy of the payment changed (the page read it again). */
    serverSays: (next: PaymentStatusDto) => view.rerender(element(next)),
  };
}

/** A promise the test settles by hand, to look at the screen while a payment is in flight. */
function deferred() {
  let resolve!: (outcome: PayOutcome) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<PayOutcome>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const payButton = () =>
  screen.getByRole("button", { name: /^Pay |Processing/ });

describe("Checkout: offline", () => {
  afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

  it("switches Pay off with the reason under it, and sends nothing", async () => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
    const { onPay } = renderCheckout();

    expect(payButton()).toBeDisabled();
    expect(
      screen.getByText("You're offline. Reconnect to pay."),
    ).toBeInTheDocument();
    await userEvent.click(payButton());
    expect(onPay).not.toHaveBeenCalled();
  });

  it("enables Pay again, and removes the reason, when the connection returns", () => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
    renderCheckout();
    expect(payButton()).toBeDisabled();

    act(() => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: true,
      });
      window.dispatchEvent(new Event("online"));
    });

    expect(payButton()).toBeEnabled();
    expect(screen.queryByText(/You're offline/)).toBeNull();
  });

  it("leaves Pay on while online", () => {
    renderCheckout();

    expect(payButton()).toBeEnabled();
    expect(screen.queryByText(/You're offline/)).toBeNull();
  });
});

describe("Checkout: the form", () => {
  it("shows the heading, what is paid, the countdown and the order summary", () => {
    renderCheckout();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Complete your registration",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Pay $1,550 to confirm your ticket for DevFest Gujarat 2027.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("15:00");
    expect(screen.getByText("Event ticket")).toBeInTheDocument();
    expect(screen.getByText("$1,500")).toBeInTheDocument();
    expect(screen.getByText("$50")).toBeInTheDocument();
    expect(payButton()).toHaveTextContent("Pay $1,550");
    expect(
      screen.getByText(/EventSphere never sees your card number/),
    ).toBeInTheDocument();
  });

  it("links back to the event and to the saved cards page", () => {
    renderCheckout();

    expect(screen.getByRole("link", { name: /Back to event/ })).toHaveAttribute(
      "href",
      EVENT_HREF,
    );
    expect(screen.getByRole("link", { name: "Manage cards" })).toHaveAttribute(
      "href",
      "/saved-cards",
    );
  });

  it("opens with the first saved card chosen", () => {
    renderCheckout();

    expect(
      screen.getByRole("radio", { name: /Visa card ending in 4242/ }),
    ).toBeChecked();
    expect(
      screen.getByRole("radio", { name: /Mastercard card ending in 4444/ }),
    ).not.toBeChecked();
  });

  it("opens with 'Pay with a new card' chosen when there are no saved cards", () => {
    renderCheckout({ cards: [] });

    expect(
      screen.getByRole("radio", { name: /Pay with a new card/ }),
    ).toBeChecked();
    expect(screen.getByTestId("card-form")).toBeInTheDocument();
  });

  it("shows Stripe's card form only while 'Pay with a new card' is chosen", async () => {
    const user = userEvent.setup();
    renderCheckout();
    expect(screen.queryByTestId("card-form")).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("radio", { name: /Pay with a new card/ }),
    );
    expect(screen.getByTestId("card-form")).toBeInTheDocument();

    await user.click(
      screen.getByRole("radio", { name: /Visa card ending in 4242/ }),
    );
    expect(screen.queryByTestId("card-form")).not.toBeInTheDocument();
  });

  it("keeps Pay switched off until Stripe.js is ready", () => {
    renderCheckout({ canPay: false });
    expect(payButton()).toBeDisabled();
  });

  it("opens with the bank's refusal when the buyer comes back from its page", () => {
    renderCheckout({
      startMessage: "Your bank did not approve this payment.",
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your bank did not approve this payment.",
    );
    expect(payButton()).toBeEnabled();
  });

  it("shows an expired card as expired and cannot be picked, and opens on the next usable card", () => {
    renderCheckout({ cards: [expiredCard, visa] });

    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Visa card ending in 0341/ }),
    ).toBeDisabled();
    expect(
      screen.getByRole("radio", { name: /Visa card ending in 4242/ }),
    ).toBeChecked();
  });

  it("falls back to a new card when every saved card is expired", () => {
    renderCheckout({ cards: [expiredCard] });

    expect(
      screen.getByRole("radio", { name: /Pay with a new card/ }),
    ).toBeChecked();
  });

  it("keeps 'Save a card for later' switched off and marked Static", () => {
    renderCheckout();

    expect(screen.getByText("Save a card for later")).toBeInTheDocument();
    expect(screen.getByText("Static")).toBeInTheDocument();
    expect(
      screen.queryByRole("radio", { name: /Save a card for later/ }),
    ).not.toBeInTheDocument();
  });

  it("shows the sentence of a failed earlier attempt, and says the buyer was not charged", () => {
    renderCheckout({
      payment: paymentOf({
        failureMessage: "Your card was declined. Try another card.",
      }),
    });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Your payment did not go through");
    expect(alert).toHaveTextContent(
      "Your card was declined. Try another card.",
    );
    expect(alert).toHaveTextContent("You have not been charged");
    expect(payButton()).toBeEnabled();
  });
});

describe("Checkout: paying", () => {
  it("pays with the chosen saved card", async () => {
    const user = userEvent.setup();
    const { onPay } = renderCheckout();

    await user.click(
      screen.getByRole("radio", { name: /Mastercard card ending in 4444/ }),
    );
    await user.click(payButton());

    expect(onPay).toHaveBeenCalledTimes(1);
    expect(onPay).toHaveBeenCalledWith({ kind: "saved", cardId: "pm_mc" });
  });

  it("pays with a new card when that is chosen", async () => {
    const user = userEvent.setup();
    const { onPay } = renderCheckout();

    await user.click(
      screen.getByRole("radio", { name: /Pay with a new card/ }),
    );
    expect(screen.getByTestId("card-form")).toBeInTheDocument();
    await user.click(payButton());

    expect(onPay).toHaveBeenCalledWith({ kind: "new" });
  });

  it("shows 'Processing payment…' and locks the form while the payment is in flight", async () => {
    const user = userEvent.setup();
    const attempt = deferred();
    renderCheckout({ onPay: jest.fn().mockReturnValue(attempt.promise) });

    await user.click(payButton());

    expect(payButton()).toHaveTextContent("Processing payment…");
    expect(payButton()).toBeDisabled();
    expect(
      screen.getByText("Do not refresh or press Back."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Visa card ending in 4242/ }),
    ).toBeDisabled();
    expect(
      screen.getByRole("radio", { name: /Pay with a new card/ }),
    ).toBeDisabled();

    await act(async () => attempt.resolve({ kind: "confirming" }));
  });

  it("starts only one payment however fast Pay is pressed", async () => {
    const user = userEvent.setup();
    const attempt = deferred();
    const { onPay } = renderCheckout({
      onPay: jest.fn().mockReturnValue(attempt.promise),
    });

    await user.dblClick(payButton());

    expect(onPay).toHaveBeenCalledTimes(1);
    await act(async () => attempt.resolve({ kind: "confirming" }));
  });

  it("says 'We received your payment' (never 'You are registered') once Stripe took the card", async () => {
    const user = userEvent.setup();
    renderCheckout();

    await user.click(payButton());

    expect(
      await screen.findByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/You do not need to pay again/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "You are registered" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to My tickets" }),
    ).toHaveAttribute("href", TICKETS_HREF);
    // No card form and no way to pay a second time.
    expect(
      screen.queryByRole("button", { name: /^Pay / }),
    ).not.toBeInTheDocument();
  });

  it("shows the bank's refusal, keeps the form and lets the buyer try again", async () => {
    const user = userEvent.setup();
    const onPay = jest
      .fn()
      .mockResolvedValueOnce({
        kind: "declined",
        message: "Your card has insufficient funds.",
      })
      .mockResolvedValueOnce({ kind: "confirming" });
    renderCheckout({ onPay });

    await user.click(payButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your card has insufficient funds.");
    expect(alert).toHaveTextContent("You have not been charged");
    expect(payButton()).toBeEnabled();

    await user.click(payButton());
    expect(onPay).toHaveBeenCalledTimes(2);
    expect(
      await screen.findByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
  });

  it("clears the old refusal when the buyer tries again", async () => {
    const user = userEvent.setup();
    const retry = deferred();
    const onPay = jest
      .fn()
      .mockResolvedValueOnce({ kind: "declined", message: "Declined once." })
      .mockReturnValueOnce(retry.promise);
    renderCheckout({ onPay });

    await user.click(payButton());
    await screen.findByText(/Declined once\./);
    await user.click(payButton());

    expect(screen.queryByText(/Declined once\./)).not.toBeInTheDocument();
    await act(async () => retry.resolve({ kind: "confirming" }));
  });

  it("does not call a broken call a failure: it says it cannot tell, and does not claim 'not charged'", async () => {
    const user = userEvent.setup();
    const attempt = deferred();
    renderCheckout({ onPay: jest.fn().mockReturnValue(attempt.promise) });

    await user.click(payButton());
    await act(async () => attempt.reject(new Error("network down")));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We could not check your payment");
    expect(alert).toHaveTextContent(
      "look under My tickets before you try again",
    );
    expect(alert).not.toHaveTextContent("You have not been charged");
    expect(payButton()).toBeEnabled();
  });
});

describe("Checkout: what the server says", () => {
  it("shows 'You are registered' only for a confirmed payment that holds a seat", () => {
    renderCheckout({
      payment: paymentOf({
        status: "succeeded",
        registrationStatus: "registered",
      }),
    });

    expect(
      screen.getByRole("heading", { level: 1, name: "You are registered" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Paid $1,550. Your ticket is ready."),
    ).toBeInTheDocument();
    // The page of THIS ticket (the event's id under My tickets), not the list.
    expect(screen.getByRole("link", { name: "View ticket" })).toHaveAttribute(
      "href",
      `${TICKETS_HREF}/00000000-0000-4000-8000-0000000000e1`,
    );
    expect(screen.getByRole("link", { name: "Back to event" })).toHaveAttribute(
      "href",
      EVENT_HREF,
    );
    expect(
      screen.queryByRole("button", { name: /^Pay / }),
    ).not.toBeInTheDocument();
  });

  it("tells the buyer the full amount is coming back when the money arrived but the seat is gone", () => {
    renderCheckout({
      payment: paymentOf({
        status: "succeeded",
        registrationStatus: "cancelled",
      }),
    });

    expect(
      screen.getByRole("heading", { name: "We could not keep your seat" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/returning the full \$1,550/)).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "You are registered" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "View ticket" }),
    ).not.toBeInTheDocument();
  });

  it("shows a refunded payment", () => {
    renderCheckout({
      payment: paymentOf({
        status: "refunded",
        registrationStatus: "cancelled",
      }),
    });

    expect(
      screen.getByRole("heading", { name: "Your payment was refunded" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The full \$1,550 was returned/),
    ).toBeInTheDocument();
  });

  it.each([
    ["a cancelled payment", { status: "cancelled" as const }],
    ["a pending payment the server says has expired", { expired: true }],
  ])(
    "shows 'Your seat hold ended' for %s, with a way to register again",
    (_name, over) => {
      renderCheckout({ payment: paymentOf(over) });

      expect(
        screen.getByRole("heading", { level: 1, name: "Your seat hold ended" }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Nothing was charged/)).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Register again" }),
      ).toHaveAttribute("href", EVENT_HREF);
      expect(
        screen.queryByRole("button", { name: /^Pay / }),
      ).not.toBeInTheDocument();
    },
  );
});

describe("Checkout: the server says the hold ended while money may be on its way", () => {
  const holdEnded = () => paymentOf({ expired: true });

  it("keeps 'We received your payment' once Stripe took the card: the webhook settles it, not the clock", async () => {
    const user = userEvent.setup();
    const { serverSays } = renderCheckout();
    await user.click(payButton());
    await screen.findByRole("heading", { name: "We received your payment" });

    serverSays(holdEnded());

    expect(
      screen.getByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was charged/)).not.toBeInTheDocument();
  });

  it("keeps the payment on screen while it is being processed, then waits for the webhook", async () => {
    const user = userEvent.setup();
    const attempt = deferred();
    const { serverSays } = renderCheckout({
      onPay: jest.fn().mockReturnValue(attempt.promise),
    });
    await user.click(payButton());

    serverSays(holdEnded());

    expect(payButton()).toHaveTextContent("Processing payment…");
    expect(
      screen.queryByRole("heading", { name: "Your seat hold ended" }),
    ).not.toBeInTheDocument();

    await act(async () => attempt.resolve({ kind: "confirming" }));
    expect(
      await screen.findByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
  });

  it("still lets money states win: paid, no seat and refunded replace the waiting screen", async () => {
    const user = userEvent.setup();
    const { serverSays } = renderCheckout();
    await user.click(payButton());
    await screen.findByRole("heading", { name: "We received your payment" });

    serverSays(
      paymentOf({ status: "succeeded", registrationStatus: "registered" }),
    );

    expect(
      screen.getByRole("heading", { name: "You are registered" }),
    ).toBeInTheDocument();
  });

  it("says the hold ended when nothing of this page is in flight", () => {
    renderCheckout({ payment: holdEnded() });

    expect(
      screen.getByRole("heading", { name: "Your seat hold ended" }),
    ).toBeInTheDocument();
  });

  it("says the hold ended after a refused card once the hold is over", async () => {
    const user = userEvent.setup();
    const attempt = deferred();
    const { serverSays } = renderCheckout({
      onPay: jest.fn().mockReturnValue(attempt.promise),
    });
    await user.click(payButton());
    serverSays(holdEnded());

    await act(async () =>
      attempt.resolve({ kind: "declined", message: "Your card was declined." }),
    );

    expect(
      await screen.findByRole("heading", { name: "Your seat hold ended" }),
    ).toBeInTheDocument();
  });
});

describe("Checkout: the countdown reaches 0", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2027-03-13T09:00:00.000Z"));
  });
  afterEach(() => jest.useRealTimers());

  const endingIn = (seconds: number) =>
    new Date(Date.now() + seconds * 1000).toISOString();

  it("asks the page once, and does NOT take the form away on the buyer's clock alone", () => {
    // The countdown is the buyer's own clock, which can be minutes ahead: 0 is only a reason to
    // ask the server. Until the server says the hold ended, the buyer can still pay.
    const onHoldEnd = jest.fn();
    renderCheckout({
      payment: paymentOf({ expiresAt: endingIn(3) }),
      onHoldEnd,
    });
    expect(payButton()).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(onHoldEnd).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("heading", { name: "Your seat hold ended" }),
    ).not.toBeInTheDocument();
    expect(payButton()).toBeEnabled();
    expect(screen.getByRole("timer")).toHaveTextContent("00:00");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking whether your hold has ended",
    );
  });

  it("shows 'Your seat hold ended' once the SERVER says the hold ended", () => {
    const expiresAt = endingIn(3);
    const { serverSays } = renderCheckout({
      payment: paymentOf({ expiresAt }),
    });
    act(() => {
      jest.advanceTimersByTime(5000);
    });

    serverSays(paymentOf({ expiresAt, expired: true }));

    expect(
      screen.getByRole("heading", { name: "Your seat hold ended" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Pay / }),
    ).not.toBeInTheDocument();
  });

  it("keeps the form when the server says the hold is still alive (the buyer's clock is ahead)", () => {
    const expiresAt = endingIn(3);
    const { serverSays } = renderCheckout({
      payment: paymentOf({ expiresAt }),
    });
    act(() => {
      jest.advanceTimersByTime(5000);
    });

    // The page read the payment again: still pending, not expired.
    serverSays(paymentOf({ expiresAt, expired: false }));

    expect(payButton()).toBeEnabled();
    expect(
      screen.queryByRole("heading", { name: "Your seat hold ended" }),
    ).not.toBeInTheDocument();
  });

  it("does not show the checking note while there is time left", () => {
    renderCheckout({ payment: paymentOf({ expiresAt: endingIn(125) }) });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("counts down on screen", () => {
    renderCheckout({ payment: paymentOf({ expiresAt: endingIn(125) }) });
    expect(screen.getByRole("timer")).toHaveTextContent("02:05");

    act(() => {
      jest.advanceTimersByTime(10_000);
    });

    expect(screen.getByRole("timer")).toHaveTextContent("01:55");
  });

  it("does not take the screen away while a payment is in flight: the money may be on its way", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const attempt = deferred();
    renderCheckout({
      payment: paymentOf({ expiresAt: endingIn(3) }),
      onPay: jest.fn().mockReturnValue(attempt.promise),
    });

    await user.click(payButton());
    act(() => {
      jest.advanceTimersByTime(10_000);
    });

    expect(payButton()).toHaveTextContent("Processing payment…");
    expect(
      screen.queryByRole("heading", { name: "Your seat hold ended" }),
    ).not.toBeInTheDocument();

    await act(async () => attempt.resolve({ kind: "confirming" }));
  });

  it("keeps waiting for the webhook after the hold ended once Stripe took the card", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    renderCheckout({ payment: paymentOf({ expiresAt: endingIn(3) }) });

    await user.click(payButton());
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "We received your payment" }),
      ).toBeInTheDocument(),
    );
    act(() => {
      jest.advanceTimersByTime(10_000);
    });

    expect(
      screen.getByRole("heading", { name: "We received your payment" }),
    ).toBeInTheDocument();
  });
});
