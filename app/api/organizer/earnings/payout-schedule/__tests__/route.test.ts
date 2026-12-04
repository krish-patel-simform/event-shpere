import { ConflictError, ServiceUnavailableError } from "@/src/core/http";
import { earningsService } from "@/src/features/earnings/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { PUT } from "../route";

jest.mock("@/src/features/earnings/server", () => ({
  earningsService: { updatePayoutSchedule: jest.fn() },
}));
const service = jest.mocked(earningsService);

const PATH = "/api/organizer/earnings/payout-schedule";
const result = {
  schedule: { interval: "monthly", weeklyDay: null, monthlyDay: 5 },
  scheduleLabel: "Monthly on the 5th",
} as const;

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.updatePayoutSchedule.mockResolvedValue(result);
});
afterEach(() => jest.restoreAllMocks());

describe("PUT /api/organizer/earnings/payout-schedule", () => {
  const send = (data: unknown) => call(PUT, "PUT", PATH, { body: data });

  it("answers a guest 401 and changes nothing", async () => {
    expect((await send({ interval: "daily" })).status).toBe(401);
    expect(service.updatePayoutSchedule).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "admin"] as const)(
    "answers a %s 403: only an organizer manages their own payout account",
    async (role) => {
      signInAs(users[role]);

      expect((await send({ interval: "daily" })).status).toBe(403);
      expect(service.updatePayoutSchedule).not.toHaveBeenCalled();
    },
  );

  it("changes the signed-in organizer's schedule and answers what Stripe says, never cached", async () => {
    signInAs(users.organizer);

    const res = await send({ interval: "monthly", monthlyDay: 5 });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: result });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    // The organizer is the caller from the session; the body names no account.
    expect(service.updatePayoutSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ id: users.organizer.id }),
      { interval: "monthly", monthlyDay: 5 },
    );
  });

  it.each([
    ["manual is never offered", { interval: "manual" }],
    ["weekly without a day", { interval: "weekly" }],
    ["a day of the month of 32", { interval: "monthly", monthlyDay: 32 }],
    [
      "someone else's Stripe account id",
      { interval: "daily", stripeAccountId: "acct_other" },
    ],
    ["no body", undefined],
  ])("answers 400 for %s, and asks Stripe nothing", async (_name, data) => {
    signInAs(users.organizer);

    expect((await send(data)).status).toBe(400);
    expect(service.updatePayoutSchedule).not.toHaveBeenCalled();
  });

  it("answers 409 with the service's code when there is no active payout account", async () => {
    signInAs(users.organizer);
    service.updatePayoutSchedule.mockRejectedValue(
      new ConflictError(
        "PAYOUT_ACCOUNT_NOT_ACTIVE",
        "Connect your account first.",
      ),
    );

    const res = await send({ interval: "daily" });

    expect(res.status).toBe(409);
    expect((await body(res)).error?.code).toBe("PAYOUT_ACCOUNT_NOT_ACTIVE");
  });

  it("answers 503 when Stripe does not answer", async () => {
    signInAs(users.organizer);
    service.updatePayoutSchedule.mockRejectedValue(
      new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not answering.",
      ),
    );

    expect((await send({ interval: "daily" })).status).toBe(503);
  });

  it("answers 429 when the caller writes too often", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await send({ interval: "daily" })).status).toBe(429);
    expect(service.updatePayoutSchedule).not.toHaveBeenCalled();
  });
});
