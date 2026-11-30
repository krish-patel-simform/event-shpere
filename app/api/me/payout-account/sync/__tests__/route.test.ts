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
  payoutAccountService: { syncMyAccount: jest.fn() },
}));
const service = jest.mocked(payoutAccountService);

const PATH = "/api/me/payout-account/sync";

const account: PayoutAccountDto = {
  organizerId: "11111111-1111-4111-8111-111111111111",
  stripeAccountId: "acct_1Q•••8Hx2",
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: false,
  disabledReason: null,
  disconnectedAt: null,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/me/payout-account/sync", () => {
  it("answers a guest 401 and does not call Stripe", async () => {
    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(401);
    expect(service.syncMyAccount).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "admin"] as const)(
    "answers a %s 403",
    async (role) => {
      signInAs(users[role]);

      const res = await call(POST, "POST", PATH);

      expect(res.status).toBe(403);
      expect(service.syncMyAccount).not.toHaveBeenCalled();
    },
  );

  it("answers an organizer the fresh account, for the signed-in organizer only", async () => {
    signInAs(users.organizer);
    service.syncMyAccount.mockResolvedValue(account);

    const res = await call(POST, "POST", PATH, {
      body: { organizerId: "99999999-9999-4999-8999-999999999999" },
    });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: account });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.syncMyAccount).toHaveBeenCalledWith(users.organizer);
  });

  it("answers null when the organizer has not started", async () => {
    signInAs(users.organizer);
    service.syncMyAccount.mockResolvedValue(null);

    const res = await call(POST, "POST", PATH);

    expect(await body(res)).toEqual({ data: null });
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(POST, "POST", PATH)).status).toBe(429);
    expect(service.syncMyAccount).not.toHaveBeenCalled();
  });
});
