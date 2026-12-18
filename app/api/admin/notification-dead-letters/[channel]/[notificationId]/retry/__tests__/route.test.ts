import { ConflictError, NotFoundError } from "@/src/core/http";
import { notificationDeadLetterService } from "@/src/features/notifications/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../../../__fixtures__/route-test";
import { POST } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
jest.mock("@/src/features/notifications/server", () => ({
  notificationDeadLetterService: { retry: jest.fn() },
}));
const service = jest.mocked(notificationDeadLetterService);

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const PATH = `/api/admin/notification-dead-letters/push/${ID}/retry`;
const params = { channel: "push", notificationId: ID };

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.retry.mockResolvedValue({
    channel: "push",
    notificationId: ID,
    status: "retrying",
  });
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/admin/notification-dead-letters/[channel]/[notificationId]/retry", () => {
  it("queues the retry and answers that it is retrying (not that it was delivered)", async () => {
    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({
      data: { channel: "push", notificationId: ID, status: "retrying" },
    });
    expect(service.retry).toHaveBeenCalledWith({
      channel: "push",
      notificationId: ID,
    });
  });

  it("answers 404 when it is not in the dead letter queue", async () => {
    service.retry.mockRejectedValue(
      new NotFoundError("This notification is not in the dead letter queue"),
    );

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(404);
  });

  it("answers 409 NOTIFICATION_NOT_FOUND when the notification was deleted", async () => {
    service.retry.mockRejectedValue(
      new ConflictError("NOTIFICATION_NOT_FOUND", "It no longer exists."),
    );

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(409);
    expect(JSON.stringify(await body(res))).toContain("NOTIFICATION_NOT_FOUND");
  });

  it.each([
    ["an unknown channel", { channel: "email", notificationId: ID }],
    ["a malformed id", { channel: "push", notificationId: "push-1" }],
  ])("answers 400 for %s and retries nothing", async (_, bad) => {
    const res = await call(POST, "POST", PATH, { params: bad });

    expect(res.status).toBe(400);
    expect(service.retry).not.toHaveBeenCalled();
  });

  it("answers 401 to a guest", async () => {
    signInAs(null);

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.retry).not.toHaveBeenCalled();
  });

  it.each([
    ["an organizer", users.organizer],
    ["a caller who may only view users", userWith(["USER_VIEW"])],
  ])("answers 403 to %s: a retry delivers a notification", async (_, user) => {
    signInAs(user);

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(403);
    expect(service.retry).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit is hit", async () => {
    rateLimited();

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(429);
    expect(service.retry).not.toHaveBeenCalled();
  });
});
