import type { EarningsBalanceDto } from "@/src/features/earnings";
import { earningsService } from "@/src/features/earnings/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/earnings/server", () => ({
  earningsService: { getBalance: jest.fn() },
}));
const service = jest.mocked(earningsService);

const PATH = "/api/organizer/earnings/balance";

const balance: EarningsBalanceDto = {
  account: {
    state: "active",
    disconnectedOn: null,
    scheduleLabel: "Daily",
    schedule: { interval: "daily", weeklyDay: null, monthlyDay: null },
    bankLabel: "STRIPE TEST BANK ••0009",
  },
  stripe: "ok",
  balance: {
    availableCents: 500,
    pendingCents: 11_945,
    inTransitCents: 0,
    owedToPlatformCents: 0,
    asOf: "2026-12-02T08:00:00.000Z",
  },
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.getBalance.mockResolvedValue(balance);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/earnings/balance", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.getBalance).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.getBalance).not.toHaveBeenCalled();
  });

  it("answers an organizer their own balance, never cached", async () => {
    signInAs(users.organizer);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: balance });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.getBalance).toHaveBeenCalledWith(users.organizer);
  });

  it("answers 200 with no figures when Stripe did not answer", async () => {
    signInAs(users.organizer);
    const unavailable: EarningsBalanceDto = {
      ...balance,
      stripe: "unavailable",
      balance: null,
    };
    service.getBalance.mockResolvedValue(unavailable);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: unavailable });
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.getBalance).not.toHaveBeenCalled();
  });
});
