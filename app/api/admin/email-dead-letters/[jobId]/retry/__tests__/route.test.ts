import { NotFoundError } from "@/src/core/http";
import { emailDeadLetterService } from "@/src/features/email/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../../__fixtures__/route-test";
import { POST } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
jest.mock("@/src/features/email/server", () => ({
  emailDeadLetterService: { retry: jest.fn() },
}));
const service = jest.mocked(emailDeadLetterService);

const JOB_ID = "dead-42";
const PATH = `/api/admin/email-dead-letters/${JOB_ID}/retry`;
const params = { jobId: JOB_ID };

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.retry.mockResolvedValue({ id: JOB_ID, status: "retrying" });
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/admin/email-dead-letters/[jobId]/retry", () => {
  it("queues the retry and answers that it is retrying (not that it was sent)", async () => {
    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({
      data: { id: JOB_ID, status: "retrying" },
    });
    expect(service.retry).toHaveBeenCalledWith(JOB_ID);
  });

  it("needs no request body", async () => {
    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(200);
  });

  it("answers 404 when it is not in the dead letter queue", async () => {
    service.retry.mockRejectedValue(
      new NotFoundError("This email is not in the dead letter queue"),
    );

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(404);
  });

  it("answers 400 for a bad job id and retries nothing", async () => {
    const res = await call(POST, "POST", PATH, { params: { jobId: "bad:id" } });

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
  ])("answers 403 to %s: a retry sends an email", async (_, user) => {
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
