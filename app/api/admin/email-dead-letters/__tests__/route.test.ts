import { deadLetterListItem } from "@/src/features/email/__fixtures__/email-dead-letter";
import { emailDeadLetterService } from "@/src/features/email/server";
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
// What the queue holds has its own tests: here the service is faked.
jest.mock("@/src/features/email/server", () => ({
  emailDeadLetterService: { list: jest.fn() },
}));
const service = jest.mocked(emailDeadLetterService);

const PATH = "/api/admin/email-dead-letters";
const meta = { page: 1, pageSize: 10, total: 1 };

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.list.mockResolvedValue({ items: [deadLetterListItem], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/email-dead-letters", () => {
  it("answers a page of dead letters with its paging meta", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [deadLetterListItem], meta });
  });

  it("is never kept by a cache: it is an admin-only answer", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service the defaults when nothing is asked", async () => {
    await call(GET, "GET", PATH);

    expect(service.list).toHaveBeenCalledWith({ page: 1, pageSize: 10 });
  });

  it("hands the service the parsed page and page size", async () => {
    await call(GET, "GET", PATH, { query: { page: "3", pageSize: "25" } });

    expect(service.list).toHaveBeenCalledWith({ page: 3, pageSize: 25 });
  });

  it.each([
    ["page 0", { page: "0" }],
    ["a page size over 50", { pageSize: "100" }],
    ["a page that is not a number", { page: "abc" }],
  ])("answers 400 for %s and never reaches the service", async (_, query) => {
    const res = await call(GET, "GET", PATH, { query });

    expect(res.status).toBe(400);
    expect((await body(res)).error?.code).toBe("VALIDATION_ERROR");
    expect(service.list).not.toHaveBeenCalled();
  });

  it("answers an empty list when nothing failed", async () => {
    service.list.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 10, total: 0 },
    });

    const res = await call(GET, "GET", PATH);

    expect((await body(res)).data).toEqual([]);
  });

  it("answers 401 to a guest", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.list).not.toHaveBeenCalled();
  });

  it.each([
    ["an organizer", users.organizer],
    ["a user", users.user],
    ["a caller with other admin permissions", userWith(["USER_VIEW"])],
  ])(
    "answers 403 to %s: only EMAIL_FAILURE_MANAGE may read it",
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

  it("answers 500 without details when the queue fails", async () => {
    service.list.mockRejectedValue(new Error("Redis connection refused"));

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(500);
    expect(JSON.stringify(await body(res))).not.toContain("Redis");
  });
});
