import { env } from "@/src/config/env";
import { paymentRefundService } from "@/src/features/payments/server";
import {
  body,
  call,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// The refund rules have their own tests: faked here. The secret check is the REAL one, with a
// known secret, because "who may call this" is exactly what this route decides.
jest.mock("@/src/config/env", () => {
  const actual = jest.requireActual("@/src/config/env");
  return { ...actual, env: { ...actual.env } };
});
const settings = env as { CRON_SECRET: string | undefined };
jest.mock("@/src/features/payments/server", () => ({
  paymentRefundService: { processPending: jest.fn() },
}));
const service = jest.mocked(paymentRefundService);

const PATH = "/api/cron/payments/process-refunds";
const SECRET = "a-long-random-cron-secret-123";
const result = {
  found: 5,
  requested: 3,
  confirmed: 1,
  failed: 0,
  waiting: 1,
  errors: 0,
};

const callCron = (authorization?: string) =>
  call(GET, "GET", PATH, {
    headers: authorization ? { authorization } : undefined,
  });

beforeEach(() => {
  resetRouteMocks();
  signInAs(null); // Vercel Cron has no session
  settings.CRON_SECRET = SECRET;
  service.processPending.mockResolvedValue(result);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/cron/payments/process-refunds", () => {
  it("sends the owed refunds for the call with the right secret, and answers only counts", async () => {
    const res = await callCron(`Bearer ${SECRET}`);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: result });
    expect(service.processPending).toHaveBeenCalledTimes(1);
  });

  it("answers 401 without the header and sends nothing", async () => {
    const res = await callCron();

    expect(res.status).toBe(401);
    expect(service.processPending).not.toHaveBeenCalled();
  });

  it("answers 401 for a wrong secret and sends nothing", async () => {
    const res = await callCron("Bearer not-the-secret-at-all-000");

    expect(res.status).toBe(401);
    expect(service.processPending).not.toHaveBeenCalled();
  });

  it("is not opened by a signed-in user: a session is not the credential", async () => {
    signInAs(users.admin);

    const res = await callCron();

    expect(res.status).toBe(401);
    expect(service.processPending).not.toHaveBeenCalled();
  });

  it("answers 503 when no secret is configured, and never sends a refund", async () => {
    settings.CRON_SECRET = undefined;

    const res = await callCron(`Bearer ${SECRET}`);

    expect(res.status).toBe(503);
    expect((await body(res)).error?.code).toBe("CRON_NOT_CONFIGURED");
    expect(service.processPending).not.toHaveBeenCalled();
  });

  it("answers a non-2xx when the job itself breaks, so the failure is visible", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    service.processPending.mockRejectedValue(new Error("db down"));

    const res = await callCron(`Bearer ${SECRET}`);

    expect(res.status).toBeGreaterThanOrEqual(500);
  });
});
