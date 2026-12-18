import { notificationDeadLetterService } from "@/src/features/notifications/server";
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

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// What the queues hold has its own tests: here the service is faked.
jest.mock("@/src/features/notifications/server", () => ({
  notificationDeadLetterService: { list: jest.fn() },
}));
const service = jest.mocked(notificationDeadLetterService);

const PATH = "/api/admin/notification-dead-letters";
const item = {
  channel: "push",
  notificationId: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
  type: "registration_confirmed",
  errorCode: "PUSH_REJECTED",
  attempts: 1,
  failedAt: "2026-12-18T10:00:00.000Z",
  expiresAt: "2026-12-25T10:00:00.000Z",
} as const;
const meta = { page: 1, pageSize: 10, total: 1 };

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.list.mockResolvedValue({ items: [item], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/notification-dead-letters", () => {
  it("answers a page of dead letters with its paging meta", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [item], meta });
  });

  it("is never kept by a cache: it is an admin-only answer", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("hands the service the defaults when nothing is asked", async () => {
    await call(GET, "GET", PATH);

    expect(service.list).toHaveBeenCalledWith({ page: 1, pageSize: 10 });
  });

  it("hands the service the parsed channel and page", async () => {
    await call(GET, "GET", PATH, {
      query: { channel: "in_app", page: "2", pageSize: "25" },
    });

    expect(service.list).toHaveBeenCalledWith({
      channel: "in_app",
      page: 2,
      pageSize: 25,
    });
  });

  it("never answers a field the contract does not name", async () => {
    service.list.mockResolvedValue({
      items: [{ ...item, title: "secret", endpoint: "https://push.example/x" }],
      meta,
    } as never);

    const res = await call(GET, "GET", PATH);

    const text = JSON.stringify(await body(res));
    expect(text).not.toContain("secret");
    expect(text).not.toContain("push.example");
  });

  it.each([
    ["an unknown channel", { channel: "email" }],
    ["page 0", { page: "0" }],
    ["a page size over 50", { pageSize: "100" }],
  ])("answers 400 for %s and reads nothing", async (_, query) => {
    const res = await call(GET, "GET", PATH, { query });

    expect(res.status).toBe(400);
    expect(service.list).not.toHaveBeenCalled();
  });

  it("answers 401 to a guest", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.list).not.toHaveBeenCalled();
  });

  it.each([
    ["an organizer", users.organizer],
    ["an attendee", users.user],
    [
      "a caller with only the email failure permission",
      userWith(["EMAIL_FAILURE_MANAGE"]),
    ],
  ])(
    "answers 403 to %s: only NOTIFICATION_FAILURE_MANAGE may read it",
    async (_, user) => {
      signInAs(user);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(403);
      expect(service.list).not.toHaveBeenCalled();
    },
  );

  it("answers 429 when the rate limit is hit", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(service.list).not.toHaveBeenCalled();
  });
});
