import { assertRateLimit } from "@/src/core/http/rate-limit";
import { ConflictError, NotFoundError } from "@/src/core/http";
import { agendaService } from "@/src/features/agenda/server";
import {
  agendaItem,
  SESSION_A,
  SESSION_B,
} from "../../../../__fixtures__/agenda-dto";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../__fixtures__/route-test";
import { PUT } from "../route";

jest.mock("@/src/features/agenda/server", () => ({
  agendaService: { reorderAgenda: jest.fn() },
}));
const service = jest.mocked(agendaService);

const PATH = "/api/me/agenda/order";
const ranked = [
  { ...agendaItem, id: SESSION_B, position: 1 },
  { ...agendaItem, id: SESSION_A, position: 2 },
];

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.reorderAgenda.mockResolvedValue(ranked);
});
afterEach(() => jest.restoreAllMocks());

describe("PUT /api/me/agenda/order", () => {
  it("ranks the group: 200 with the sessions in their new order, never cached", async () => {
    const res = await call(PUT, "PUT", PATH, {
      body: { sessionIds: [SESSION_B, SESSION_A] },
    });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: ranked });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("hands the service the ids in the order sent and the signed-in user", async () => {
    await call(PUT, "PUT", PATH, {
      body: { sessionIds: [SESSION_B, SESSION_A] },
    });

    expect(service.reorderAgenda).toHaveBeenCalledWith(
      [SESSION_B, SESSION_A],
      users.user,
    );
  });

  it.each([
    ["no body", {}],
    ["one session (a clash has two or more)", { sessionIds: [SESSION_A] }],
    ["the same session twice", { sessionIds: [SESSION_A, SESSION_A] }],
    ["an id that is not a uuid", { sessionIds: [SESSION_A, "nope"] }],
    [
      "a position (the server assigns them)",
      { sessionIds: [SESSION_A, SESSION_B], positions: [2, 1] },
    ],
  ])("refuses %s (400) without asking the service", async (_name, payload) => {
    const res = await call(PUT, "PUT", PATH, { body: payload });

    expect(res.status).toBe(400);
    expect(service.reorderAgenda).not.toHaveBeenCalled();
  });

  it("answers 404 for a session that is not in the caller's agenda", async () => {
    service.reorderAgenda.mockRejectedValue(
      new NotFoundError("This session is not in your agenda"),
    );

    const res = await call(PUT, "PUT", PATH, {
      body: { sessionIds: [SESSION_A, SESSION_B] },
    });

    expect(res.status).toBe(404);
  });

  it("answers 409 NOT_A_CLASH_GROUP when the ids are not one group of overlapping sessions", async () => {
    service.reorderAgenda.mockRejectedValue(
      new ConflictError("NOT_A_CLASH_GROUP", "Not one group"),
    );

    const res = await call(PUT, "PUT", PATH, {
      body: { sessionIds: [SESSION_A, SESSION_B] },
    });

    expect(res.status).toBe(409);
    expect((await body(res)).error?.code).toBe("NOT_A_CLASH_GROUP");
  });

  it("refuses a guest (401) and a caller without SCHEDULE_MANAGE (403)", async () => {
    signInAs(null);
    expect(
      (
        await call(PUT, "PUT", PATH, {
          body: { sessionIds: [SESSION_A, SESSION_B] },
        })
      ).status,
    ).toBe(401);

    signInAs(userWith([]));
    expect(
      (
        await call(PUT, "PUT", PATH, {
          body: { sessionIds: [SESSION_A, SESSION_B] },
        })
      ).status,
    ).toBe(403);
    expect(service.reorderAgenda).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(PUT, "PUT", PATH, {
      body: { sessionIds: [SESSION_A, SESSION_B] },
    });

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.reorderAgenda).not.toHaveBeenCalled();
  });
});
