import { assertRateLimit } from "@/src/core/http/rate-limit";
import { paymentService } from "@/src/features/payments/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
jest.mock("@/src/features/payments/server", () => ({
  paymentService: { getCurrentPlatformFee: jest.fn() },
}));
const service = jest.mocked(paymentService);

const PATH = "/api/platform-fee";
const fee = {
  currency: "INR",
  feeAmount: 5000,
  effectiveFrom: "2026-11-23T10:00:00.000Z",
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/platform-fee", () => {
  it("answers a guest the fee in force: it is public", async () => {
    service.getCurrentPlatformFee.mockResolvedValue(fee);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: fee });
  });

  it.each(["user", "organizer", "speaker", "admin"] as const)(
    "answers a signed-in %s the same",
    async (role) => {
      signInAs(users[role]);
      service.getCurrentPlatformFee.mockResolvedValue(fee);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({ data: fee });
    },
  );

  it("answers null before the first fee is set", async () => {
    service.getCurrentPlatformFee.mockResolvedValue(null);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: null });
  });

  it("sends only the amount, currency and start: nothing about who set it or other fees", async () => {
    service.getCurrentPlatformFee.mockResolvedValue({
      ...fee,
      id: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
      createdByName: "Asha Admin",
      history: [],
    } as typeof fee);

    const res = await call(GET, "GET", PATH);

    expect(Object.keys((await body(res)).data as object).sort()).toEqual([
      "currency",
      "effectiveFrom",
      "feeAmount",
    ]);
  });

  it("is never cached, so a fee change shows at once", async () => {
    service.getCurrentPlatformFee.mockResolvedValue(fee);

    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("counts a guest against the public read limit by IP", async () => {
    service.getCurrentPlatformFee.mockResolvedValue(fee);

    await call(GET, "GET", PATH, {
      headers: { "x-forwarded-for": "203.0.113.7" },
    });

    expect(assertRateLimit).toHaveBeenCalledWith(
      "public-read-ip",
      "203.0.113.7",
    );
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(service.getCurrentPlatformFee).not.toHaveBeenCalled();
  });
});
