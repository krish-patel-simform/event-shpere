import { notificationService } from "@/src/features/notifications/server";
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

jest.mock("@/src/features/notifications/server", () => ({
  notificationService: { markAllRead: jest.fn() },
}));
const service = jest.mocked(notificationService);

const PATH = "/api/me/notifications/read-all";

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.markAllRead.mockResolvedValue({ updated: 3 });
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/me/notifications/read-all", () => {
  it("answers a guest 401", async () => {
    signInAs(null);

    expect((await call(POST, "POST", PATH)).status).toBe(401);
    expect(service.markAllRead).not.toHaveBeenCalled();
  });

  it("answers someone without NOTIFICATION_VIEW 403", async () => {
    signInAs(userWith([]));

    expect((await call(POST, "POST", PATH)).status).toBe(403);
    expect(service.markAllRead).not.toHaveBeenCalled();
  });

  it("marks the signed-in user's notifications and says how many", async () => {
    const res = await call(POST, "POST", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: { updated: 3 } });
    expect(service.markAllRead).toHaveBeenCalledWith(users.user);
  });

  it("answers 429 when the caller is over the rate limit", async () => {
    rateLimited();

    expect((await call(POST, "POST", PATH)).status).toBe(429);
    expect(service.markAllRead).not.toHaveBeenCalled();
  });
});
