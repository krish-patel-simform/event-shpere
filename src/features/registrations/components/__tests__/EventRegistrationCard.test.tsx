/** @jest-environment jsdom */
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/src/core/api-client/base-api.service";
import type { PermissionCode } from "@/src/core/auth/permission-catalog";
import { formatZonedDateTime } from "@/src/core/format/format-zoned";
import {
  AUTH_ROUTES,
  PermissionProvider,
  type MeDto,
} from "@/src/features/auth";
import { authApiService } from "@/src/features/auth/api/auth-api.service";
import { registrationApiService } from "../../api/registration-api.service";
import type {
  MyRegistrationDto,
  RegistrationDto,
} from "../../schemas/registrations.schemas";
import type { RegistrationCardEvent } from "../../utils/registration-card-state";
import { EventRegistrationCard } from "../EventRegistrationCard";

jest.mock("@/src/features/auth/api/auth-api.service", () => ({
  authApiService: { getMe: jest.fn() },
}));
jest.mock("../../api/registration-api.service", () => ({
  registrationApiService: {
    register: jest.fn(),
    getMine: jest.fn(),
    cancel: jest.fn(),
  },
}));
// The card sends a buyer on to the checkout page: the router is a stand-in that records where.
const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));
const getMe = jest.mocked(authApiService.getMe);
const api = jest.mocked(registrationApiService);

const EVENT_ID = "6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d";
const PAYMENT_ID = "9f8e7d6c-5b4a-4321-8abc-0123456789ab";
const DAY = 24 * 60 * 60 * 1000;
const fromNow = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString();

/** Registration opened 10 days ago and closes in 10; the event runs in 11 to 13 days. */
const event = (
  overrides: Partial<RegistrationCardEvent> = {},
): RegistrationCardEvent => ({
  id: EVENT_ID,
  slug: "product-summit",
  status: "published",
  startAt: fromNow(11),
  endAt: fromNow(13),
  timezone: "Asia/Kolkata",
  ticketPrice: 0,
  seatsLeft: 120,
  seatsHeld: 0,
  registrationOpensAt: fromNow(-10),
  registrationClosesAt: fromNow(10),
  ...overrides,
});

const ticket: RegistrationDto = {
  id: "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
  eventId: EVENT_ID,
  status: "registered",
  ticketCode: "ESEVT7K3Q9P",
  amount: 0,
  currency: "USD",
  reason: "free",
  registeredAt: fromNow(-2),
};

const NOT_REGISTERED: MyRegistrationDto = {
  registration: null,
  bookedSessionIds: [],
};
const REGISTERED_WITH_TWO_SEATS: MyRegistrationDto = {
  registration: ticket,
  bookedSessionIds: [
    "3f2b8a10-6c4d-4e57-8b19-0a1d2c3e4f01",
    "3f2b8a10-6c4d-4e57-8b19-0a1d2c3e4f02",
  ],
};

const ATTENDEE_PERMISSIONS: PermissionCode[] = [
  "REGISTRATION_CREATE",
  "REGISTRATION_VIEW_OWN",
  "REGISTRATION_MANAGE_OWN",
];

const account = (
  role: MeDto["role"],
  permissions: PermissionCode[],
): MeDto => ({
  id: "0b0f6a1e-6a0d-4f6e-9a55-1f6f2f0f9a11",
  firstName: "Rahul",
  lastName: "Sharma",
  email: "rahul@example.com",
  role,
  permissions,
});

function renderCard(eventOverrides: Partial<RegistrationCardEvent> = {}) {
  const client = new QueryClient({
    // useMe keeps the app's usual retry for a server error; its wait is removed so tests are fast.
    defaultOptions: {
      queries: { retry: false, retryDelay: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <PermissionProvider>
        <EventRegistrationCard
          event={event(eventOverrides)}
          eventTitle="Product Engineering Summit 2026"
        />
      </PermissionProvider>
    </QueryClientProvider>,
  );
}

/** Resolves only when the test says so, to see the "in flight" state. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  jest.resetAllMocks();
  getMe.mockResolvedValue(account("user", ATTENDEE_PERMISSIONS));
  api.getMine.mockResolvedValue(NOT_REGISTERED);
});

describe("EventRegistrationCard: who is looking", () => {
  it("asks a guest to sign in, and never asks the server for a standing", async () => {
    getMe.mockRejectedValue(new ApiError(401, "UNAUTHENTICATED", "Sign in"));
    renderCard();

    expect(
      await screen.findByRole("link", { name: "Sign in to register" }),
    ).toHaveAttribute("href", AUTH_ROUTES.login);
    expect(
      screen.getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", AUTH_ROUTES.signup);
    expect(api.getMine).not.toHaveBeenCalled();
  });

  it.each([
    ["organizer", ["EVENT_CREATE", "REGISTRATION_VIEW_EVENT"]],
    ["admin", ["EVENT_MANAGE_ALL", "REGISTRATION_VIEW_ALL"]],
  ] as const)(
    "tells an %s account it cannot register, without calling route 2",
    async (role, permissions) => {
      getMe.mockResolvedValue(account(role, [...permissions]));
      renderCard();

      expect(
        await screen.findByText("You can't register with this account"),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Register/ })).toBeNull();
      expect(api.getMine).not.toHaveBeenCalled();
    },
  );

  it("says the account could not be checked (a 500, not a 401) and can try again", async () => {
    // The first try and the usual two retries of a server error all fail.
    for (let i = 0; i < 3; i++) {
      getMe.mockRejectedValueOnce(new ApiError(500, "INTERNAL", "boom"));
    }
    renderCard();

    await screen.findByText("We couldn't check your account");
    getMe.mockResolvedValue(account("user", ATTENDEE_PERMISSIONS));
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("button", { name: "Register for free" }),
    ).toBeEnabled();
  });

  it("shows a cancelled event to everyone, without asking for a standing", async () => {
    renderCard({ status: "cancelled" });

    expect(
      await screen.findByText("This event was cancelled"),
    ).toBeInTheDocument();
    await waitFor(() => expect(getMe).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /Register/ })).toBeNull();
  });
});

describe("EventRegistrationCard: registering (route 1)", () => {
  it("registers with one click and shows the ticket, with a 'Registering…' state in between", async () => {
    const answer = deferred<RegistrationDto>();
    api.register.mockReturnValue(answer.promise);
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Register for free" }),
    );

    // In flight: one click only, the button is switched off and says so.
    expect(screen.getByRole("button", { name: "Registering…" })).toBeDisabled();
    expect(
      screen.getByText("Please wait. Do not close this page."),
    ).toBeInTheDocument();
    expect(api.register).toHaveBeenCalledTimes(1);
    expect(api.register).toHaveBeenCalledWith(EVENT_ID);

    answer.resolve(ticket);

    expect(await screen.findByText("You're registered")).toBeInTheDocument();
    expect(screen.getByText("ESEVT7K3Q9P")).toBeInTheDocument();
    expect(screen.getByText(/0 sessions booked/)).toBeInTheDocument();
  });

  it("says when registration closes, in the event's time zone", async () => {
    const closes = fromNow(10);
    renderCard({ registrationClosesAt: closes });

    expect(
      await screen.findByText(
        `Registration closes ${formatZonedDateTime(closes, "Asia/Kolkata")}. Book sessions after you register.`,
      ),
    ).toBeInTheDocument();
  });

  it("shows 'full' when the server says EVENT_FULL though the page still showed seats, and reads the standing again", async () => {
    api.register.mockRejectedValue(
      new ApiError(409, "EVENT_FULL", "This event is full"),
    );
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Register for free" }),
    );

    expect(await screen.findByText("This event is full")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Register for free" }),
    ).toBeDisabled();
    await waitFor(() => expect(api.getMine).toHaveBeenCalledTimes(2));
  });

  it.each([
    ["REGISTRATION_CLOSED", "Registration is closed"],
    ["REGISTRATION_NOT_OPEN", "Registration opens soon"],
    ["EVENT_ENDED", "This event has ended"],
    ["EVENT_CANCELLED", "This event was cancelled"],
  ])("shows the server's %s answer", async (code, text) => {
    api.register.mockRejectedValue(new ApiError(409, code, code));
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Register for free" }),
    );

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("keeps the button for a busy server (503) and says nothing changed", async () => {
    api.register.mockRejectedValueOnce(
      new ApiError(503, "SERVICE_UNAVAILABLE", "busy"),
    );
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Register for free" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We couldn't complete that");
    expect(alert).toHaveTextContent("Your registration was not changed.");

    // Trying again works and clears the message.
    api.register.mockResolvedValue(ticket);
    await userEvent.click(
      screen.getByRole("button", { name: "Register for free" }),
    );
    expect(await screen.findByText("You're registered")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains a rate limit (429)", async () => {
    api.register.mockRejectedValue(
      new ApiError(429, "RATE_LIMITED", "Too many requests"),
    );
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Register for free" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/too often/);
  });

  it("switches the button off before registration opens", async () => {
    renderCard({ registrationOpensAt: fromNow(2) });

    expect(
      await screen.findByText("Registration opens soon"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Register for free" }),
    ).toBeDisabled();
  });

  it("switches the button off with no seats left", async () => {
    renderCard({ seatsLeft: 0 });

    expect(await screen.findByText("This event is full")).toBeInTheDocument();
    expect(api.register).not.toHaveBeenCalled();
  });

  it("says the seats are held, not gone, when people who are paying hold the last ones", async () => {
    renderCard({ seatsLeft: 0, seatsHeld: 2, ticketPrice: 150000 });

    expect(
      await screen.findByText("No seats left right now"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/taken or held by people who are paying/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/released if they do not pay within 15 minutes/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Check back in a few minutes/)).toBeInTheDocument();
    expect(screen.queryByText("This event is full")).toBeNull();
    expect(screen.getByRole("button", { name: "Register" })).toBeDisabled();
  });

  it("keeps the plain 'full' message when no seat is held", async () => {
    renderCard({ seatsLeft: 0, seatsHeld: 0 });

    expect(await screen.findByText("This event is full")).toBeInTheDocument();
    expect(screen.queryByText(/held by people who are paying/)).toBeNull();
  });

  it("shows the server's EVENT_FULL answer as the full state, with the held wording when seats are held", async () => {
    api.register.mockRejectedValue(
      new ApiError(409, "EVENT_FULL", "This event is full"),
    );
    renderCard({ seatsLeft: 1, seatsHeld: 1, ticketPrice: 150000 });

    await userEvent.click(
      await screen.findByRole("button", { name: "Register and pay" }),
    );

    expect(
      await screen.findByText("No seats left right now"),
    ).toBeInTheDocument();
  });

  it("offers 'Register again' after a cancelled registration", async () => {
    api.getMine.mockResolvedValue({
      registration: { ...ticket, status: "cancelled" },
      bookedSessionIds: [],
    });
    renderCard();

    expect(
      await screen.findByText("You cancelled your registration"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Register again" }),
    ).toBeEnabled();
    expect(
      screen.getByText(/Your session seats are not restored/),
    ).toBeInTheDocument();
  });
});

describe("EventRegistrationCard: the standing (route 2)", () => {
  it("shows a loading line while the standing loads", async () => {
    api.getMine.mockReturnValue(new Promise(() => {}));
    renderCard();

    expect(
      await screen.findByText("Checking your registration…"),
    ).toBeInTheDocument();
  });

  it("shows an error with a way to try again", async () => {
    api.getMine.mockRejectedValueOnce(
      new ApiError(503, "SERVICE_UNAVAILABLE", "Service unavailable"),
    );
    renderCard();

    expect(
      await screen.findByText("We couldn't load your registration"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("button", { name: "Register for free" }),
    ).toBeInTheDocument();
  });

  it("shows a speaker's complimentary ticket", async () => {
    api.getMine.mockResolvedValue({
      registration: { ...ticket, reason: "complimentary_speaker" },
      bookedSessionIds: [],
    });
    renderCard({ ticketPrice: 150000 });

    expect(
      await screen.findByText(/Complimentary speaker ticket/),
    ).toBeInTheDocument();
  });
});

describe("EventRegistrationCard: the ticket and cancelling (route 3)", () => {
  beforeEach(() => {
    api.getMine.mockResolvedValue(REGISTERED_WITH_TWO_SEATS);
  });

  it("shows the ticket code big in a dialog, and copies it", async () => {
    const user = userEvent.setup();
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    renderCard();

    await user.click(
      await screen.findByRole("button", { name: "View ticket" }),
    );
    const dialog = within(screen.getByRole("dialog", { name: "Your ticket" }));
    expect(
      dialog.getByLabelText("Ticket code ESEVT7K3Q9P"),
    ).toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: "Copy code" }));
    expect(writeText).toHaveBeenCalledWith("ESEVT7K3Q9P");
    expect(await dialog.findByText("Code copied.")).toBeInTheDocument();
  });

  it("says so when the browser refuses to copy", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: jest.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    renderCard();

    await user.click(
      await screen.findByRole("button", { name: "View ticket" }),
    );
    await user.click(screen.getByRole("button", { name: "Copy code" }));

    expect(
      await screen.findByText(/Could not copy. Select the code/),
    ).toBeInTheDocument();
  });

  it("confirms first, says what is lost, then cancels and offers 'Register again'", async () => {
    api.cancel.mockResolvedValue({
      registration: { ...ticket, status: "cancelled" },
      bookedSessionIds: [],
    });
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel registration" }),
    );
    const dialog = within(
      screen.getByRole("dialog", { name: "Cancel your registration?" }),
    );
    expect(
      dialog.getByText("Your 2 session seats are cancelled too."),
    ).toBeInTheDocument();
    expect(api.cancel).not.toHaveBeenCalled();

    await userEvent.click(
      dialog.getByRole("button", { name: "Cancel registration" }),
    );

    expect(api.cancel).toHaveBeenCalledWith(EVENT_ID);
    expect(
      await screen.findByRole("button", { name: "Register again" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Cancel your registration?" }),
    ).toBeNull();
  });

  it("'Keep registration' closes the dialog without cancelling", async () => {
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel registration" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Keep registration" }),
    );

    expect(api.cancel).not.toHaveBeenCalled();
    expect(screen.getByText("You're registered")).toBeInTheDocument();
  });

  it("shows 'checked in' when the server refuses with ALREADY_CHECKED_IN, and no more cancel", async () => {
    api.cancel.mockRejectedValue(
      new ApiError(409, "ALREADY_CHECKED_IN", "Checked in"),
    );
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel registration" }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancel registration",
      }),
    );

    expect(await screen.findByText("You're checked in")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel registration" }),
    ).toBeNull();
    expect(
      screen.getByRole("link", { name: "View my agenda" }),
    ).toHaveAttribute("href", "/my-agenda");
  });

  it("locks the ticket when the server says CANCELLATION_CLOSED (its clock wins)", async () => {
    api.cancel.mockRejectedValue(
      new ApiError(409, "CANCELLATION_CLOSED", "Closed"),
    );
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel registration" }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancel registration",
      }),
    );

    expect(
      await screen.findByText(/so this ticket can no longer be cancelled/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel registration" }),
    ).toBeNull();
  });

  it("keeps the dialog open with the reason when rate limited, and nothing changes", async () => {
    api.cancel.mockRejectedValue(new ApiError(429, "RATE_LIMITED", "slow"));
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel registration" }),
    );
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(
      dialog.getByRole("button", { name: "Cancel registration" }),
    );

    expect(await dialog.findByText(/too often/)).toBeInTheDocument();
    expect(screen.getByText("You're registered")).toBeInTheDocument();
  });

  it("offers no cancel once registration has closed", async () => {
    renderCard({ registrationClosesAt: fromNow(-1) });

    expect(
      await screen.findByText(/so this ticket can no longer be cancelled/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel registration" }),
    ).toBeNull();
  });
});

describe("EventRegistrationCard: paying for a ticket", () => {
  const heldPayment = (expiresAt: string) => ({
    id: PAYMENT_ID,
    expiresAt,
    itemAmount: 150000,
    platformFeeAmount: 5000,
    totalAmount: 155000,
    currency: "USD",
  });
  /** A paid registration still waiting for its payment: there is no ticket code yet. */
  const pending = (expiresAt: string): RegistrationDto => ({
    ...ticket,
    status: "pending_payment",
    ticketCode: null,
    amount: 150000,
    reason: "paid",
    payment: heldPayment(expiresAt),
  });
  const inMinutes = (minutes: number) =>
    new Date(Date.now() + minutes * 60 * 1000).toISOString();

  it("offers 'Register and pay' on a paid event, and explains the hold in the server's own number of minutes", async () => {
    renderCard({ ticketPrice: 150000 });

    expect(
      await screen.findByRole("button", { name: "Register and pay" }),
    ).toBeEnabled();
    expect(
      screen.getByText(/held for 15 minutes while you pay/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Speakers of this event get a complimentary ticket/),
    ).toBeInTheDocument();
  });

  it("sends the buyer to the checkout page of THEIR payment once the seat is held", async () => {
    api.register.mockResolvedValue(pending(inMinutes(15)));
    renderCard({ ticketPrice: 150000 });

    await userEvent.click(
      await screen.findByRole("button", { name: "Register and pay" }),
    );

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(
        `/events/product-summit/checkout/${PAYMENT_ID}`,
      ),
    );
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("does not send a free registration anywhere", async () => {
    api.register.mockResolvedValue(ticket);
    renderCard();

    await userEvent.click(
      await screen.findByRole("button", { name: "Register for free" }),
    );

    expect(await screen.findByText("You're registered")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("shows 'Payment pending' with a way to complete the payment while the hold is running", async () => {
    api.getMine.mockResolvedValue({
      registration: pending(inMinutes(10)),
      bookedSessionIds: [],
    });
    renderCard({ ticketPrice: 150000 });

    expect(await screen.findByText("Payment pending")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Complete payment/ }),
    ).toHaveAttribute("href", `/events/product-summit/checkout/${PAYMENT_ID}`);
    expect(screen.getByRole("link", { name: /\$1,550/ })).toBeInTheDocument();
    expect(screen.getByText(/never charged twice/)).toBeInTheDocument();
  });

  it("shows no ticket, no cancel and no way to register again while the payment is pending", async () => {
    api.getMine.mockResolvedValue({
      registration: pending(inMinutes(10)),
      bookedSessionIds: [],
    });
    renderCard({ ticketPrice: 150000 });
    await screen.findByText("Payment pending");

    expect(screen.queryByText("You're registered")).toBeNull();
    expect(screen.queryByText("Ticket code")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Cancel registration" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /Register/ })).toBeNull();
  });

  it("says the hold ended, and offers to register again, once it has run out", async () => {
    api.getMine.mockResolvedValue({
      registration: pending(inMinutes(-5)),
      bookedSessionIds: [],
    });
    renderCard({ ticketPrice: 150000 });

    expect(await screen.findByText("Your seat hold ended")).toBeInTheDocument();
    expect(screen.getByText(/Nothing was charged/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Register again" }),
    ).toBeEnabled();
    expect(screen.queryByRole("link", { name: /Complete payment/ })).toBeNull();
  });

  it("offers to cancel a paid ticket and says the price comes back but not the fee", async () => {
    api.getMine.mockResolvedValue({
      registration: { ...ticket, reason: "paid", amount: 150000 },
      bookedSessionIds: [],
    });
    renderCard({ ticketPrice: 150000 });

    expect(await screen.findByText("You're registered")).toBeInTheDocument();
    expect(
      screen.getByText(/Cancelling refunds the ticket price/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cancel registration" }),
    ).toBeInTheDocument();
  });

  it("shows how much is refunded in the cancel dialog of a paid ticket", async () => {
    api.getMine.mockResolvedValue({
      registration: { ...ticket, reason: "paid", amount: 150000 },
      bookedSessionIds: [],
    });
    renderCard({ ticketPrice: 150000 });

    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel registration" }),
    );

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("$1,500")).toBeInTheDocument();
    expect(
      dialog.getByText(/platform fee is not refunded/),
    ).toBeInTheDocument();
  });

  it("shows the refund of a ticket that was cancelled earlier", async () => {
    api.getMine.mockResolvedValue({
      registration: {
        ...ticket,
        status: "cancelled",
        reason: "paid",
        amount: 150000,
        refund: { amount: 150000, status: "succeeded" },
      },
      bookedSessionIds: [],
    });
    renderCard({ ticketPrice: 150000 });

    expect(
      await screen.findByText(/\$1,500 was refunded to your card/),
    ).toBeInTheDocument();
  });

  it.each([
    ["ORGANIZER_PAYOUT_UNAVAILABLE", /cannot take payments right now/],
    ["PLATFORM_FEE_NOT_SET", /Paid tickets are not available yet/],
    ["TOO_MANY_OPEN_HOLDS", /already paying for several tickets/],
  ])(
    "explains the server's %s above the button, which stays usable",
    async (code, message) => {
      api.register.mockRejectedValue(new ApiError(409, code, code));
      renderCard({ ticketPrice: 150000 });

      await userEvent.click(
        await screen.findByRole("button", { name: "Register and pay" }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(
        screen.getByRole("button", { name: "Register and pay" }),
      ).toBeEnabled();
      expect(mockPush).not.toHaveBeenCalled();
    },
  );
});

describe("EventRegistrationCard: offline", () => {
  const NETWORK_DOWN = new ApiError(0, "NETWORK_ERROR", "Offline");

  function goOffline() {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
  }
  afterEach(() => Reflect.deleteProperty(navigator, "onLine"));

  /** Asks every query again and waits until React has drawn the result (React Query tells
   *  components in a `setTimeout(0)`, which `act` does not wait for). */
  async function refreshEverything(client: QueryClient) {
    await act(async () => {
      await client.refetchQueries();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }

  it("switches 'Register' off with the reason under it, and sends nothing", async () => {
    goOffline();
    renderCard();

    const button = await screen.findByRole("button", {
      name: "Register for free",
    });

    expect(button).toBeDisabled();
    expect(
      screen.getByText("You're offline. Reconnect to register."),
    ).toBeInTheDocument();
    await userEvent.click(button);
    expect(api.register).not.toHaveBeenCalled();
  });

  it("switches 'Cancel registration' off with the reason, and keeps the ticket visible", async () => {
    api.getMine.mockResolvedValue(REGISTERED_WITH_TWO_SEATS);
    goOffline();
    renderCard();

    expect(await screen.findByText("ESEVT7K3Q9P")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cancel registration" }),
    ).toBeDisabled();
    expect(
      screen.getByText("You're offline. Reconnect to cancel."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View ticket" })).toBeEnabled();
  });

  it("shows no account error when the account could not be loaded for lack of a connection", async () => {
    getMe.mockRejectedValue(NETWORK_DOWN);
    goOffline();
    renderCard();

    expect(
      await screen.findByText("Registration needs a connection"),
    ).toBeInTheDocument();
    expect(screen.queryByText("We couldn't check your account")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Register for free" }),
    ).toBeDisabled();
    expect(screen.getByText("Reconnect to register.")).toBeInTheDocument();
  });

  it("keeps a user already known when a later refresh of the account gets no answer", async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    render(
      <QueryClientProvider client={client}>
        <PermissionProvider>
          <EventRegistrationCard event={event()} eventTitle="Summit" />
        </PermissionProvider>
      </QueryClientProvider>,
    );
    await screen.findByRole("button", { name: "Register for free" });

    getMe.mockRejectedValue(NETWORK_DOWN);
    await refreshEverything(client);
    expect(getMe).toHaveBeenCalledTimes(2);

    expect(
      screen.getByRole("button", { name: "Register for free" }),
    ).toBeEnabled();
    expect(screen.queryByText("We couldn't check your account")).toBeNull();
  });

  it("keeps showing the registration it already has when refreshing it fails for lack of a connection", async () => {
    api.getMine.mockResolvedValue(REGISTERED_WITH_TWO_SEATS);
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    render(
      <QueryClientProvider client={client}>
        <PermissionProvider>
          <EventRegistrationCard event={event()} eventTitle="Summit" />
        </PermissionProvider>
      </QueryClientProvider>,
    );
    await screen.findByText("ESEVT7K3Q9P");

    api.getMine.mockRejectedValue(NETWORK_DOWN);
    await refreshEverything(client);
    expect(api.getMine).toHaveBeenCalledTimes(2);

    expect(screen.getByText("ESEVT7K3Q9P")).toBeInTheDocument();
    expect(screen.queryByText("We couldn't load your registration")).toBeNull();
  });
});
