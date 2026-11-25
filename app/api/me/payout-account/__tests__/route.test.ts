import { ConflictError, ForbiddenError } from "@/src/core/http";
import type { PayoutAccountDto } from "@/src/features/payments";
import { payoutAccountService } from "@/src/features/payments/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../__fixtures__/route-test";
import { DELETE, GET, POST } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// The service's rules have their own tests: faked here.
jest.mock("@/src/features/payments/server", () => ({
  payoutAccountService: {
    getMyAccount: jest.fn(),
    startOnboarding: jest.fn(),
    disconnect: jest.fn(),
  },
}));
const service = jest.mocked(payoutAccountService);

const PATH = "/api/me/payout-account";

const account: PayoutAccountDto = {
  organizerId: "11111111-1111-4111-8111-111111111111",
  stripeAccountId: "acct_1Q•••8Hx2",
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disabledReason: null,
  disconnectedAt: null,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/payout-account", () => {
  it("answers a guest 401 and reads nothing", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getMyAccount).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "admin"] as const)(
    "answers a %s 403: only an organizer has a payout account",
    async (role) => {
      signInAs(users[role]);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(403);
      expect(service.getMyAccount).not.toHaveBeenCalled();
    },
  );

  it("answers an organizer their own account, in a response no cache may keep", async () => {
    signInAs(users.organizer);
    service.getMyAccount.mockResolvedValue(account);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: account });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.getMyAccount).toHaveBeenCalledWith(users.organizer);
  });

  it("answers null when the organizer has not started", async () => {
    signInAs(users.organizer);
    service.getMyAccount.mockResolvedValue(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: null });
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.getMyAccount).not.toHaveBeenCalled();
  });
});

describe("POST /api/me/payout-account", () => {
  const link = { url: "https://connect.stripe.com/setup/abc" };

  it("answers a guest 401 and starts nothing", async () => {
    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(401);
    expect(service.startOnboarding).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "admin"] as const)(
    "answers a %s 403 and starts nothing",
    async (role) => {
      signInAs(users[role]);

      const res = await call(POST, "POST", PATH);

      expect(res.status).toBe(403);
      expect(service.startOnboarding).not.toHaveBeenCalled();
    },
  );

  it("answers an organizer Stripe's URL, never cached", async () => {
    signInAs(users.organizer);
    service.startOnboarding.mockResolvedValue(link);

    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: link });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("never lets the body choose whose account it is", async () => {
    signInAs(users.organizer);
    service.startOnboarding.mockResolvedValue(link);

    await call(POST, "POST", PATH, {
      body: { organizerId: "99999999-9999-4999-8999-999999999999" },
    });

    expect(service.startOnboarding).toHaveBeenCalledTimes(1);
    expect(service.startOnboarding).toHaveBeenCalledWith(users.organizer);
  });

  it("answers 403 ORGANIZER_NOT_VERIFIED from the service", async () => {
    signInAs(users.organizer);
    service.startOnboarding.mockRejectedValue(
      new ForbiddenError("Not verified", "ORGANIZER_NOT_VERIFIED"),
    );

    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(403);
    expect((await body(res)).error?.code).toBe("ORGANIZER_NOT_VERIFIED");
  });

  it("answers 409 PAYOUT_ACCOUNT_DISCONNECTED from the service", async () => {
    signInAs(users.organizer);
    service.startOnboarding.mockRejectedValue(
      new ConflictError("PAYOUT_ACCOUNT_DISCONNECTED", "Disconnected"),
    );

    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(409);
    expect((await body(res)).error?.code).toBe("PAYOUT_ACCOUNT_DISCONNECTED");
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(POST, "POST", PATH)).status).toBe(429);
    expect(service.startOnboarding).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/me/payout-account", () => {
  it("answers a guest 401 and disconnects nothing", async () => {
    const res = await call(DELETE, "DELETE", PATH);

    expect(res.status).toBe(401);
    expect(service.disconnect).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "admin"] as const)(
    "answers a %s 403",
    async (role) => {
      signInAs(users[role]);

      const res = await call(DELETE, "DELETE", PATH);

      expect(res.status).toBe(403);
      expect(service.disconnect).not.toHaveBeenCalled();
    },
  );

  it("answers an organizer their paused account, for the signed-in organizer only", async () => {
    signInAs(users.organizer);
    const paused = { ...account, disconnectedAt: "2026-03-01T00:00:00.000Z" };
    service.disconnect.mockResolvedValue(paused);

    const res = await call(DELETE, "DELETE", PATH, {
      body: { organizerId: "99999999-9999-4999-8999-999999999999" },
    });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: paused });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.disconnect).toHaveBeenCalledWith(users.organizer);
  });

  it("answers 409 when there is no account to disconnect", async () => {
    signInAs(users.organizer);
    service.disconnect.mockRejectedValue(
      new ConflictError("ONBOARDING_NOT_STARTED", "No account"),
    );

    const res = await call(DELETE, "DELETE", PATH);

    expect(res.status).toBe(409);
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(DELETE, "DELETE", PATH)).status).toBe(429);
    expect(service.disconnect).not.toHaveBeenCalled();
  });
});
