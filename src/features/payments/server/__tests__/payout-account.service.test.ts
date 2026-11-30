import type { OrganizerPayoutAccount } from "../../../../db/schemas";
import {
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
} from "../../../../core/http/errors";
import {
  createPayoutAccountService,
  type PayoutAccountServiceDeps,
} from "../payout-account.service";
import type { StripeAccount } from "../stripe-connect.gateway";

jest.mock("server-only", () => ({}));
jest.mock("../stripe-connect.gateway", () => ({}));
jest.mock("../payout-account.repository", () => ({}));
jest.mock("../../../../config/env", () => ({
  env: { APP_URL: "http://localhost:3000/" },
}));

const USER = { id: "user-1" };
const ORGANIZER_ID = "11111111-1111-4111-8111-111111111111";
const ACCOUNT_ID = "acct_1QxYzAbCdEf8Hx2";

const verifiedOrganizer = {
  organizerId: ORGANIZER_ID,
  organizationName: "Acme Events",
  email: "owner@acme.test",
  verifiedAt: new Date("2026-01-01T00:00:00Z"),
};

const row = (
  over: Partial<OrganizerPayoutAccount> = {},
): OrganizerPayoutAccount => ({
  id: "row-1",
  organizerId: ORGANIZER_ID,
  stripeAccountId: ACCOUNT_ID,
  detailsSubmitted: false,
  transfersEnabled: false,
  payoutsEnabled: false,
  disabledReason: null,
  disconnectedAt: null,
  closedAt: null,
  createdAt: new Date("2026-01-02T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
  ...over,
});

// Only what the mapper reads; the cast is the single place we fake a Stripe account.
const stripeAccount = (over: Record<string, unknown> = {}) =>
  ({
    id: ACCOUNT_ID,
    closed: false,
    requirements: { entries: [] },
    configuration: {
      recipient: {
        capabilities: {
          stripe_balance: {
            stripe_transfers: { status: "active", status_details: [] },
            payouts: { status: "active", status_details: [] },
          },
        },
      },
    },
    ...over,
  }) as unknown as StripeAccount;

const NOW = new Date("2026-11-30T10:00:00.000Z");

function setup() {
  const repository = {
    findOrganizerForOnboarding: jest.fn().mockResolvedValue(verifiedOrganizer),
    hasPaymentsInFlight: jest.fn().mockResolvedValue(false),
    findByOrganizerId: jest.fn().mockResolvedValue(null),
    countByOrganizerId: jest.fn().mockResolvedValue(0),
    findByStripeAccountId: jest.fn().mockResolvedValue(null),
    insertIfAbsent: jest.fn().mockResolvedValue(row()),
    setPaused: jest.fn().mockResolvedValue(row()),
    markClosed: jest.fn().mockResolvedValue(undefined),
    updateFlags: jest.fn().mockResolvedValue(row()),
    listForAdmin: jest.fn().mockResolvedValue([]),
  };
  const gateway = {
    createRecipientAccount: jest.fn().mockResolvedValue(stripeAccount()),
    createOnboardingLink: jest
      .fn()
      .mockResolvedValue("https://connect.stripe.test/setup/abc"),
    retrieveAccount: jest.fn().mockResolvedValue(stripeAccount()),
    createDashboardLink: jest
      .fn()
      .mockResolvedValue("https://connect.stripe.test/dashboard/abc"),
    closeAccount: jest.fn().mockResolvedValue(undefined),
  };
  const service = createPayoutAccountService({
    payoutAccountRepository:
      repository as unknown as PayoutAccountServiceDeps["payoutAccountRepository"],
    gateway: gateway as unknown as PayoutAccountServiceDeps["gateway"],
    appUrl: "http://localhost:3000/",
    now: () => NOW,
  });
  return { service, repository, gateway };
}

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("startOnboarding", () => {
  it("creates the Stripe account, saves it and returns the onboarding link", async () => {
    const { service, repository, gateway } = setup();

    const result = await service.startOnboarding(USER);

    expect(result).toEqual({ url: "https://connect.stripe.test/setup/abc" });
    expect(gateway.createRecipientAccount).toHaveBeenCalledWith({
      organizerId: ORGANIZER_ID,
      email: "owner@acme.test",
      displayName: "Acme Events",
      idempotencyKey: `payout-account:${ORGANIZER_ID}:0`,
    });
    expect(repository.insertIfAbsent).toHaveBeenCalledWith({
      organizerId: ORGANIZER_ID,
      stripeAccountId: ACCOUNT_ID,
    });
    expect(repository.updateFlags).toHaveBeenCalledTimes(1);
  });

  it("builds the return and refresh links from the app url without a double slash", async () => {
    const { service, gateway } = setup();

    await service.startOnboarding(USER);

    expect(gateway.createOnboardingLink).toHaveBeenCalledWith(ACCOUNT_ID, {
      returnUrl: "http://localhost:3000/organizer/payout?stripe=return",
      refreshUrl: "http://localhost:3000/organizer/payout?stripe=refresh",
    });
  });

  it("reuses the existing account and creates nothing on Stripe", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());

    await service.startOnboarding(USER);

    expect(gateway.createRecipientAccount).not.toHaveBeenCalled();
    expect(repository.insertIfAbsent).not.toHaveBeenCalled();
    expect(gateway.createOnboardingLink).toHaveBeenCalledWith(
      ACCOUNT_ID,
      expect.anything(),
    );
  });

  it("refuses a user who is not an organizer", async () => {
    const { service, repository, gateway } = setup();
    repository.findOrganizerForOnboarding.mockResolvedValue(null);

    await expect(service.startOnboarding(USER)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(gateway.createRecipientAccount).not.toHaveBeenCalled();
  });

  it("refuses an organizer who is not verified yet", async () => {
    const { service, repository, gateway } = setup();
    repository.findOrganizerForOnboarding.mockResolvedValue({
      ...verifiedOrganizer,
      verifiedAt: null,
    });

    await expect(service.startOnboarding(USER)).rejects.toMatchObject({
      code: "ORGANIZER_NOT_VERIFIED",
    });
    expect(gateway.createRecipientAccount).not.toHaveBeenCalled();
  });

  it("refuses to onboard a disconnected account: connect it again first", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(
      row({ disconnectedAt: new Date("2026-02-01T00:00:00Z") }),
    );

    await expect(service.startOnboarding(USER)).rejects.toMatchObject({
      code: "PAYOUT_ACCOUNT_DISCONNECTED",
    });
    expect(gateway.createOnboardingLink).not.toHaveBeenCalled();
  });

  it("makes a different idempotency key once the organizer already had an account", async () => {
    const { service, repository, gateway } = setup();
    repository.countByOrganizerId.mockResolvedValue(1);

    await service.startOnboarding(USER);

    expect(gateway.createRecipientAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `payout-account:${ORGANIZER_ID}:1`,
      }),
    );
  });

  it("hides a Stripe failure behind a generic 503", async () => {
    const { service, gateway } = setup();
    gateway.createRecipientAccount.mockRejectedValue(
      new Error("secret details from Stripe"),
    );

    const failure = service.startOnboarding(USER);

    await expect(failure).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(failure).rejects.toMatchObject({
      code: "STRIPE_UNAVAILABLE",
      message: expect.not.stringContaining("secret"),
    });
  });
});

describe("disconnect", () => {
  it("pauses the open account and touches nothing on Stripe", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());
    const pausedAt = new Date("2026-03-01T00:00:00Z");
    repository.setPaused.mockResolvedValue(row({ disconnectedAt: pausedAt }));

    const dto = await service.disconnect(USER);

    expect(repository.setPaused).toHaveBeenCalledWith("row-1", true);
    expect(dto.disconnectedAt).toBe(pausedAt.toISOString());
    expect(gateway.closeAccount).not.toHaveBeenCalled();
  });

  it("does nothing when it is already disconnected", async () => {
    const { service, repository } = setup();
    repository.findByOrganizerId.mockResolvedValue(
      row({ disconnectedAt: new Date("2026-03-01T00:00:00Z") }),
    );

    await service.disconnect(USER);

    expect(repository.setPaused).not.toHaveBeenCalled();
    // Nothing is paused, so there is nothing a buyer could be hurt by: no lookup needed.
    expect(repository.hasPaymentsInFlight).not.toHaveBeenCalled();
  });

  it("refuses with 409 while a buyer is paying, and pauses nothing", async () => {
    const { service, repository } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());
    repository.hasPaymentsInFlight.mockResolvedValue(true);

    await expect(service.disconnect(USER)).rejects.toMatchObject({
      code: "PAYMENTS_IN_FLIGHT",
    });

    expect(repository.hasPaymentsInFlight).toHaveBeenCalledWith(
      ORGANIZER_ID,
      NOW,
    );
    expect(repository.setPaused).not.toHaveBeenCalled();
  });

  it("refuses when there is no account to disconnect", async () => {
    const { service } = setup();

    await expect(service.disconnect(USER)).rejects.toMatchObject({
      code: "ONBOARDING_NOT_STARTED",
    });
  });

  it("refuses a user who is not an organizer", async () => {
    const { service, repository } = setup();
    repository.findOrganizerForOnboarding.mockResolvedValue(null);

    await expect(service.disconnect(USER)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("reconnect", () => {
  it("resumes the same Stripe account and reads its state, creating nothing new", async () => {
    const { service, repository, gateway } = setup();
    const paused = row({ disconnectedAt: new Date("2026-03-01T00:00:00Z") });
    repository.findByOrganizerId.mockResolvedValue(paused);
    repository.setPaused.mockResolvedValue(row());
    repository.updateFlags.mockResolvedValue(row({ detailsSubmitted: true }));

    const dto = await service.reconnect(USER);

    expect(repository.setPaused).toHaveBeenCalledWith("row-1", false);
    expect(gateway.retrieveAccount).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(gateway.createRecipientAccount).not.toHaveBeenCalled();
    expect(dto.disconnectedAt).toBeNull();
  });

  it("only reads Stripe when the account was not paused", async () => {
    const { service, repository } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());

    await service.reconnect(USER);

    expect(repository.setPaused).not.toHaveBeenCalled();
  });

  it("refuses when there is no account", async () => {
    const { service } = setup();

    await expect(service.reconnect(USER)).rejects.toMatchObject({
      code: "ONBOARDING_NOT_STARTED",
    });
  });

  it("refuses an organizer who is not verified", async () => {
    const { service, repository } = setup();
    repository.findOrganizerForOnboarding.mockResolvedValue({
      ...verifiedOrganizer,
      verifiedAt: null,
    });

    await expect(service.reconnect(USER)).rejects.toMatchObject({
      code: "ORGANIZER_NOT_VERIFIED",
    });
  });
});

describe("replace", () => {
  it("closes the old account, keeps its row as history and starts a new account", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());
    repository.countByOrganizerId.mockResolvedValue(1);
    gateway.createRecipientAccount.mockResolvedValue(
      stripeAccount({ id: "acct_NEW" }),
    );
    repository.insertIfAbsent.mockResolvedValue(
      row({ id: "row-2", stripeAccountId: "acct_NEW" }),
    );

    const result = await service.replace(USER);

    expect(gateway.closeAccount).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(repository.markClosed).toHaveBeenCalledWith("row-1");
    expect(gateway.createRecipientAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `payout-account:${ORGANIZER_ID}:1`,
      }),
    );
    expect(repository.insertIfAbsent).toHaveBeenCalledWith({
      organizerId: ORGANIZER_ID,
      stripeAccountId: "acct_NEW",
    });
    expect(gateway.createOnboardingLink).toHaveBeenCalledWith(
      "acct_NEW",
      expect.anything(),
    );
    expect(result).toEqual({ url: "https://connect.stripe.test/setup/abc" });
  });

  it("refuses with 409 while a buyer is paying, and does not close anything on Stripe", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());
    repository.hasPaymentsInFlight.mockResolvedValue(true);

    await expect(service.replace(USER)).rejects.toMatchObject({
      code: "PAYMENTS_IN_FLIGHT",
    });

    expect(repository.hasPaymentsInFlight).toHaveBeenCalledWith(
      ORGANIZER_ID,
      NOW,
    );
    expect(gateway.closeAccount).not.toHaveBeenCalled();
    expect(repository.markClosed).not.toHaveBeenCalled();
    expect(gateway.createRecipientAccount).not.toHaveBeenCalled();
  });

  it("asks about payments before it touches Stripe", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());
    repository.countByOrganizerId.mockResolvedValue(1);
    repository.insertIfAbsent.mockResolvedValue(
      row({ id: "row-2", stripeAccountId: "acct_NEW" }),
    );
    gateway.createRecipientAccount.mockResolvedValue(
      stripeAccount({ id: "acct_NEW" }),
    );

    await service.replace(USER);

    expect(
      repository.hasPaymentsInFlight.mock.invocationCallOrder[0],
    ).toBeLessThan(gateway.closeAccount.mock.invocationCallOrder[0]);
  });

  it("changes nothing when Stripe refuses to close the old account", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());
    gateway.closeAccount.mockRejectedValue(new Error("balance not zero"));

    await expect(service.replace(USER)).rejects.toBeInstanceOf(
      ServiceUnavailableError,
    );
    expect(repository.markClosed).not.toHaveBeenCalled();
    expect(gateway.createRecipientAccount).not.toHaveBeenCalled();
  });

  it("refuses when there is no account to replace", async () => {
    const { service, gateway } = setup();

    await expect(service.replace(USER)).rejects.toMatchObject({
      code: "ONBOARDING_NOT_STARTED",
    });
    expect(gateway.closeAccount).not.toHaveBeenCalled();
  });

  it("refuses an organizer who is not verified", async () => {
    const { service, repository, gateway } = setup();
    repository.findOrganizerForOnboarding.mockResolvedValue({
      ...verifiedOrganizer,
      verifiedAt: null,
    });

    await expect(service.replace(USER)).rejects.toMatchObject({
      code: "ORGANIZER_NOT_VERIFIED",
    });
    expect(gateway.closeAccount).not.toHaveBeenCalled();
  });
});

describe("getMyAccount", () => {
  it("is null before the organizer started", async () => {
    const { service } = setup();
    expect(await service.getMyAccount(USER)).toBeNull();
  });

  it("returns the account with a masked id, never the full one", async () => {
    const { service, repository } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());

    const dto = await service.getMyAccount(USER);

    expect(dto?.stripeAccountId).toBe("acct_1Q•••8Hx2");
    expect(JSON.stringify(dto)).not.toContain(ACCOUNT_ID);
  });

  it("finds the account of the organizer behind the session only", async () => {
    const { service, repository } = setup();

    await service.getMyAccount(USER);

    expect(repository.findOrganizerForOnboarding).toHaveBeenCalledWith(
      "user-1",
    );
    expect(repository.findByOrganizerId).toHaveBeenCalledWith(ORGANIZER_ID);
  });
});

describe("syncMyAccount", () => {
  it("copies Stripe's state into the row and returns the updated row", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());
    repository.updateFlags.mockResolvedValue(
      row({
        detailsSubmitted: true,
        transfersEnabled: true,
        payoutsEnabled: true,
      }),
    );

    const dto = await service.syncMyAccount(USER);

    expect(gateway.retrieveAccount).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(repository.updateFlags).toHaveBeenCalledWith(ACCOUNT_ID, {
      transfersEnabled: true,
      payoutsEnabled: true,
      detailsSubmitted: true,
      disabledReason: null,
      closed: false,
    });
    expect(dto).toMatchObject({
      transfersEnabled: true,
      detailsSubmitted: true,
    });
  });

  it("is null when the organizer never started, and does not call Stripe", async () => {
    const { service, gateway } = setup();

    expect(await service.syncMyAccount(USER)).toBeNull();
    expect(gateway.retrieveAccount).not.toHaveBeenCalled();
  });
});

describe("syncByStripeAccountId", () => {
  it("ignores an account we do not know", async () => {
    const { service, gateway } = setup();

    expect(await service.syncByStripeAccountId("acct_unknown")).toBe(false);
    expect(gateway.retrieveAccount).not.toHaveBeenCalled();
  });

  it("syncs a known account", async () => {
    const { service, repository } = setup();
    repository.findByStripeAccountId.mockResolvedValue(row());

    expect(await service.syncByStripeAccountId(ACCOUNT_ID)).toBe(true);
    expect(repository.updateFlags).toHaveBeenCalledTimes(1);
  });
});

describe("openDashboard", () => {
  it("refuses before onboarding started", async () => {
    const { service } = setup();

    await expect(service.openDashboard(USER)).rejects.toMatchObject({
      code: "ONBOARDING_NOT_STARTED",
    });
  });

  it("refuses while Stripe still waits for the organizer's details", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(row());
    repository.updateFlags.mockResolvedValue(row({ detailsSubmitted: false }));

    await expect(service.openDashboard(USER)).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(gateway.createDashboardLink).not.toHaveBeenCalled();
  });

  it("checks Stripe first, so a stale row does not block someone who finished", async () => {
    const { service, repository, gateway } = setup();
    repository.findByOrganizerId.mockResolvedValue(
      row({ detailsSubmitted: false }),
    );
    repository.updateFlags.mockResolvedValue(row({ detailsSubmitted: true }));

    const result = await service.openDashboard(USER);

    expect(gateway.retrieveAccount).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(result).toEqual({
      url: "https://connect.stripe.test/dashboard/abc",
    });
  });
});

describe("listForAdmin", () => {
  it("masks every account id and leaves unstarted organizers without one", async () => {
    const { service, repository } = setup();
    repository.listForAdmin.mockResolvedValue([
      {
        organizerId: ORGANIZER_ID,
        organizationName: "Acme Events",
        firstName: "Ada",
        lastName: "Lovelace",
        email: "owner@acme.test",
        stripeAccountId: ACCOUNT_ID,
        detailsSubmitted: true,
        transfersEnabled: true,
        payoutsEnabled: true,
        disabledReason: null,
        disconnectedAt: null,
      },
      {
        organizerId: "22222222-2222-4222-8222-222222222222",
        organizationName: "Beta Co",
        firstName: "Bo",
        lastName: "Beta",
        email: "bo@beta.test",
        stripeAccountId: null,
        detailsSubmitted: false,
        transfersEnabled: false,
        payoutsEnabled: false,
        disabledReason: null,
        disconnectedAt: null,
      },
    ]);

    const list = await service.listForAdmin();

    expect(list[0]).toMatchObject({
      stripeAccountId: "acct_1Q•••8Hx2",
      ownerName: "Ada Lovelace",
    });
    expect(list[1].stripeAccountId).toBeNull();
    expect(JSON.stringify(list)).not.toContain(ACCOUNT_ID);
  });
});
