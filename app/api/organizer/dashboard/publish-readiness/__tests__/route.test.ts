import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { PublishReadinessDto } from "@/src/features/events";
import { eventService } from "@/src/features/events/server";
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
// What makes a draft ready is the checklist's rule (tested with the service): here it is faked.
jest.mock("@/src/features/events/server", () => ({
  eventService: { getNextDraftReadiness: jest.fn() },
}));
const service = jest.mocked(eventService);

const PATH = "/api/organizer/dashboard/publish-readiness";

const readiness: PublishReadinessDto = {
  event: {
    id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
    slug: "data-engineering-conference-2027",
    title: "Data Engineering Conference 2027",
    startAt: "2027-01-09T03:30:00.000Z",
    timezone: "Asia/Kolkata",
  },
  items: [
    {
      key: "details",
      title: "Event details",
      ok: true,
      description: "Dates, venue, capacity and ticket price are set.",
      action: null,
    },
    {
      key: "content",
      title: "Page content",
      ok: false,
      description: "The description is missing.",
      action: {
        label: "Write content",
        href: "/organizer/events/7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01/edit?step=content",
      },
    },
  ],
  summary: "Missing: content",
  canPublish: false,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.getNextDraftReadiness.mockResolvedValue(readiness);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/dashboard/publish-readiness", () => {
  it("answers the checklist of the draft closest to launch", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: readiness });
  });

  it("answers data null when no draft is waiting (still 200)", async () => {
    service.getNextDraftReadiness.mockResolvedValue(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: null });
  });

  it("answers canPublish true for a ready draft", async () => {
    const ready = { ...readiness, summary: null, canPublish: true };
    service.getNextDraftReadiness.mockResolvedValue(ready);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: ready });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller: the draft is the login's own, never chosen by the request", async () => {
    await call(GET, "GET", PATH, {
      query: { eventId: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01" },
    });

    expect(service.getNextDraftReadiness).toHaveBeenCalledWith(users.organizer);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getNextDraftReadiness).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an admin", users.admin],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getNextDraftReadiness).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service (an organizer who is not approved)", async () => {
    service.getNextDraftReadiness.mockRejectedValue(
      new ForbiddenError(
        "Your organizer account is waiting for admin approval",
        "ORGANIZER_NOT_VERIFIED",
      ),
    );

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(await body(res)).toMatchObject({
      error: { code: "ORGANIZER_NOT_VERIFIED" },
    });
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getNextDraftReadiness).not.toHaveBeenCalled();
  });
});
