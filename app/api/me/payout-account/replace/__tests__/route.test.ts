import { ConflictError, ServiceUnavailableError } from "@/src/core/http";
import { payoutAccountService } from "@/src/features/payments/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { POST } from "../route";

jest.mock("@/src/features/payments/server", () => ({
  payoutAccountService: { replace: jest.fn() },
}));
const service = jest.mocked(payoutAccountService);

const PATH = "/api/me/payout-account/replace";
const link = { url: "https://connect.stripe.com/setup/new" };

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/me/payout-account/replace", () => {
  it("answers a guest 401 and closes nothing", async () => {
    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(401);
    expect(service.replace).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "admin"] as const)(
    "answers a %s 403 and closes nothing",
    async (role) => {
      signInAs(users[role]);

      const res = await call(POST, "POST", PATH);

      expect(res.status).toBe(403);
      expect(service.replace).not.toHaveBeenCalled();
    },
  );

  it("answers an organizer the new account's URL, never cached, for the signed-in organizer only", async () => {
    signInAs(users.organizer);
    service.replace.mockResolvedValue(link);

    const res = await call(POST, "POST", PATH, {
      body: { organizerId: "99999999-9999-4999-8999-999999999999" },
    });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: link });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.replace).toHaveBeenCalledWith(users.organizer);
  });

  it("answers 409 when there is no account to replace", async () => {
    signInAs(users.organizer);
    service.replace.mockRejectedValue(
      new ConflictError("ONBOARDING_NOT_STARTED", "No account"),
    );

    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(409);
  });

  it("answers 503 when Stripe cannot close the account", async () => {
    signInAs(users.organizer);
    service.replace.mockRejectedValue(
      new ServiceUnavailableError("STRIPE_UNAVAILABLE", "Try again"),
    );

    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(503);
    expect((await body(res)).error?.code).toBe("STRIPE_UNAVAILABLE");
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(POST, "POST", PATH)).status).toBe(429);
    expect(service.replace).not.toHaveBeenCalled();
  });
});
