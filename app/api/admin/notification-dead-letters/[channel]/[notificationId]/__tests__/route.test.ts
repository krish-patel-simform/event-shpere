import { NotFoundError } from "@/src/core/http";
import { notificationDeadLetterService } from "@/src/features/notifications/server";
import {
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../../__fixtures__/route-test";
import { DELETE } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
jest.mock("@/src/features/notifications/server", () => ({
  notificationDeadLetterService: { discard: jest.fn() },
}));
const service = jest.mocked(notificationDeadLetterService);

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const PATH = `/api/admin/notification-dead-letters/in_app/${ID}`;
const params = { channel: "in_app", notificationId: ID };

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.discard.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("DELETE /api/admin/notification-dead-letters/[channel]/[notificationId]", () => {
  it("discards the dead letter and answers 204", async () => {
    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(204);
    expect(service.discard).toHaveBeenCalledWith({
      channel: "in_app",
      notificationId: ID,
    });
  });

  it("answers 404 when it is not in the queue", async () => {
    service.discard.mockRejectedValue(
      new NotFoundError("This notification is not in the dead letter queue"),
    );

    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(404);
  });

  it("answers 400 for a bad id and discards nothing", async () => {
    const res = await call(DELETE, "DELETE", PATH, {
      params: { channel: "in_app", notificationId: "bad" },
    });

    expect(res.status).toBe(400);
    expect(service.discard).not.toHaveBeenCalled();
  });

  it("answers 401 to a guest", async () => {
    signInAs(null);

    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.discard).not.toHaveBeenCalled();
  });

  it.each([
    ["an organizer", users.organizer],
    [
      "a caller with only the email failure permission",
      userWith(["EMAIL_FAILURE_MANAGE"]),
    ],
  ])("answers 403 to %s", async (_, user) => {
    signInAs(user);

    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(403);
    expect(service.discard).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit is hit", async () => {
    rateLimited();

    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(429);
    expect(service.discard).not.toHaveBeenCalled();
  });
});
