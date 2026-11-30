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
  payoutAccountService: { openDashboard: jest.fn() },
}));
const service = jest.mocked(payoutAccountService);

const PATH = "/api/me/payout-account/dashboard-link";
const link = { url: "https://connect.stripe.com/express/abc" };

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/me/payout-account/dashboard-link", () => {
  it("answers a guest 401", async () => {
    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(401);
    expect(service.openDashboard).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "admin"] as const)(
    "answers a %s 403",
    async (role) => {
      signInAs(users[role]);

      const res = await call(POST, "POST", PATH);

      expect(res.status).toBe(403);
      expect(service.openDashboard).not.toHaveBeenCalled();
    },
  );

  it("answers an organizer the dashboard URL, never cached", async () => {
    signInAs(users.organizer);
    service.openDashboard.mockResolvedValue(link);

    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: link });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.openDashboard).toHaveBeenCalledWith(users.organizer);
  });

  it("answers 409 ONBOARDING_INCOMPLETE from the service", async () => {
    signInAs(users.organizer);
    service.openDashboard.mockRejectedValue(
      new ConflictError("ONBOARDING_INCOMPLETE", "Finish setup first"),
    );

    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(409);
    expect((await body(res)).error?.code).toBe("ONBOARDING_INCOMPLETE");
  });

  it("answers 503 STRIPE_UNAVAILABLE from the service", async () => {
    signInAs(users.organizer);
    service.openDashboard.mockRejectedValue(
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
    expect(service.openDashboard).not.toHaveBeenCalled();
  });
});
