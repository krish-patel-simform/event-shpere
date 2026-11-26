import {
  NotFoundError,
  ServiceUnavailableError,
} from "../../../../core/http/errors";
import {
  createStripeCustomerService,
  type StripeCustomerServiceDeps,
} from "../stripe-customer.service";

jest.mock("server-only", () => ({}));
jest.mock("../stripe-customer.gateway", () => ({}));
jest.mock("../stripe-customer.repository", () => ({}));

const USER_ID = "user-1";

const user = (stripeCustomerId: string | null = null) => ({
  email: "asha@example.test",
  firstName: "Asha",
  lastName: "Rao",
  stripeCustomerId,
});

function setup() {
  const repository = {
    findUserForCustomer: jest.fn().mockResolvedValue(user()),
    claimCustomerId: jest.fn().mockResolvedValue(true),
  };
  const gateway = {
    createCustomer: jest.fn().mockResolvedValue("cus_new"),
  };
  const service = createStripeCustomerService({
    repository:
      repository as unknown as StripeCustomerServiceDeps["repository"],
    gateway: gateway as unknown as StripeCustomerServiceDeps["gateway"],
  });
  return { service, repository, gateway };
}

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("getOrCreateStripeCustomer", () => {
  it("creates the Customer once, saves it and returns its id", async () => {
    const { service, repository, gateway } = setup();

    await expect(service.getOrCreateStripeCustomer(USER_ID)).resolves.toBe(
      "cus_new",
    );

    expect(gateway.createCustomer).toHaveBeenCalledWith({
      userId: USER_ID,
      email: "asha@example.test",
      name: "Asha Rao",
      idempotencyKey: `customer:${USER_ID}`,
    });
    expect(repository.claimCustomerId).toHaveBeenCalledWith(USER_ID, "cus_new");
  });

  it("makes no Stripe call when the user already has a Customer", async () => {
    const { service, repository, gateway } = setup();
    repository.findUserForCustomer.mockResolvedValue(user("cus_old"));

    await expect(service.getOrCreateStripeCustomer(USER_ID)).resolves.toBe(
      "cus_old",
    );

    expect(gateway.createCustomer).not.toHaveBeenCalled();
    expect(repository.claimCustomerId).not.toHaveBeenCalled();
  });

  it("uses the id another request saved first when the conditional update loses the race", async () => {
    const { service, repository } = setup();
    repository.findUserForCustomer
      .mockResolvedValueOnce(user())
      .mockResolvedValueOnce(user("cus_winner"));
    repository.claimCustomerId.mockResolvedValue(false);

    await expect(service.getOrCreateStripeCustomer(USER_ID)).resolves.toBe(
      "cus_winner",
    );
  });

  it("two parallel first calls end with one stored id", async () => {
    // A tiny in-memory "database" with the same rule as the SQL: write only while empty.
    let stored: string | null = null;
    const { service, repository, gateway } = setup();
    repository.findUserForCustomer.mockImplementation(async () => user(stored));
    repository.claimCustomerId.mockImplementation(
      async (_userId: string, id: string) => {
        if (stored) return false;
        stored = id;
        return true;
      },
    );
    // Stripe's idempotency key makes both calls answer with the same Customer.
    gateway.createCustomer.mockResolvedValue("cus_same");

    const [a, b] = await Promise.all([
      service.getOrCreateStripeCustomer(USER_ID),
      service.getOrCreateStripeCustomer(USER_ID),
    ]);

    expect(a).toBe("cus_same");
    expect(b).toBe("cus_same");
    expect(stored).toBe("cus_same");
    // Both reached the write; the conditional update let only the first one store its id.
    expect(repository.claimCustomerId).toHaveBeenCalledTimes(2);
  });

  it("answers 404 for a user that does not exist", async () => {
    const { service, repository, gateway } = setup();
    repository.findUserForCustomer.mockResolvedValue(null);

    await expect(
      service.getOrCreateStripeCustomer(USER_ID),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(gateway.createCustomer).not.toHaveBeenCalled();
  });

  it("maps a Stripe failure to a generic 503 and stores nothing", async () => {
    const { service, repository, gateway } = setup();
    gateway.createCustomer.mockRejectedValue(new Error("boom: secret detail"));

    const result = service.getOrCreateStripeCustomer(USER_ID);

    await expect(result).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(result).rejects.not.toThrow(/secret detail/);
    expect(repository.claimCustomerId).not.toHaveBeenCalled();
  });
});

describe("ensureCustomer", () => {
  it("creates the Customer for the signed-in user and returns nothing", async () => {
    const { service, gateway } = setup();

    await expect(
      service.ensureCustomer({ id: USER_ID }),
    ).resolves.toBeUndefined();

    expect(gateway.createCustomer).toHaveBeenCalledTimes(1);
  });
});
