import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { TicketSalesDto } from "@/src/features/dashboard";
import { organizerDashboardService } from "@/src/features/dashboard/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// The grouping by day and the range rules are the service's and the repository's: here the
// service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  organizerDashboardService: { getTicketSales: jest.fn() },
}));
const service = jest.mocked(organizerDashboardService);

const PATH = "/api/organizer/dashboard/ticket-sales";

const sales: TicketSalesDto = {
  from: "2026-12-01",
  to: "2026-12-02",
  days: [
    { date: "2026-12-01", amountCents: 30000, tickets: 2 },
    { date: "2026-12-02", amountCents: 0, tickets: 0 },
  ],
  totalCents: 30000,
  totalTickets: 2,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.getTicketSales.mockResolvedValue(sales);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/dashboard/ticket-sales", () => {
  it("answers the days and the totals", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: sales });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service the range and the caller, and nothing else", async () => {
    await call(GET, "GET", PATH, {
      query: {
        from: "2026-12-01",
        to: "2026-12-02",
        organizerId: "someone-else",
      },
    });

    expect(service.getTicketSales).toHaveBeenCalledWith(
      { from: "2026-12-01", to: "2026-12-02" },
      users.organizer,
    );
  });

  it("passes an empty range when none is sent (the server's default applies)", async () => {
    await call(GET, "GET", PATH);

    expect(service.getTicketSales).toHaveBeenCalledWith({}, users.organizer);
  });

  it.each([
    ["only from", { from: "2026-12-01" }],
    ["from after to", { from: "2026-12-05", to: "2026-12-01" }],
    ["text that is not a day", { from: "soon", to: "2026-12-01" }],
    ["a range over 366 days", { from: "2025-01-01", to: "2026-12-01" }],
  ])(
    "answers 400 for %s and asks the service nothing",
    async (_name, query) => {
      const res = await call(GET, "GET", PATH, { query });

      expect(res.status).toBe(400);
      expect(service.getTicketSales).not.toHaveBeenCalled();
    },
  );

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getTicketSales).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an admin", users.admin],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getTicketSales).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.getTicketSales.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getTicketSales).not.toHaveBeenCalled();
  });
});
