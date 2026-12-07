import { assertRateLimit } from "@/src/core/http/rate-limit";
import { ConflictError, NotFoundError } from "@/src/core/http";
import { agendaService } from "@/src/features/agenda/server";
import { agendaItem, SESSION_A } from "../../../__fixtures__/agenda-dto";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../__fixtures__/route-test";
import { GET, POST } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts. Which sessions are
// allowed, the clash rule and the day's rows are the service's and the repository's rules: here
// the service is faked.
jest.mock("@/src/features/agenda/server", () => ({
  agendaService: { listAgenda: jest.fn(), addToAgenda: jest.fn() },
}));
const service = jest.mocked(agendaService);

const PATH = "/api/me/agenda";

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.listAgenda.mockResolvedValue([agendaItem]);
  service.addToAgenda.mockResolvedValue({ item: agendaItem, created: true });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/agenda", () => {
  it("answers the agenda of the day, and keeps it out of every cache", async () => {
    const res = await call(GET, "GET", PATH, { query: { date: "2026-12-09" } });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [agendaItem] });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("hands the service the parsed date and the signed-in user, nothing else", async () => {
    await call(GET, "GET", PATH, { query: { date: "2026-12-09" } });

    expect(service.listAgenda).toHaveBeenCalledWith(
      { date: "2026-12-09" },
      users.user,
    );
  });

  it("asks for the whole agenda when there is no date", async () => {
    await call(GET, "GET", PATH);

    expect(service.listAgenda).toHaveBeenCalledWith({}, users.user);
  });

  it("ignores a userId in the query: whose agenda it is comes from the login", async () => {
    await call(GET, "GET", PATH, {
      query: { date: "2026-12-09", userId: "someone-else" },
    });

    expect(service.listAgenda.mock.calls[0][1]).toBe(users.user);
  });

  it.each([
    ["a date that is not a day", { date: "2026-02-31" }],
    ["text for a date", { date: "tomorrow" }],
  ])("refuses %s (400) without asking the service", async (_name, query) => {
    const res = await call(GET, "GET", PATH, { query });

    expect(res.status).toBe(400);
    expect(service.listAgenda).not.toHaveBeenCalled();
  });

  it("refuses a guest (401)", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH, { query: { date: "2026-12-09" } });

    expect(res.status).toBe(401);
    expect(service.listAgenda).not.toHaveBeenCalled();
  });

  it("refuses a caller without SCHEDULE_MANAGE (403)", async () => {
    signInAs(userWith([]));

    const res = await call(GET, "GET", PATH, { query: { date: "2026-12-09" } });

    expect(res.status).toBe(403);
    expect(service.listAgenda).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH, { query: { date: "2026-12-09" } });

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.listAgenda).not.toHaveBeenCalled();
  });

  it("answers a 500 as the error envelope when the answer does not match the contract", async () => {
    service.listAgenda.mockResolvedValue([{ ...agendaItem, position: 0 }]);

    const res = await call(GET, "GET", PATH, { query: { date: "2026-12-09" } });

    expect(res.status).toBe(500);
  });
});

describe("POST /api/me/agenda", () => {
  it("adds a session: 201 with the item", async () => {
    const res = await call(POST, "POST", PATH, {
      body: { sessionId: SESSION_A },
    });

    expect(res.status).toBe(201);
    expect(await body(res)).toEqual({ data: agendaItem });
    expect(service.addToAgenda).toHaveBeenCalledWith(SESSION_A, users.user);
  });

  it("answers 200 with the same item when it was already in the agenda", async () => {
    service.addToAgenda.mockResolvedValue({ item: agendaItem, created: false });

    const res = await call(POST, "POST", PATH, {
      body: { sessionId: SESSION_A },
    });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: agendaItem });
  });

  it.each([
    ["a body without a session id", {}],
    ["a session id that is not a uuid", { sessionId: "nope" }],
    [
      "a userId (the user is the login's)",
      { sessionId: SESSION_A, userId: SESSION_A },
    ],
    ["a position", { sessionId: SESSION_A, position: 1 }],
  ])("refuses %s (400) without asking the service", async (_name, payload) => {
    const res = await call(POST, "POST", PATH, { body: payload });

    expect(res.status).toBe(400);
    expect(service.addToAgenda).not.toHaveBeenCalled();
  });

  it("refuses a body that is not JSON (400)", async () => {
    const res = await call(POST, "POST", PATH, {
      headers: { "content-type": "application/json" },
    });

    expect(res.status).toBe(400);
  });

  it("passes on a 404 and the 409 rules of the service", async () => {
    service.addToAgenda.mockRejectedValueOnce(
      new NotFoundError("Session not found"),
    );
    expect(
      (await call(POST, "POST", PATH, { body: { sessionId: SESSION_A } }))
        .status,
    ).toBe(404);

    service.addToAgenda.mockRejectedValueOnce(
      new ConflictError("SESSION_OVER", "This session is already over"),
    );
    const res = await call(POST, "POST", PATH, {
      body: { sessionId: SESSION_A },
    });
    expect(res.status).toBe(409);
    expect((await body(res)).error?.code).toBe("SESSION_OVER");
  });

  it("refuses a guest (401) and a caller without SCHEDULE_MANAGE (403)", async () => {
    signInAs(null);
    expect(
      (await call(POST, "POST", PATH, { body: { sessionId: SESSION_A } }))
        .status,
    ).toBe(401);

    signInAs(userWith([]));
    expect(
      (await call(POST, "POST", PATH, { body: { sessionId: SESSION_A } }))
        .status,
    ).toBe(403);
    expect(service.addToAgenda).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(POST, "POST", PATH, {
      body: { sessionId: SESSION_A },
    });

    expect(res.status).toBe(429);
    expect(service.addToAgenda).not.toHaveBeenCalled();
  });
});
