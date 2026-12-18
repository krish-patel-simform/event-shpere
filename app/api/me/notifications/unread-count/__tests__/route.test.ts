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
import { GET } from "../route";

jest.mock("@/src/features/notifications/server", () => ({
  notificationService: { unreadCount: jest.fn() },
}));
const service = jest.mocked(notificationService);

const PATH = "/api/me/notifications/unread-count";

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.unreadCount.mockResolvedValue({ count: 4 });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/notifications/unread-count", () => {
  it("answers a guest 401", async () => {
    signInAs(null);

    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.unreadCount).not.toHaveBeenCalled();
  });

  it("answers someone without NOTIFICATION_VIEW 403", async () => {
    signInAs(userWith([]));

    expect((await call(GET, "GET", PATH)).status).toBe(403);
  });

  it("answers the signed-in user's count, never cached", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: { count: 4 } });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.unreadCount).toHaveBeenCalledWith(users.user);
  });

  it("answers 429 when the caller is over the rate limit", async () => {
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
  });
});
