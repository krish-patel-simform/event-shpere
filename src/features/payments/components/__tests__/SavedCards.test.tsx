/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../../../core/api-client/base-api.service";
import { paymentApiService } from "../../api/payment-api.service";
import type {
  SavedCardDto,
  SetupIntentResponse,
} from "../../schemas/payment-method.schema";
import { SavedCards } from "../SavedCards";

jest.mock("../../api/payment-api.service", () => ({
  paymentApiService: {
    listSavedCards: jest.fn(),
    startAddingCard: jest.fn(),
    removeSavedCard: jest.fn(),
    completeAddingCard: jest.fn(),
  },
}));

// Stripe's iframe cannot run in jsdom: a stand-in with the same names.
const confirmSetup = jest.fn();
jest.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => ({ confirmSetup }),
  useElements: () => ({}),
}));
jest.mock("../../utils/stripe-js", () => ({
  getStripe: () => Promise.resolve(null),
}));
// What the address says when a bank's full-page 3-D Secure sends the person back.
let mockSearch = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  usePathname: () => "/saved-cards",
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

const api = jest.mocked(paymentApiService);

const card = (over: Partial<SavedCardDto> = {}): SavedCardDto => ({
  id: "pm_visa1",
  brand: "visa",
  last4: "4242",
  expMonth: 12,
  expYear: 2099,
  ...over,
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SavedCards />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  mockSearch = "";
});

describe("SavedCards: what it shows", () => {
  it("shows the heading, where the page sits and the Stripe note", async () => {
    api.listSavedCards.mockResolvedValue([]);
    renderPage();

    expect(
      screen.getByRole("heading", { level: 1, name: "Saved cards" }),
    ).toBeInTheDocument();
    expect(screen.getByText("My payments")).toBeInTheDocument();
    expect(
      screen.getByText(/stored by Stripe, not by EventSphere/i),
    ).toBeInTheDocument();
    await screen.findByText("No saved cards");
  });

  it("shows a skeleton while loading, no rows, and Add card switched off", () => {
    api.listSavedCards.mockReturnValue(new Promise(() => undefined));
    renderPage();

    expect(screen.getByLabelText("Loading your cards")).toBeInTheDocument();
    expect(screen.queryByText(/ending/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add card" })).toBeDisabled();
  });

  it("shows the empty state with a way to add a card", async () => {
    api.listSavedCards.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("No saved cards")).toBeInTheDocument();
    expect(
      screen.getByText("Save a card to pay faster next time."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add card" })).toHaveLength(2);
  });

  it("lists brand, last four digits and expiry, never a full number", async () => {
    api.listSavedCards.mockResolvedValue([
      card(),
      card({ id: "pm_mc1", brand: "mastercard", last4: "4444", expMonth: 3 }),
    ]);
    renderPage();

    expect(await screen.findByText("•••• •••• •••• 4242")).toBeInTheDocument();
    expect(screen.getByText("Expires 12 / 2099")).toBeInTheDocument();
    expect(screen.getByText("•••• •••• •••• 4444")).toBeInTheDocument();
    expect(screen.getByText("Expires 03 / 2099")).toBeInTheDocument();
    expect(screen.getByText(/2 cards/)).toBeInTheDocument();
  });

  it("marks an expired card and still lets it be removed", async () => {
    api.listSavedCards.mockResolvedValue([
      card({ expMonth: 1, expYear: 2020 }),
    ]);
    renderPage();

    expect(await screen.findByText("Expired")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove Visa ending 4242" }),
    ).toBeEnabled();
  });

  it("has no default card: no badge and no Make default button", async () => {
    api.listSavedCards.mockResolvedValue([card()]);
    renderPage();

    await screen.findByText("•••• •••• •••• 4242");
    expect(screen.queryByText(/default/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Static")).not.toBeInTheDocument();
  });

  it("names the brand for screen readers while the eye sees the logo and masked number", async () => {
    api.listSavedCards.mockResolvedValue([card()]);
    renderPage();

    expect(
      await screen.findByText("Visa card ending in 4242"),
    ).toBeInTheDocument();
  });

  it("shows an error with a way to try again", async () => {
    api.listSavedCards.mockRejectedValueOnce(
      new ApiError(503, "STRIPE_UNAVAILABLE", "down"),
    );
    api.listSavedCards.mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByText("No saved cards")).toBeInTheDocument();
    expect(api.listSavedCards).toHaveBeenCalledTimes(2);
  });

  it("switches Add card off at the limit and says why", async () => {
    api.listSavedCards.mockResolvedValue(
      Array.from({ length: 5 }, (_, i) => card({ id: `pm_${i}0000` })),
    );
    renderPage();

    expect(await screen.findByText(/most you can keep/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add card" })).toBeDisabled();
  });
});

describe("SavedCards: removing a card", () => {
  it("asks first, then removes that card, reloads the list and says so", async () => {
    api.listSavedCards
      .mockResolvedValueOnce([card()])
      .mockResolvedValueOnce([]);
    api.removeSavedCard.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Remove Visa ending 4242" }),
    );
    expect(api.removeSavedCard).not.toHaveBeenCalled();

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Remove Visa ending 4242?" }),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: "Remove card" }),
    );

    await waitFor(() =>
      expect(api.removeSavedCard).toHaveBeenCalledWith("pm_visa1"),
    );
    expect(await screen.findByText("No saved cards")).toBeInTheDocument();
    expect(screen.getByText("Card removed.")).toBeInTheDocument();
    expect(screen.queryByText("•••• •••• •••• 4242")).not.toBeInTheDocument();
  });

  it("keeps the card when the person cancels", async () => {
    api.listSavedCards.mockResolvedValue([card()]);
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Remove Visa ending 4242" }),
    );
    await user.click(await screen.findByRole("button", { name: "Keep card" }));

    expect(api.removeSavedCard).not.toHaveBeenCalled();
    expect(screen.getByText("•••• •••• •••• 4242")).toBeInTheDocument();
  });

  it("shows the error inside the dialog when removing fails", async () => {
    api.listSavedCards.mockResolvedValue([card()]);
    api.removeSavedCard.mockRejectedValue(
      new ApiError(503, "STRIPE_UNAVAILABLE", "Stripe is not available"),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Remove Visa ending 4242" }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Remove card" }),
    );

    expect(
      await within(dialog).findByText("Stripe is not available"),
    ).toBeInTheDocument();
  });
});

describe("SavedCards: adding a card", () => {
  it("opens the panel at once, says it is preparing, then shows Stripe's form", async () => {
    api.listSavedCards.mockResolvedValue([]);
    let release: (value: SetupIntentResponse) => void = () => undefined;
    api.startAddingCard.mockReturnValue(
      new Promise<SetupIntentResponse>((resolve) => {
        release = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);

    expect(
      screen.getByRole("heading", { name: "Add a card" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Preparing the secure form…")).toBeInTheDocument();
    expect(screen.queryByTestId("payment-element")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save card" })).toBeDisabled();

    release({ clientSecret: "seti_secret_1" });

    expect(await screen.findByTestId("payment-element")).toBeInTheDocument();
    expect(
      screen.getByText(
        /allow EventSphere to charge it for payments you confirm/,
      ),
    ).toBeInTheDocument();
  });

  it("saves, closes the panel, reloads the list and says so", async () => {
    api.listSavedCards
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([card()]);
    api.startAddingCard.mockResolvedValue({ clientSecret: "seti_secret_1" });
    confirmSetup.mockResolvedValue({
      setupIntent: { id: "seti_abc123", status: "succeeded" },
    });
    api.completeAddingCard.mockResolvedValue({ outcome: "saved" });
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);
    await screen.findByTestId("payment-element");
    await user.click(screen.getByRole("button", { name: "Save card" }));

    await waitFor(() => expect(confirmSetup).toHaveBeenCalledTimes(1));
    expect(confirmSetup.mock.calls[0][0]).toMatchObject({
      redirect: "if_required",
      confirmParams: { return_url: "http://localhost/saved-cards" },
    });
    expect(api.completeAddingCard).toHaveBeenCalledWith("seti_abc123");
    expect(await screen.findByText("•••• •••• •••• 4242")).toBeInTheDocument();
    expect(screen.getByText("Card saved.")).toBeInTheDocument();
    expect(screen.queryByTestId("payment-element")).not.toBeInTheDocument();
  });

  async function addCardUntilConfirmed() {
    api.listSavedCards.mockResolvedValue([card()]);
    api.startAddingCard.mockResolvedValue({ clientSecret: "seti_secret_1" });
    confirmSetup.mockResolvedValue({
      setupIntent: { id: "seti_abc123", status: "succeeded" },
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Add card" }));
    await user.click(await screen.findByRole("button", { name: "Save card" }));
  }

  it("says the card is already saved, and closes the panel, when the server finds a copy", async () => {
    api.completeAddingCard.mockRejectedValue(
      new ApiError(409, "CARD_ALREADY_SAVED", "This card is already saved."),
    );

    await addCardUntilConfirmed();

    expect(
      await screen.findByText("This card is already saved."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Card saved.")).not.toBeInTheDocument();
    expect(screen.queryByTestId("payment-element")).not.toBeInTheDocument();
  });

  it("says the card was updated when the same number came back with a later expiry", async () => {
    api.completeAddingCard.mockResolvedValue({ outcome: "renewed" });

    await addCardUntilConfirmed();

    expect(
      await screen.findByText(
        /Card updated\. The new expiry replaced the old one\./,
      ),
    ).toBeInTheDocument();
  });

  it("tells the person to check the list when the follow-up call fails", async () => {
    api.completeAddingCard.mockRejectedValue(
      new ApiError(503, "STRIPE_UNAVAILABLE", "down"),
    );

    await addCardUntilConfirmed();

    expect(
      await screen.findByText(/could not finish saving your card/i),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("payment-element")).not.toBeInTheDocument();
    // The list is reloaded either way: it is the truth.
    await waitFor(() => expect(api.listSavedCards).toHaveBeenCalledTimes(2));
  });

  it("shows the card error from Stripe and keeps the form open", async () => {
    api.listSavedCards.mockResolvedValue([]);
    api.startAddingCard.mockResolvedValue({ clientSecret: "seti_secret_1" });
    confirmSetup.mockResolvedValue({
      error: { type: "card_error", message: "Your card was declined." },
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);
    await user.click(await screen.findByRole("button", { name: "Save card" }));

    expect(
      await screen.findByText("Your card was declined."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("payment-element")).toBeInTheDocument();
  });

  it("does not leave the button spinning when Stripe.js throws: the generic message shows and the form can be used again", async () => {
    api.listSavedCards.mockResolvedValue([]);
    api.startAddingCard.mockResolvedValue({ clientSecret: "seti_secret_1" });
    confirmSetup.mockRejectedValue(
      new Error("Stripe.js broke: internal detail"),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);
    await user.click(await screen.findByRole("button", { name: "Save card" }));

    expect(
      await screen.findByText(/could not save this card/i),
    ).toBeInTheDocument();
    // Not stuck: Save is usable again and the panel can be cancelled.
    expect(screen.getByRole("button", { name: "Save card" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
    expect(screen.queryByText(/Saving card/)).not.toBeInTheDocument();
    // The form stays open, and nothing of Stripe's own text reaches the person.
    expect(screen.getByTestId("payment-element")).toBeInTheDocument();
    expect(screen.queryByText(/internal detail/)).not.toBeInTheDocument();
  });

  it("hides a non-card Stripe error behind a generic message", async () => {
    api.listSavedCards.mockResolvedValue([]);
    api.startAddingCard.mockResolvedValue({ clientSecret: "seti_secret_1" });
    confirmSetup.mockResolvedValue({
      error: { type: "api_error", message: "internal detail" },
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);
    await user.click(await screen.findByRole("button", { name: "Save card" }));

    expect(
      await screen.findByText(/could not save this card/i),
    ).toBeInTheDocument();
    expect(screen.queryByText("internal detail")).not.toBeInTheDocument();
  });

  it("shows the server's message in the panel when the setup cannot start", async () => {
    api.listSavedCards.mockResolvedValue([]);
    api.startAddingCard.mockRejectedValue(
      new ApiError(409, "CARD_LIMIT_REACHED", "You can save up to 5 cards."),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);

    expect(
      await screen.findByText("You can save up to 5 cards."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("payment-element")).not.toBeInTheDocument();
  });

  it("closes the panel with Cancel and with the X", async () => {
    api.listSavedCards.mockResolvedValue([]);
    api.startAddingCard.mockResolvedValue({ clientSecret: "seti_secret_1" });
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);
    await screen.findByTestId("payment-element");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.queryByRole("heading", { name: "Add a card" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);
    await screen.findByTestId("payment-element");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(
      screen.queryByRole("heading", { name: "Add a card" }),
    ).not.toBeInTheDocument();
  });
});

describe("SavedCards: 3-D Secure", () => {
  it("shows Stripe's message when the bank's check fails in the pop-up, keeps the form and does not call the server", async () => {
    api.listSavedCards.mockResolvedValue([]);
    api.startAddingCard.mockResolvedValue({ clientSecret: "seti_secret_1" });
    confirmSetup.mockResolvedValue({
      error: {
        type: "card_error",
        code: "setup_intent_authentication_failure",
        message: "We are unable to authenticate your payment method.",
      },
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);
    await user.click(await screen.findByRole("button", { name: "Save card" }));

    expect(
      await screen.findByText(
        "We are unable to authenticate your payment method.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("payment-element")).toBeInTheDocument();
    expect(api.completeAddingCard).not.toHaveBeenCalled();
  });
});

describe("SavedCards: coming back from a bank's full-page 3-D Secure", () => {
  const RETURN =
    "setup_intent=seti_abc123&setup_intent_client_secret=seti_abc123_secret_x&redirect_status=";

  it("finishes the save: asks the server about that setup, says so, and cleans the address", async () => {
    mockSearch = `${RETURN}succeeded`;
    api.listSavedCards.mockResolvedValue([card()]);
    api.completeAddingCard.mockResolvedValue({ outcome: "saved" });
    renderPage();

    expect(await screen.findByText("Card saved.")).toBeInTheDocument();
    expect(api.completeAddingCard).toHaveBeenCalledTimes(1);
    expect(api.completeAddingCard).toHaveBeenCalledWith("seti_abc123");
    // Every parameter goes, the client secret included.
    expect(mockReplace).toHaveBeenCalledWith("/saved-cards");
  });

  it("catches a duplicate after the redirect too", async () => {
    mockSearch = `${RETURN}succeeded`;
    api.listSavedCards.mockResolvedValue([card()]);
    api.completeAddingCard.mockRejectedValue(
      new ApiError(409, "CARD_ALREADY_SAVED", "This card is already saved."),
    );
    renderPage();

    expect(
      await screen.findByText("This card is already saved."),
    ).toBeInTheDocument();
  });

  it("says the bank could not verify the card when the check failed, and asks the server nothing", async () => {
    mockSearch = `${RETURN}failed`;
    api.listSavedCards.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText(/bank could not verify this card/i),
    ).toBeInTheDocument();
    expect(api.completeAddingCard).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith("/saved-cards");
  });

  it("says the bank is still checking for any other status, and asks the server nothing", async () => {
    mockSearch = `${RETURN}processing`;
    api.listSavedCards.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText(/still checking this card/i),
    ).toBeInTheDocument();
    expect(api.completeAddingCard).not.toHaveBeenCalled();
  });

  it("ignores an address that does not carry a real setup id, but still cleans it", async () => {
    mockSearch = "setup_intent=not-a-setup&redirect_status=succeeded";
    api.listSavedCards.mockResolvedValue([]);
    renderPage();

    await screen.findByText("No saved cards");
    expect(api.completeAddingCard).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith("/saved-cards");
  });

  it("does nothing special on an ordinary visit", async () => {
    api.listSavedCards.mockResolvedValue([]);
    renderPage();

    await screen.findByText("No saved cards");
    expect(mockReplace).not.toHaveBeenCalled();
    expect(api.completeAddingCard).not.toHaveBeenCalled();
  });
});
