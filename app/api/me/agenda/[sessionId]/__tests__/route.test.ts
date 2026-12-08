import { assertRateLimit } from "@/src/core/http/rate-limit";
import { ConflictError, NotFoundError } from "@/src/core/http";
import { agendaService } from "@/src/features/agenda/server";
import { calendarService } from "@/src/features/calendar/server";
import { SESSION_A } from "../../../../__fixtures__/agenda-dto";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../__fixtures__/route-test";
import { DELETE } from "../route";

jest.mock("@/src/features/agenda/server", () => ({
  agendaService: { removeFromAgenda: jest.fn() },
}));
jest.mock("@/src/features/calendar/server", () => ({
  calendarService: { removeSessionEvents: jest.fn() },
}));
const service = jest.mocked(agendaService);
const calendar = jest.mocked(calendarService);

const path = (id: string) => `/api/me/agenda/${id}`;

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.removeFromAgenda.mockResolvedValue(undefined);
  calendar.removeSessionEvents.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("DELETE /api/me/agenda/[sessionId]", () => {
  it("removes the session for the signed-in user: 204 and no body", async () => {
    const res = await call(DELETE, "DELETE", path(SESSION_A), {
      params: { sessionId: SESSION_A },
    });

    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(service.removeFromAgenda).toHaveBeenCalledWith(
      SESSION_A,
      users.user,
    );
  });

  it("then deletes that session's event from the user's Google Calendar (same user, same session)", async () => {
    await call(DELETE, "DELETE", path(SESSION_A), {
      params: { sessionId: SESSION_A },
    });

    expect(calendar.removeSessionEvents).toHaveBeenCalledWith(users.user, [
      SESSION_A,
    ]);
    const [removed] = service.removeFromAgenda.mock.invocationCallOrder;
    const [google] = calendar.removeSessionEvents.mock.invocationCallOrder;
    expect(removed).toBeLessThan(google);
  });

  it("leaves Google alone when the agenda refused the removal", async () => {
    service.removeFromAgenda.mockRejectedValue(
      new NotFoundError("This session is not in your agenda"),
    );

    await call(DELETE, "DELETE", path(SESSION_A), {
      params: { sessionId: SESSION_A },
    });

    expect(calendar.removeSessionEvents).not.toHaveBeenCalled();
  });

  it("refuses an id that is not a uuid (400) without asking the service", async () => {
    const res = await call(DELETE, "DELETE", path("nope"), {
      params: { sessionId: "nope" },
    });

    expect(res.status).toBe(400);
    expect(service.removeFromAgenda).not.toHaveBeenCalled();
  });

  it("answers 404 for a session that is not in the caller's agenda", async () => {
    service.removeFromAgenda.mockRejectedValue(
      new NotFoundError("This session is not in your agenda"),
    );

    const res = await call(DELETE, "DELETE", path(SESSION_A), {
      params: { sessionId: SESSION_A },
    });

    expect(res.status).toBe(404);
  });

  it("answers 409 EVENT_ENDED once the event is over", async () => {
    service.removeFromAgenda.mockRejectedValue(
      new ConflictError("EVENT_ENDED", "The event has ended"),
    );

    const res = await call(DELETE, "DELETE", path(SESSION_A), {
      params: { sessionId: SESSION_A },
    });

    expect(res.status).toBe(409);
    expect((await body(res)).error?.code).toBe("EVENT_ENDED");
  });

  it("refuses a guest (401) and a caller without SCHEDULE_MANAGE (403)", async () => {
    signInAs(null);
    expect(
      (
        await call(DELETE, "DELETE", path(SESSION_A), {
          params: { sessionId: SESSION_A },
        })
      ).status,
    ).toBe(401);

    signInAs(userWith([]));
    expect(
      (
        await call(DELETE, "DELETE", path(SESSION_A), {
          params: { sessionId: SESSION_A },
        })
      ).status,
    ).toBe(403);
    expect(service.removeFromAgenda).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(DELETE, "DELETE", path(SESSION_A), {
      params: { sessionId: SESSION_A },
    });

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.removeFromAgenda).not.toHaveBeenCalled();
  });
});
