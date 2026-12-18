import { ConflictError, NotFoundError, RateLimitError } from "@/src/core/http";
import { announcementService } from "@/src/features/announcements/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../__fixtures__/route-test";
import { POST } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
jest.mock("@/src/features/announcements/server", () => ({
  announcementService: { send: jest.fn() },
}));
const service = jest.mocked(announcementService);

const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const PATH = `/api/events/${EVENT_ID}/announcements`;
const params = { eventId: EVENT_ID };
const payload = {
  title: "Doors open early",
  message: "At 8:00.",
  isUrgent: true,
};

const send = (overrides: Record<string, unknown> = {}, id = EVENT_ID) =>
  call(POST, "POST", PATH, {
    params: { eventId: id },
    body: { ...payload, ...overrides },
  });

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.send.mockResolvedValue({ recipients: 42 });
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/events/[eventId]/announcements", () => {
  it("sends the announcement and answers how many people were told", async () => {
    const res = await send();

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: { recipients: 42 } });
    expect(service.send).toHaveBeenCalledWith(
      EVENT_ID,
      payload,
      expect.objectContaining({ id: users.organizer.id }),
    );
  });

  it("fills the defaults: no message, not urgent", async () => {
    await call(POST, "POST", PATH, { params, body: { title: "Hello" } });

    expect(service.send).toHaveBeenCalledWith(
      EVENT_ID,
      { title: "Hello", message: "", isUrgent: false },
      expect.anything(),
    );
  });

  it("never takes the audience from the request: a userIds, type or eventId in the body is dropped", async () => {
    await send({
      userIds: ["someone"],
      type: "password_changed",
      eventId: "x",
    });

    const [, sent] = service.send.mock.calls[0];
    expect(Object.keys(sent).sort()).toEqual(["isUrgent", "message", "title"]);
  });

  it.each([
    ["no title", { title: undefined }],
    ["a blank title", { title: "  " }],
    ["a title over 100 characters", { title: "x".repeat(101) }],
    ["a message over 300 characters", { message: "x".repeat(301) }],
  ])("answers 400 for %s and sends nothing", async (_, overrides) => {
    const res = await send(overrides);

    expect(res.status).toBe(400);
    expect(service.send).not.toHaveBeenCalled();
  });

  it("answers 400 for an event id that is not an id and sends nothing", async () => {
    const res = await send({}, "not-an-id");

    expect(res.status).toBe(400);
    expect(service.send).not.toHaveBeenCalled();
  });

  it.each([
    ["404 for someone else's event", new NotFoundError("Event not found"), 404],
    [
      "409 for a draft",
      new ConflictError("EVENT_NOT_PUBLISHED", "Only a published event"),
      409,
    ],
    [
      "409 for an event that is over",
      new ConflictError("EVENT_ENDED", "This event is over"),
      409,
    ],
    [
      "429 when one was just sent (a double click)",
      new RateLimitError("Wait 15 seconds", 15),
      429,
    ],
  ])("answers %s", async (_, error, status) => {
    service.send.mockRejectedValue(error);

    const res = await send();

    expect(res.status).toBe(status);
  });

  it("answers 401 to a guest", async () => {
    signInAs(null);

    const res = await send();

    expect(res.status).toBe(401);
    expect(service.send).not.toHaveBeenCalled();
  });

  it.each([
    ["an attendee", users.user],
    ["an admin (platform-wide announcements are not built)", users.admin],
    ["a caller with only USER_VIEW", userWith(["USER_VIEW"])],
  ])("answers 403 to %s", async (_, user) => {
    signInAs(user);

    const res = await send();

    expect(res.status).toBe(403);
    expect(service.send).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit is hit", async () => {
    rateLimited();

    const res = await send();

    expect(res.status).toBe(429);
    expect(service.send).not.toHaveBeenCalled();
  });
});
