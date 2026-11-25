import { PERMISSION } from "@/src/core/auth/permission-catalog";
import type { AdminPayoutAccountDto } from "@/src/features/payments";
import { payoutAccountService } from "@/src/features/payments/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/payments/server", () => ({
  payoutAccountService: { listForAdmin: jest.fn() },
}));
const service = jest.mocked(payoutAccountService);

const PATH = "/api/admin/payout-accounts";

const list: AdminPayoutAccountDto[] = [
  {
    organizerId: "11111111-1111-4111-8111-111111111111",
    stripeAccountId: "acct_1Q•••8Hx2",
    detailsSubmitted: true,
    transfersEnabled: true,
    payoutsEnabled: true,
    disabledReason: null,
    disconnectedAt: null,
    organizationName: "Acme Events",
    ownerName: "Ada Lovelace",
    email: "owner@acme.test",
  },
  {
    organizerId: "22222222-2222-4222-8222-222222222222",
    stripeAccountId: null,
    detailsSubmitted: false,
    transfersEnabled: false,
    payoutsEnabled: false,
    disabledReason: null,
    disconnectedAt: null,
    organizationName: "Beta Co",
    ownerName: "Bo Beta",
    email: "bo@beta.test",
  },
];

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.listForAdmin.mockResolvedValue(list);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/payout-accounts", () => {
  it("answers a guest 401 and reads nothing", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.listForAdmin).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403: every organizer's account is for an admin",
    async (role) => {
      signInAs(users[role]);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(403);
      expect(service.listForAdmin).not.toHaveBeenCalled();
    },
  );

  it("answers an admin the list, in a response no cache may keep", async () => {
    signInAs(users.admin);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: list });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("lets a user with only PAYMENT_VIEW_ALL in", async () => {
    signInAs(userWith([PERMISSION.PAYMENT_VIEW_ALL]));

    expect((await call(GET, "GET", PATH)).status).toBe(200);
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.admin);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.listForAdmin).not.toHaveBeenCalled();
  });
});
