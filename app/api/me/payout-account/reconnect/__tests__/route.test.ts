import { ConflictError } from "@/src/core/http";
import type { PayoutAccountDto } from "@/src/features/payments";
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
  payoutAccountService: { reconnect: jest.fn() },
}));
const service = jest.mocked(payoutAccountService);

const PATH = "/api/me/payout-account/reconnect";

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

describe("POST /api/me/payout-account/reconnect", () => {
  it("answers a guest 401 and reconnects nothing", async () => {
    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(401);
    expect(service.reconnect).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "admin"] as const)(
    "answers a %s 403",
    async (role) => {
      signInAs(users[role]);

      const res = await call(POST, "POST", PATH);

      expect(res.status).toBe(403);
      expect(service.reconnect).not.toHaveBeenCalled();
    },
  );

  it("answers an organizer their account again, for the signed-in organizer only", async () => {
    signInAs(users.organizer);
    service.reconnect.mockResolvedValue(account);

    const res = await call(POST, "POST", PATH, {
      body: { organizerId: "99999999-9999-4999-8999-999999999999" },
    });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: account });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.reconnect).toHaveBeenCalledWith(users.organizer);
  });

  it("answers 409 when there is no account to connect again", async () => {
    signInAs(users.organizer);
    service.reconnect.mockRejectedValue(
      new ConflictError("ONBOARDING_NOT_STARTED", "No account"),
    );

    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(409);
    expect((await body(res)).error?.code).toBe("ONBOARDING_NOT_STARTED");
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(POST, "POST", PATH)).status).toBe(429);
    expect(service.reconnect).not.toHaveBeenCalled();
  });
});
