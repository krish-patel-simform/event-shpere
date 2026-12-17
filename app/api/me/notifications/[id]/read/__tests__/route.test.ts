import { NotFoundError } from "@/src/core/http";
import { notificationService } from "@/src/features/notifications/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../../__fixtures__/route-test";
import { PATCH } from "../route";

jest.mock("@/src/features/notifications/server", () => ({
  notificationService: { markRead: jest.fn() },
}));
const service = jest.mocked(notificationService);

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const path = (id: string) => `/api/me/notifications/${id}/read`;
const patch = (id: string) =>
  call(PATCH, "PATCH", path(id), { params: { id } });

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.markRead.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("PATCH /api/me/notifications/[id]/read", () => {
  it("answers a guest 401", async () => {
    signInAs(null);

    expect((await patch(ID)).status).toBe(401);
    expect(service.markRead).not.toHaveBeenCalled();
  });

  it("answers someone without NOTIFICATION_VIEW 403", async () => {
    signInAs(userWith([]));

    expect((await patch(ID)).status).toBe(403);
    expect(service.markRead).not.toHaveBeenCalled();
  });

  it("marks the notification read for the signed-in user: 204 and no body", async () => {
    const res = await patch(ID);

    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(service.markRead).toHaveBeenCalledWith(ID, users.user);
  });

  it("answers 404 for someone else's notification or one that does not exist", async () => {
    service.markRead.mockRejectedValue(
      new NotFoundError("Notification not found"),
    );

    const res = await patch(ID);

    expect(res.status).toBe(404);
    expect((await body(res)).error?.code).toBe("NOT_FOUND");
  });

  it.each(["abc", "123", "1;DROP"])(
    "answers 400 for the id %s, before the service is asked",
    async (id) => {
      expect((await patch(id)).status).toBe(400);
      expect(service.markRead).not.toHaveBeenCalled();
    },
  );

  it("answers 429 when the caller is over the rate limit", async () => {
    rateLimited();

    expect((await patch(ID)).status).toBe(429);
    expect(service.markRead).not.toHaveBeenCalled();
  });
});
