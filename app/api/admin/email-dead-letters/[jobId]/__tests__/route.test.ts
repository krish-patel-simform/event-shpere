import { NotFoundError } from "@/src/core/http";
import {
  deadLetterDetail,
  SETUP_TOKEN,
} from "@/src/features/email/__fixtures__/email-dead-letter";
import { emailDeadLetterService } from "@/src/features/email/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../__fixtures__/route-test";
import { DELETE, GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
jest.mock("@/src/features/email/server", () => ({
  emailDeadLetterService: { get: jest.fn(), discard: jest.fn() },
}));
const service = jest.mocked(emailDeadLetterService);

const JOB_ID = "dead-42";
const PATH = `/api/admin/email-dead-letters/${JOB_ID}`;
const params = { jobId: JOB_ID };
const notInQueue = () =>
  new NotFoundError("This email is not in the dead letter queue");

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.get.mockResolvedValue(deadLetterDetail);
  service.discard.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/email-dead-letters/[jobId]", () => {
  it("answers the detail of one dead letter", async () => {
    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: deadLetterDetail });
    expect(service.get).toHaveBeenCalledWith(JOB_ID);
  });

  it("never answers the one-time link", async () => {
    const res = await call(GET, "GET", PATH, { params });

    expect(JSON.stringify(await body(res))).not.toContain(SETUP_TOKEN);
  });

  it("is never kept by a cache", async () => {
    const res = await call(GET, "GET", PATH, { params });

    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("answers 404 when it is not in the dead letter queue", async () => {
    service.get.mockRejectedValue(notInQueue());

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(404);
    expect((await body(res)).error?.code).toBe("NOT_FOUND");
  });

  it.each(["bad:id", "has space", "../etc", "a".repeat(201)])(
    "answers 400 for the job id %p and never reaches the queue",
    async (jobId) => {
      const res = await call(GET, "GET", PATH, { params: { jobId } });

      expect(res.status).toBe(400);
      expect(service.get).not.toHaveBeenCalled();
    },
  );

  it("answers 401 to a guest and 403 without EMAIL_FAILURE_MANAGE", async () => {
    signInAs(null);
    expect((await call(GET, "GET", PATH, { params })).status).toBe(401);

    signInAs(userWith(["USER_VIEW"]));
    expect((await call(GET, "GET", PATH, { params })).status).toBe(403);
    expect(service.get).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/admin/email-dead-letters/[jobId]", () => {
  it("discards the dead letter and answers 204 with no body", async () => {
    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(service.discard).toHaveBeenCalledWith(JOB_ID);
  });

  it("answers 404 when it is not in the dead letter queue", async () => {
    service.discard.mockRejectedValue(notInQueue());

    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(404);
  });

  it("answers 400 for a bad job id and discards nothing", async () => {
    const res = await call(DELETE, "DELETE", PATH, {
      params: { jobId: "bad:id" },
    });

    expect(res.status).toBe(400);
    expect(service.discard).not.toHaveBeenCalled();
  });

  it("answers 401 to a guest and 403 without EMAIL_FAILURE_MANAGE", async () => {
    signInAs(null);
    expect((await call(DELETE, "DELETE", PATH, { params })).status).toBe(401);

    signInAs(users.organizer);
    expect((await call(DELETE, "DELETE", PATH, { params })).status).toBe(403);
    expect(service.discard).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit is hit", async () => {
    rateLimited();

    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(429);
    expect(service.discard).not.toHaveBeenCalled();
  });
});
