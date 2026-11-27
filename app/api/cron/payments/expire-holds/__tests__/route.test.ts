import { env } from "@/src/config/env";
import { paymentHoldSweepService } from "@/src/features/payments/server";
import {
  body,
  call,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// The sweep's rules have their own tests: faked here. The secret check is the REAL one, with a
// known secret, because "who may call this" is exactly what this route decides.
// The real settings with one known secret: a plain object, so a test can change the secret.
jest.mock("@/src/config/env", () => {
  const actual = jest.requireActual("@/src/config/env");
  return { ...actual, env: { ...actual.env } };
});
const settings = env as { CRON_SECRET: string | undefined };
jest.mock("@/src/features/payments/server", () => ({
  paymentHoldSweepService: { sweepExpiredHolds: jest.fn() },
}));
const service = jest.mocked(paymentHoldSweepService);

const PATH = "/api/cron/payments/expire-holds";
const SECRET = "a-long-random-cron-secret-123";
const result = { found: 4, released: 2, settled: 1, skipped: 1, failed: 0 };

const callCron = (authorization?: string) =>
  call(GET, "GET", PATH, {
    headers: authorization ? { authorization } : undefined,
  });

beforeEach(() => {
  resetRouteMocks();
  signInAs(null); // Vercel Cron has no session
  settings.CRON_SECRET = SECRET;
  service.sweepExpiredHolds.mockResolvedValue(result);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/cron/payments/expire-holds", () => {
  it("runs the sweep for the call with the right secret, without any session, and answers only counts", async () => {
    const res = await callCron(`Bearer ${SECRET}`);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: result });
    expect(service.sweepExpiredHolds).toHaveBeenCalledTimes(1);
  });

  it("answers 401 without the header and sweeps nothing", async () => {
    const res = await callCron();

    expect(res.status).toBe(401);
    expect(service.sweepExpiredHolds).not.toHaveBeenCalled();
  });

  it("answers 401 for a wrong secret and sweeps nothing", async () => {
    const res = await callCron("Bearer not-the-secret-at-all-000");

    expect(res.status).toBe(401);
    expect(service.sweepExpiredHolds).not.toHaveBeenCalled();
  });

  it("is not opened by a signed-in user: a session is not the credential", async () => {
    // A logged-in admin without the secret still gets 401.
    signInAs(users.admin);

    const res = await callCron();

    expect(res.status).toBe(401);
    expect(service.sweepExpiredHolds).not.toHaveBeenCalled();
  });

  it("answers 503 when no secret is configured, and never runs the sweep", async () => {
    settings.CRON_SECRET = undefined;

    const res = await callCron(`Bearer ${SECRET}`);

    expect(res.status).toBe(503);
    expect((await body(res)).error?.code).toBe("CRON_NOT_CONFIGURED");
    expect(service.sweepExpiredHolds).not.toHaveBeenCalled();
  });

  it("answers a non-2xx when the sweep itself breaks, so the failure is visible", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    service.sweepExpiredHolds.mockRejectedValue(new Error("db down"));

    const res = await callCron(`Bearer ${SECRET}`);

    expect(res.status).toBeGreaterThanOrEqual(500);
  });
});
