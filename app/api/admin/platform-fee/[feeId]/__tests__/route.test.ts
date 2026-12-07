import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ConflictError, NotFoundError } from "@/src/core/http";
import { paymentService } from "@/src/features/payments/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../__fixtures__/route-test";
import { DELETE } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// The rule (only a fee that has not started can be cancelled) has its own service test: faked here.
jest.mock("@/src/features/payments/server", () => ({
  paymentService: { deletePlatformFee: jest.fn() },
}));
const service = jest.mocked(paymentService);

const feeId = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const PATH = `/api/admin/platform-fee/${feeId}`;
const params = { feeId };

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.deletePlatformFee.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("DELETE /api/admin/platform-fee/[feeId]", () => {
  it("answers a guest 401 and cancels nothing", async () => {
    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.deletePlatformFee).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403 and cancels nothing",
    async (role) => {
      signInAs(users[role]);

      const res = await call(DELETE, "DELETE", PATH, { params });

      expect(res.status).toBe(403);
      expect(service.deletePlatformFee).not.toHaveBeenCalled();
    },
  );

  it("cancels the fee for an admin: 204 with no body", async () => {
    signInAs(users.admin);

    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(service.deletePlatformFee).toHaveBeenCalledWith(feeId);
  });

  it("lets a user with only PLATFORM_FEE_MANAGE in", async () => {
    signInAs(userWith([PERMISSION.PLATFORM_FEE_MANAGE]));

    expect((await call(DELETE, "DELETE", PATH, { params })).status).toBe(204);
  });

  it("answers 400 for an id that is not a uuid and cancels nothing", async () => {
    signInAs(users.admin);

    const res = await call(DELETE, "DELETE", "/api/admin/platform-fee/nope", {
      params: { feeId: "nope" },
    });

    expect(res.status).toBe(400);
    expect(service.deletePlatformFee).not.toHaveBeenCalled();
  });

  it("answers the service's 404 for an unknown fee", async () => {
    signInAs(users.admin);
    service.deletePlatformFee.mockRejectedValue(
      new NotFoundError("Fee not found"),
    );

    expect((await call(DELETE, "DELETE", PATH, { params })).status).toBe(404);
  });

  it("answers the service's 409 for a fee that has started, as the error envelope", async () => {
    signInAs(users.admin);
    service.deletePlatformFee.mockRejectedValue(
      new ConflictError(
        "FEE_ALREADY_EFFECTIVE",
        "This fee has already started",
      ),
    );

    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(409);
    expect(await body(res)).toMatchObject({
      error: { code: "FEE_ALREADY_EFFECTIVE" },
    });
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.admin);
    rateLimited();

    const res = await call(DELETE, "DELETE", PATH, { params });

    expect(res.status).toBe(429);
    expect(service.deletePlatformFee).not.toHaveBeenCalled();
  });
});
