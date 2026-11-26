import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../../../core/http/errors";
import {
  createPaymentMethodService,
  type PaymentMethodServiceDeps,
} from "../payment-method.service";
import { MAX_SAVED_CARDS } from "../../schemas/payment-method.schema";

jest.mock("server-only", () => ({}));
jest.mock("../stripe-payment-method.gateway", () => ({}));
jest.mock("../stripe-customer.service", () => ({}));

const ME = { id: "user-1" };
const MY_CUSTOMER = "cus_mine";
const CARD = {
  id: "pm_card1",
  brand: "visa",
  last4: "4242",
  expMonth: 12,
  expYear: 2030,
};

const cards = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ ...CARD, id: `pm_card${i}` }));

function setup() {
  const customers = {
    getOrCreateStripeCustomer: jest.fn().mockResolvedValue(MY_CUSTOMER),
    findStripeCustomerId: jest.fn().mockResolvedValue(MY_CUSTOMER),
  };
  const gateway = {
    createSetupIntent: jest.fn().mockResolvedValue("seti_secret_123"),
    listCards: jest.fn().mockResolvedValue([CARD]),
    retrievePaymentMethodOwner: jest
      .fn()
      .mockResolvedValue({ id: CARD.id, customerId: MY_CUSTOMER }),
    detachPaymentMethod: jest.fn().mockResolvedValue(undefined),
    retrieveSetupResult: jest.fn().mockResolvedValue({
      customerId: MY_CUSTOMER,
      paymentMethodId: "pm_new",
      succeeded: true,
    }),
  };
  const service = createPaymentMethodService({
    customers: customers as unknown as PaymentMethodServiceDeps["customers"],
    gateway: gateway as unknown as PaymentMethodServiceDeps["gateway"],
  });
  return { service, customers, gateway };
}

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("listCards", () => {
  it("returns the cards of the user's own Customer", async () => {
    const { service, gateway } = setup();

    await expect(service.listCards(ME)).resolves.toEqual([CARD]);
    expect(gateway.listCards).toHaveBeenCalledWith(MY_CUSTOMER);
  });

  it("answers an empty list without creating a Customer when the user has none", async () => {
    const { service, customers, gateway } = setup();
    customers.findStripeCustomerId.mockResolvedValue(null);

    await expect(service.listCards(ME)).resolves.toEqual([]);

    expect(customers.getOrCreateStripeCustomer).not.toHaveBeenCalled();
    expect(gateway.listCards).not.toHaveBeenCalled();
  });

  it("maps a Stripe failure to a generic 503", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockRejectedValue(new Error("secret detail"));

    await expect(service.listCards(ME)).rejects.toBeInstanceOf(
      ServiceUnavailableError,
    );
  });
});

describe("startAddingCard", () => {
  it("makes sure the Customer exists and returns only the client secret", async () => {
    const { service, customers, gateway } = setup();

    await expect(service.startAddingCard(ME)).resolves.toEqual({
      clientSecret: "seti_secret_123",
    });

    expect(customers.getOrCreateStripeCustomer).toHaveBeenCalledWith(ME.id);
    expect(gateway.createSetupIntent).toHaveBeenCalledWith(MY_CUSTOMER);
  });

  it("refuses at the card limit with 409 CARD_LIMIT_REACHED and creates no SetupIntent", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue(cards(MAX_SAVED_CARDS));

    await expect(service.startAddingCard(ME)).rejects.toMatchObject({
      code: "CARD_LIMIT_REACHED",
    });
    await expect(service.startAddingCard(ME)).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(gateway.createSetupIntent).not.toHaveBeenCalled();
  });

  it("still allows one more card just under the limit", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue(cards(MAX_SAVED_CARDS - 1));

    await expect(service.startAddingCard(ME)).resolves.toBeDefined();
    expect(gateway.createSetupIntent).toHaveBeenCalledTimes(1);
  });
});

describe("removeCard", () => {
  it("detaches a card that belongs to the user's Customer", async () => {
    const { service, gateway } = setup();

    await expect(service.removeCard(ME, CARD.id)).resolves.toBeUndefined();

    expect(gateway.detachPaymentMethod).toHaveBeenCalledWith(CARD.id);
  });

  it("answers 404 and detaches nothing for someone else's card", async () => {
    const { service, gateway } = setup();
    gateway.retrievePaymentMethodOwner.mockResolvedValue({
      id: CARD.id,
      customerId: "cus_someone_else",
    });

    await expect(service.removeCard(ME, CARD.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(gateway.detachPaymentMethod).not.toHaveBeenCalled();
  });

  it("answers the same 404 for an id Stripe does not know", async () => {
    const { service, gateway } = setup();
    gateway.retrievePaymentMethodOwner.mockResolvedValue(null);

    await expect(service.removeCard(ME, "pm_unknown")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(gateway.detachPaymentMethod).not.toHaveBeenCalled();
  });

  it("answers 404 for a card that is attached to no Customer", async () => {
    const { service, gateway } = setup();
    gateway.retrievePaymentMethodOwner.mockResolvedValue({
      id: CARD.id,
      customerId: null,
    });

    await expect(service.removeCard(ME, CARD.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(gateway.detachPaymentMethod).not.toHaveBeenCalled();
  });

  it("answers 404 for a user with no Customer, without calling Stripe", async () => {
    const { service, customers, gateway } = setup();
    customers.findStripeCustomerId.mockResolvedValue(null);

    await expect(service.removeCard(ME, CARD.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(gateway.retrievePaymentMethodOwner).not.toHaveBeenCalled();
  });
});

// A saved card as Stripe's gateway returns it, fingerprint included.
const stripeCard = (over: Record<string, unknown> = {}) => ({
  ...CARD,
  fingerprint: "fp_aaa",
  ...over,
});

describe("listCards: duplicates", () => {
  it("never sends the fingerprint out", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue([stripeCard()]);

    const [card] = await service.listCards(ME);

    expect(card).toEqual(CARD);
    expect(card).not.toHaveProperty("fingerprint");
  });

  it("shows only the newest of several copies of one card number", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue([
      stripeCard({ id: "pm_newest" }),
      stripeCard({ id: "pm_older" }),
      stripeCard({ id: "pm_other", fingerprint: "fp_bbb" }),
    ]);

    const ids = (await service.listCards(ME)).map((c) => c.id);

    expect(ids).toEqual(["pm_newest", "pm_other"]);
  });

  it("never merges cards that have no fingerprint", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue([
      stripeCard({ id: "pm_1", fingerprint: null }),
      stripeCard({ id: "pm_2", fingerprint: null }),
    ]);

    await expect(service.listCards(ME)).resolves.toHaveLength(2);
  });
});

describe("completeAddingCard", () => {
  const SETUP = "seti_abc123";

  it("keeps a card nobody else has: saved", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue([
      stripeCard({ id: "pm_new" }),
      stripeCard({ id: "pm_old", fingerprint: "fp_other" }),
    ]);

    await expect(service.completeAddingCard(ME, SETUP)).resolves.toEqual({
      outcome: "saved",
    });
    expect(gateway.detachPaymentMethod).not.toHaveBeenCalled();
  });

  it("removes the new copy and answers 409 CARD_ALREADY_SAVED for the same card and expiry", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue([
      stripeCard({ id: "pm_new" }),
      stripeCard({ id: "pm_old" }),
    ]);

    const result = service.completeAddingCard(ME, SETUP);

    await expect(result).rejects.toBeInstanceOf(ConflictError);
    await expect(result).rejects.toMatchObject({ code: "CARD_ALREADY_SAVED" });
    expect(gateway.detachPaymentMethod).toHaveBeenCalledTimes(1);
    expect(gateway.detachPaymentMethod).toHaveBeenCalledWith("pm_new");
  });

  it("keeps the new card and removes the old one when the same number has a later expiry (renewed)", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue([
      stripeCard({ id: "pm_new", expYear: 2032 }),
      stripeCard({ id: "pm_old", expYear: 2030 }),
    ]);

    await expect(service.completeAddingCard(ME, SETUP)).resolves.toEqual({
      outcome: "renewed",
    });
    expect(gateway.detachPaymentMethod).toHaveBeenCalledTimes(1);
    expect(gateway.detachPaymentMethod).toHaveBeenCalledWith("pm_old");
  });

  it("treats an older expiry on the new copy as already saved", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue([
      stripeCard({ id: "pm_new", expYear: 2028 }),
      stripeCard({ id: "pm_old", expYear: 2030 }),
    ]);

    await expect(
      service.completeAddingCard(ME, SETUP),
    ).rejects.toMatchObject({ code: "CARD_ALREADY_SAVED" });
    expect(gateway.detachPaymentMethod).toHaveBeenCalledWith("pm_new");
  });

  it("keeps a card with no fingerprint: it cannot be compared", async () => {
    const { service, gateway } = setup();
    gateway.listCards.mockResolvedValue([
      stripeCard({ id: "pm_new", fingerprint: null }),
      stripeCard({ id: "pm_old", fingerprint: null }),
    ]);

    await expect(service.completeAddingCard(ME, SETUP)).resolves.toEqual({
      outcome: "saved",
    });
    expect(gateway.detachPaymentMethod).not.toHaveBeenCalled();
  });

  it("answers 404 and touches nothing for someone else's setup", async () => {
    const { service, gateway } = setup();
    gateway.retrieveSetupResult.mockResolvedValue({
      customerId: "cus_someone_else",
      paymentMethodId: "pm_new",
      succeeded: true,
    });

    await expect(
      service.completeAddingCard(ME, SETUP),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(gateway.listCards).not.toHaveBeenCalled();
    expect(gateway.detachPaymentMethod).not.toHaveBeenCalled();
  });

  it("answers 404 for a setup id Stripe does not know", async () => {
    const { service, gateway } = setup();
    gateway.retrieveSetupResult.mockResolvedValue(null);

    await expect(
      service.completeAddingCard(ME, SETUP),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("answers 409 SETUP_NOT_COMPLETE for a setup that has not finished", async () => {
    const { service, gateway } = setup();
    gateway.retrieveSetupResult.mockResolvedValue({
      customerId: MY_CUSTOMER,
      paymentMethodId: null,
      succeeded: false,
    });

    await expect(
      service.completeAddingCard(ME, SETUP),
    ).rejects.toMatchObject({ code: "SETUP_NOT_COMPLETE" });
  });

  it("answers 404 for a user with no Customer, without calling Stripe", async () => {
    const { service, customers, gateway } = setup();
    customers.findStripeCustomerId.mockResolvedValue(null);

    await expect(
      service.completeAddingCard(ME, SETUP),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(gateway.retrieveSetupResult).not.toHaveBeenCalled();
  });
});
