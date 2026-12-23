import type { EventEarningsDto } from "@/src/features/earnings";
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
  earningsService: { listEventEarnings: jest.fn() },
}));
const service = jest.mocked(earningsService);

const PATH = "/api/organizer/earnings/events";

const row: EventEarningsDto = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  title: "DevFest",
  tickets: 2,
  seats: 1,
  salesCents: 10_000,
  refundedCents: 500,
  netCents: 9_500,
};
const meta = {
  page: 1,
  pageSize: 10,
  total: 1,
  totals: {
    tickets: 2,
    seats: 1,
    salesCents: 10_000,
    refundedCents: 500,
    netCents: 9_500,
  },
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.listEventEarnings.mockResolvedValue({ items: [row], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/earnings/events", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.listEventEarnings).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.listEventEarnings).not.toHaveBeenCalled();
  });

  it("answers an organizer one page with the totals, never cached, with the defaults", async () => {
    signInAs(users.organizer);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [row], meta });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.listEventEarnings).toHaveBeenCalledWith(users.organizer, {
      period: "30_days",
      page: 1,
      pageSize: 10,
    });
  });

  it("passes the period, search, page and page size it was asked for", async () => {
    signInAs(users.organizer);

    await call(
      GET,
      "GET",
      `${PATH}?period=all_time&search=%20summit%20&page=2&pageSize=25`,
    );

    expect(service.listEventEarnings).toHaveBeenCalledWith(users.organizer, {
      period: "all_time",
      search: "summit",
      page: 2,
      pageSize: 25,
    });
  });

  it("never reads an organizer id from the request", async () => {
    signInAs(users.organizer);

    await call(
      GET,
      "GET",
      `${PATH}?organizerId=00000000-0000-4000-8000-000000000000`,
    );

    expect(service.listEventEarnings).toHaveBeenCalledWith(users.organizer, {
      period: "30_days",
      page: 1,
      pageSize: 10,
    });
  });

  it.each([
    ["a period it cannot answer", "period=custom"],
    ["a page size that is not offered", "pageSize=7"],
    ["page 0", "page=0"],
    ["a search that is too long", `search=${"x".repeat(101)}`],
  ])("answers 400 for %s", async (_name, query) => {
    signInAs(users.organizer);

    expect((await call(GET, "GET", `${PATH}?${query}`)).status).toBe(400);
    expect(service.listEventEarnings).not.toHaveBeenCalled();
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.listEventEarnings).not.toHaveBeenCalled();
  });
});
