import type { EarningsOverviewDto } from "@/src/features/earnings";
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
  earningsService: { getOverview: jest.fn() },
}));
const service = jest.mocked(earningsService);

const PATH = "/api/organizer/earnings/overview";

const overview: EarningsOverviewDto = {
  summary: {
    salesCents: 10_000,
    paymentCount: 2,
    refundedCents: 0,
    refundCount: 0,
  },
  days: [{ date: "2026-12-01", count: 2, amountCents: 10_000 }],
  events: [],
  transactionCount: 2,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.getOverview.mockResolvedValue(overview);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/earnings/overview", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.getOverview).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.getOverview).not.toHaveBeenCalled();
  });

  it("answers an organizer their own figures, never cached, with the default period", async () => {
    signInAs(users.organizer);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: overview });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.getOverview).toHaveBeenCalledWith(users.organizer, {
      period: "30_days",
    });
  });

  it("passes the period it was asked for", async () => {
    signInAs(users.organizer);

    await call(GET, "GET", `${PATH}?period=all_time`);

    expect(service.getOverview).toHaveBeenCalledWith(users.organizer, {
      period: "all_time",
    });
  });

  it("never reads an organizer id from the request", async () => {
    signInAs(users.organizer);

    await call(
      GET,
      "GET",
      `${PATH}?period=7_days&organizerId=00000000-0000-4000-8000-000000000000`,
    );

    expect(service.getOverview).toHaveBeenCalledWith(users.organizer, {
      period: "7_days",
    });
  });

  it("answers 400 for a period it cannot answer", async () => {
    signInAs(users.organizer);

    expect((await call(GET, "GET", `${PATH}?period=custom`)).status).toBe(400);
    expect(service.getOverview).not.toHaveBeenCalled();
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.getOverview).not.toHaveBeenCalled();
  });
});
