import type { NotificationDto } from "@/src/features/notifications";
import { notificationService } from "@/src/features/notifications/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/notifications/server", () => ({
  notificationService: { listMine: jest.fn() },
}));
const service = jest.mocked(notificationService);

const PATH = "/api/me/notifications";

const item: NotificationDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
  type: "registration_confirmed",
  title: "You're registered for Cloud Native Day.",
  body: "",
  createdAt: "2026-12-17T09:00:00.000Z",
  readAt: null,
  isUrgent: false,
  action: { label: "View ticket", href: "/my-tickets" },
};
const meta = { page: 1, pageSize: 10, total: 1 };

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.listMine.mockResolvedValue({ items: [item], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/notifications", () => {
  it("answers a guest 401", async () => {
    signInAs(null);

    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.listMine).not.toHaveBeenCalled();
  });

  it("answers someone without NOTIFICATION_VIEW 403", async () => {
    signInAs(userWith([]));

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.listMine).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer", "admin"] as const)(
    "answers a %s their own page, never cached, with the defaults filled in",
    async (role) => {
      signInAs(users[role]);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({ data: [item], meta });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(service.listMine).toHaveBeenCalledWith(
        { filter: "all", page: 1, pageSize: 10 },
        users[role],
      );
    },
  );

  it("passes the filter and the page of the query to the service", async () => {
    await call(GET, "GET", `${PATH}?filter=unread&page=2&pageSize=25`);

    expect(service.listMine).toHaveBeenCalledWith(
      { filter: "unread", page: 2, pageSize: 25 },
      users.user,
    );
  });

  it("filters by one type", async () => {
    await call(GET, "GET", `${PATH}?filter=poll_opened`);

    expect(service.listMine).toHaveBeenCalledWith(
      expect.objectContaining({ filter: "poll_opened" }),
      users.user,
    );
  });

  it("never takes the user from the request: a userId in the query is ignored", async () => {
    await call(
      GET,
      "GET",
      `${PATH}?userId=9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f`,
    );

    const [query, actor] = service.listMine.mock.calls[0];
    expect(query).not.toHaveProperty("userId");
    expect(actor).toBe(users.user);
  });

  it.each([
    "filter=sessions",
    "page=0",
    "page=abc",
    "pageSize=7",
    "pageSize=500",
  ])("answers 400 for %s", async (query) => {
    const res = await call(GET, "GET", `${PATH}?${query}`);

    expect(res.status).toBe(400);
    expect(service.listMine).not.toHaveBeenCalled();
  });

  it("answers 500, not a bad body, when the service answers something that breaks the schema", async () => {
    service.listMine.mockResolvedValue({
      items: [
        { ...item, type: "weekly_summary" } as unknown as NotificationDto,
      ],
      meta,
    });

    expect((await call(GET, "GET", PATH)).status).toBe(500);
  });

  it("answers 429 when the caller is over the rate limit", async () => {
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.listMine).not.toHaveBeenCalled();
  });
});
