import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ConflictError } from "@/src/core/http";
import type { PlatformFeeDto } from "@/src/features/payments";
import { paymentService } from "@/src/features/payments/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../__fixtures__/route-test";
import { GET, POST } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// The service's rules (past start, same-instant conflict) have their own tests: faked here.
jest.mock("@/src/features/payments/server", () => ({
  paymentService: { listPlatformFees: jest.fn(), createPlatformFee: jest.fn() },
}));
const service = jest.mocked(paymentService);

const PATH = "/api/admin/platform-fee";
const feeManager = userWith([PERMISSION.PLATFORM_FEE_MANAGE]);

const fee: PlatformFeeDto = {
  id: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  currency: "INR",
  feeAmount: 5000,
  effectiveFrom: "2026-11-23T10:00:00.000Z",
  status: "current",
  createdAt: "2026-11-23T10:00:00.000Z",
  createdByName: "Asha Admin",
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/platform-fee", () => {
  const list = {
    items: [fee],
    meta: { page: 1, pageSize: 5, total: 1, current: fee, next: null },
  };
  beforeEach(() => service.listPlatformFees.mockResolvedValue(list));

  it("answers a guest 401 and never reads the fees", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.listPlatformFees).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403: the platform's own fee is for an admin",
    async (role) => {
      signInAs(users[role]);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(403);
      expect(service.listPlatformFees).not.toHaveBeenCalled();
    },
  );

  it("answers an admin a page of the history with the fee in force in its meta, in a response no cache may keep", async () => {
    signInAs(users.admin);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: list.items, meta: list.meta });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("asks for the first page of five when no page is given", async () => {
    signInAs(users.admin);

    await call(GET, "GET", PATH);

    expect(service.listPlatformFees).toHaveBeenCalledWith({
      page: 1,
      pageSize: 5,
    });
  });

  it("passes the page and the page size it was asked for", async () => {
    signInAs(users.admin);

    await call(GET, "GET", `${PATH}?page=3&pageSize=25`);

    expect(service.listPlatformFees).toHaveBeenCalledWith({
      page: 3,
      pageSize: 25,
    });
  });

  it.each([
    "page=0",
    "page=-1",
    "page=abc",
    "pageSize=7",
    "pageSize=100",
    "pageSize=0",
  ])("answers 400 for ?%s and reads nothing", async (query) => {
    signInAs(users.admin);

    const res = await call(GET, "GET", `${PATH}?${query}`);

    expect(res.status).toBe(400);
    expect(service.listPlatformFees).not.toHaveBeenCalled();
  });

  it("lets a user with only PLATFORM_FEE_MANAGE in", async () => {
    signInAs(feeManager);

    expect((await call(GET, "GET", PATH)).status).toBe(200);
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.admin);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.listPlatformFees).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/platform-fee", () => {
  beforeEach(() => service.createPlatformFee.mockResolvedValue(fee));

  it("answers a guest 401 and adds nothing", async () => {
    const res = await call(POST, "POST", PATH, { body: { feeAmount: 5000 } });

    expect(res.status).toBe(401);
    expect(service.createPlatformFee).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403 and adds nothing",
    async (role) => {
      signInAs(users[role]);

      const res = await call(POST, "POST", PATH, { body: { feeAmount: 5000 } });

      expect(res.status).toBe(403);
      expect(service.createPlatformFee).not.toHaveBeenCalled();
    },
  );

  it("creates the fee for an admin: 201 with the new row, the creator taken from the session", async () => {
    signInAs(users.admin);

    const res = await call(POST, "POST", PATH, { body: { feeAmount: 5000 } });

    expect(res.status).toBe(201);
    expect(await body(res)).toEqual({ data: fee });
    expect(service.createPlatformFee).toHaveBeenCalledWith(
      { feeAmount: 5000 },
      users.admin,
    );
  });

  it("hands the service a scheduled start", async () => {
    signInAs(users.admin);

    await call(POST, "POST", PATH, {
      body: { feeAmount: 6000, effectiveFrom: "2027-01-01T00:00:00Z" },
    });

    expect(service.createPlatformFee).toHaveBeenCalledWith(
      { feeAmount: 6000, effectiveFrom: "2027-01-01T00:00:00Z" },
      users.admin,
    );
  });

  it("never passes a currency or creator from the body to the service", async () => {
    signInAs(users.admin);

    await call(POST, "POST", PATH, {
      body: { feeAmount: 5000, currency: "USD", createdBy: "someone-else" },
    });

    expect(service.createPlatformFee).toHaveBeenCalledWith(
      { feeAmount: 5000 },
      users.admin,
    );
  });

  it.each([
    ["no body fields", {}],
    ["a negative fee", { feeAmount: -1 }],
    ["a fee above the limit", { feeAmount: 100_001 }],
    ["a fee with decimals", { feeAmount: 50.5 }],
    ["a bad start time", { feeAmount: 5000, effectiveFrom: "soon" }],
  ])("answers 400 for %s and adds nothing", async (_label, payload) => {
    signInAs(users.admin);

    const res = await call(POST, "POST", PATH, { body: payload });

    expect(res.status).toBe(400);
    expect(service.createPlatformFee).not.toHaveBeenCalled();
  });

  it("answers the service's 409 as the error envelope", async () => {
    signInAs(users.admin);
    service.createPlatformFee.mockRejectedValue(
      new ConflictError(
        "FEE_ALREADY_SCHEDULED",
        "A fee already starts at that time",
      ),
    );

    const res = await call(POST, "POST", PATH, { body: { feeAmount: 5000 } });

    expect(res.status).toBe(409);
    expect(await body(res)).toMatchObject({
      error: { code: "FEE_ALREADY_SCHEDULED" },
    });
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.admin);
    rateLimited();

    const res = await call(POST, "POST", PATH, { body: { feeAmount: 5000 } });

    expect(res.status).toBe(429);
    expect(service.createPlatformFee).not.toHaveBeenCalled();
  });
});
