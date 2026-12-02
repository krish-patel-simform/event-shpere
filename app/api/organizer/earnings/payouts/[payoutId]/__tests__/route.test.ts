import { NotFoundError } from "@/src/core/http/errors";
import type { EarningsPayoutDetailDto } from "@/src/features/earnings";
import { earningsPayoutsService } from "@/src/features/earnings/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/earnings/server", () => ({
  earningsPayoutsService: { getPayout: jest.fn() },
}));
const service = jest.mocked(earningsPayoutsService);

const PAYOUT_ID = "po_1Ui8aTC9BiGAPoUm8POdXMsH";
const PATH = `/api/organizer/earnings/payouts/${PAYOUT_ID}`;
const as = (payoutId: string) => ({ params: { payoutId } });

const detail: EarningsPayoutDetailDto = {
  payout: {
    id: PAYOUT_ID,
    sentAt: "2026-12-02T08:08:25.000Z",
    arrivesAt: "2026-12-02T00:00:00.000Z",
    amountCents: 100,
    bankLabel: "STRIPE TEST BANK ••0009",
    status: "paid",
    failureMessage: null,
  },
  createdAt: "2026-12-02T08:08:25.000Z",
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.getPayout.mockResolvedValue(detail);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/earnings/payouts/[payoutId]", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH, as(PAYOUT_ID))).status).toBe(401);
    expect(service.getPayout).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await call(GET, "GET", PATH, as(PAYOUT_ID))).status).toBe(403);
    expect(service.getPayout).not.toHaveBeenCalled();
  });

  it("answers an organizer their own payout, never cached", async () => {
    signInAs(users.organizer);

    const res = await call(GET, "GET", PATH, as(PAYOUT_ID));

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: detail });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.getPayout).toHaveBeenCalledWith(users.organizer, PAYOUT_ID);
  });

  it("answers 404 for a payout that is not the organizer's, the same as an unknown one", async () => {
    signInAs(users.organizer);
    service.getPayout.mockRejectedValue(new NotFoundError("Payout not found"));

    const res = await call(GET, "GET", PATH, as(PAYOUT_ID));

    expect(res.status).toBe(404);
    expect(await body(res)).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it.each(["acct_1Ufbm6C9BiGAPoUm", "po_", "not-a-payout", "po_x"])(
    "answers 400 for the id %s, before Stripe is asked",
    async (id) => {
      signInAs(users.organizer);

      expect((await call(GET, "GET", PATH, as(id))).status).toBe(400);
      expect(service.getPayout).not.toHaveBeenCalled();
    },
  );

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(GET, "GET", PATH, as(PAYOUT_ID))).status).toBe(429);
    expect(service.getPayout).not.toHaveBeenCalled();
  });
});
