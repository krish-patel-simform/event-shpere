import type { EarningsPayoutsSummaryDto } from "@/src/features/earnings";
import { earningsPayoutsService } from "@/src/features/earnings/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/earnings/server", () => ({
  earningsPayoutsService: { getSummary: jest.fn() },
}));
const service = jest.mocked(earningsPayoutsService);

const PATH = "/api/organizer/earnings/payouts/summary";

const summary: EarningsPayoutsSummaryDto = {
  recent: [],
  failedPayout: null,
  paidToBankCents: 100,
  paidCount: 1,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.getSummary.mockResolvedValue(summary);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/earnings/payouts/summary", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.getSummary).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.getSummary).not.toHaveBeenCalled();
  });

  it("answers an organizer their own summary, never cached, for the default period", async () => {
    signInAs(users.organizer);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: summary });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.getSummary).toHaveBeenCalledWith(users.organizer, {
      period: "30_days",
    });
  });

  it("passes the period it was asked for and refuses one it cannot answer", async () => {
    signInAs(users.organizer);

    await call(GET, "GET", `${PATH}?period=this_year`);
    expect(service.getSummary).toHaveBeenCalledWith(users.organizer, {
      period: "this_year",
    });

    expect((await call(GET, "GET", `${PATH}?period=custom`)).status).toBe(400);
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
  });
});
