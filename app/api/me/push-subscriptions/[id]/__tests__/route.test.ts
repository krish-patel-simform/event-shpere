import { NotFoundError } from "@/src/core/http";
import { pushSubscriptionService } from "@/src/features/notifications/server";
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

jest.mock("@/src/features/notifications/server", () => ({
  pushSubscriptionService: { remove: jest.fn() },
}));
const service = jest.mocked(pushSubscriptionService);

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const path = (id: string) => `/api/me/push-subscriptions/${id}`;
const del = (id: string) =>
  call(DELETE, "DELETE", path(id), { params: { id } });

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.remove.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("DELETE /api/me/push-subscriptions/[id]", () => {
  it("answers a guest 401", async () => {
    signInAs(null);

    expect((await del(ID)).status).toBe(401);
    expect(service.remove).not.toHaveBeenCalled();
  });

  it("answers someone without NOTIFICATION_VIEW 403", async () => {
    signInAs(userWith([]));

    expect((await del(ID)).status).toBe(403);
    expect(service.remove).not.toHaveBeenCalled();
  });

  it("removes the device for the signed-in user: 204 and no body", async () => {
    const res = await del(ID);

    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(service.remove).toHaveBeenCalledWith(ID, users.user);
  });

  it("answers 404 for someone else's device or one that does not exist", async () => {
    service.remove.mockRejectedValue(new NotFoundError("Device not found"));

    const res = await del(ID);

    expect(res.status).toBe(404);
    expect((await body(res)).error?.code).toBe("NOT_FOUND");
  });

  it.each(["abc", "123", "1;DROP"])(
    "answers 400 for the id %s, before the service is asked",
    async (id) => {
      expect((await del(id)).status).toBe(400);
      expect(service.remove).not.toHaveBeenCalled();
    },
  );

  it("answers 429 when the caller is over the rate limit", async () => {
    rateLimited();

    expect((await del(ID)).status).toBe(429);
    expect(service.remove).not.toHaveBeenCalled();
  });
});
