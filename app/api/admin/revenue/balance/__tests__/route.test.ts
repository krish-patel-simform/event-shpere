import type { RevenueBalanceDto } from "@/src/features/platform-revenue";
import { revenueStripeService } from "@/src/features/platform-revenue/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/platform-revenue/server", () => ({
  revenueStripeService: { getBalance: jest.fn() },
}));
const service = jest.mocked(revenueStripeService);

const PATH = "/api/admin/revenue/balance";

const balance: RevenueBalanceDto = {
  stripe: "ok",
  balances: {
    availableCents: 321,
    pendingCents: -117,
    inTransitCents: 0,
    inTransitArrivesAt: null,
  },
  failedPayout: null,
  scheduleLabel: "Daily",
  schedule: { interval: "daily", weeklyDay: null, monthlyDay: null },
  asOf: "2026-12-02T09:56:05.878Z",
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.getBalance.mockResolvedValue(balance);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/revenue/balance", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.getBalance).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403",
    async (role) => {
      signInAs(users[role]);

      expect((await call(GET, "GET", PATH)).status).toBe(403);
      expect(service.getBalance).not.toHaveBeenCalled();
    },
  );

  it("answers an admin the platform balance, never cached", async () => {
    signInAs(users.admin);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: balance });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("answers 200 with no figures when Stripe did not answer", async () => {
    signInAs(users.admin);
    const unavailable: RevenueBalanceDto = {
      ...balance,
      stripe: "unavailable",
      balances: null,
    };
    service.getBalance.mockResolvedValue(unavailable);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: unavailable });
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.admin);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.getBalance).not.toHaveBeenCalled();
  });
});
