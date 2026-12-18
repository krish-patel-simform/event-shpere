import { env } from "@/src/config/env";
import { notificationRetentionService } from "@/src/features/notifications/server";
import {
  body,
  call,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// The cleanup has its own tests: faked here. The secret check is the REAL one, with a known
// secret, because "who may call this" is exactly what this route decides.
jest.mock("@/src/config/env", () => {
  const actual = jest.requireActual("@/src/config/env");
  return { ...actual, env: { ...actual.env } };
});
const settings = env as { CRON_SECRET: string | undefined };
jest.mock("@/src/features/notifications/server", () => ({
  notificationRetentionService: { cleanOld: jest.fn() },
}));
const service = jest.mocked(notificationRetentionService);

const PATH = "/api/cron/notifications/clean-old";
const SECRET = "a-long-random-cron-secret-123";

const callCron = (authorization?: string) =>
  call(GET, "GET", PATH, {
    headers: authorization ? { authorization } : undefined,
  });

beforeEach(() => {
  resetRouteMocks();
  signInAs(null); // Vercel Cron has no session
  settings.CRON_SECRET = SECRET;
  service.cleanOld.mockResolvedValue({ removed: 12 });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/cron/notifications/clean-old", () => {
  it("cleans for the call with the right secret, without any session, and answers only a count", async () => {
    const res = await callCron(`Bearer ${SECRET}`);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: { removed: 12 } });
    expect(service.cleanOld).toHaveBeenCalledTimes(1);
  });

  it("answers 401 without the header and deletes nothing", async () => {
    const res = await callCron();

    expect(res.status).toBe(401);
    expect(service.cleanOld).not.toHaveBeenCalled();
  });

  it("answers 401 for a wrong secret and deletes nothing", async () => {
    const res = await callCron("Bearer not-the-secret-at-all-000");

    expect(res.status).toBe(401);
    expect(service.cleanOld).not.toHaveBeenCalled();
  });

  it("is not opened by a signed-in admin: a session is not the credential", async () => {
    signInAs(users.admin);

    const res = await callCron();

    expect(res.status).toBe(401);
    expect(service.cleanOld).not.toHaveBeenCalled();
  });

  it("answers 503 when no secret is configured, and never deletes", async () => {
    settings.CRON_SECRET = undefined;

    const res = await callCron(`Bearer ${SECRET}`);

    expect(res.status).toBe(503);
    expect(service.cleanOld).not.toHaveBeenCalled();
  });

  it("answers a non-2xx when the cleanup itself breaks, so the failure is visible", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    service.cleanOld.mockRejectedValue(new Error("db down"));

    const res = await callCron(`Bearer ${SECRET}`);

    expect(res.status).toBeGreaterThanOrEqual(500);
  });
});
