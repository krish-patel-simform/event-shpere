import { assertRateLimit } from "@/src/core/http/rate-limit";
import { ValidationError } from "@/src/core/http";
import {
  plannableSessionSchema,
  type PlannableSessionDto,
} from "@/src/features/agenda";
import { agendaService } from "@/src/features/agenda/server";
import { agendaItem } from "../../../__fixtures__/agenda-dto";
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

// Which events and sessions count (registered, not ended, in the window) is the service's and the
// repository's rule: here the service is faked.
jest.mock("@/src/features/agenda/server", () => ({
  agendaService: { listPlannableSessions: jest.fn() },
}));
const service = jest.mocked(agendaService);

const PATH = "/api/me/sessions";

// The schema drops the agenda-only fields (position, addedAt) from the item.
const plannable: PlannableSessionDto = plannableSessionSchema.parse({
  ...agendaItem,
  inAgenda: false,
});

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.listPlannableSessions.mockResolvedValue([plannable]);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/sessions", () => {
  it("answers the sessions the user can still plan, never cached", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [plannable] });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("asks for everything in the window when there is no query", async () => {
    await call(GET, "GET", PATH);

    expect(service.listPlannableSessions).toHaveBeenCalledWith({}, users.user);
  });

  it("hands the service a date, or a trimmed search, with the signed-in user", async () => {
    await call(GET, "GET", PATH, { query: { date: "2026-12-09" } });
    expect(service.listPlannableSessions).toHaveBeenLastCalledWith(
      { date: "2026-12-09" },
      users.user,
    );

    await call(GET, "GET", PATH, { query: { q: "  accessible " } });
    expect(service.listPlannableSessions).toHaveBeenLastCalledWith(
      { q: "accessible" },
      users.user,
    );
  });

  it.each([
    ["a date and a search together", { date: "2026-12-09", q: "a" }],
    ["a date that is not a day", { date: "2026-13-40" }],
    ["an empty search", { q: "   " }],
    ["a search over 100 characters", { q: "x".repeat(101) }],
  ])("refuses %s (400) without asking the service", async (_name, query) => {
    const res = await call(GET, "GET", PATH, { query });

    expect(res.status).toBe(400);
    expect(service.listPlannableSessions).not.toHaveBeenCalled();
  });

  it("passes on the service's 400 for a date outside today to one month ahead", async () => {
    service.listPlannableSessions.mockRejectedValue(
      new ValidationError("Date must be between 2026-12-07 and 2027-01-07"),
    );

    const res = await call(GET, "GET", PATH, { query: { date: "2030-01-01" } });

    expect(res.status).toBe(400);
  });

  it("refuses a guest (401) and a caller without SCHEDULE_MANAGE (403)", async () => {
    signInAs(null);
    expect((await call(GET, "GET", PATH)).status).toBe(401);

    signInAs(userWith([]));
    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.listPlannableSessions).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.listPlannableSessions).not.toHaveBeenCalled();
  });
});
