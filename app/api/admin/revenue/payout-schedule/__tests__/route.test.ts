import { ConflictError, ServiceUnavailableError } from "@/src/core/http";
import { revenueStripeService } from "@/src/features/platform-revenue/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { PUT } from "../route";

jest.mock("@/src/features/platform-revenue/server", () => ({
  revenueStripeService: { updatePayoutSchedule: jest.fn() },
}));
const service = jest.mocked(revenueStripeService);

const PATH = "/api/admin/revenue/payout-schedule";
const result = {
  schedule: { interval: "weekly", weeklyDay: "friday", monthlyDay: null },
  scheduleLabel: "Weekly on Fridays",
} as const;

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.updatePayoutSchedule.mockResolvedValue(result);
});
afterEach(() => jest.restoreAllMocks());

describe("PUT /api/admin/revenue/payout-schedule", () => {
  const send = (data: unknown) => call(PUT, "PUT", PATH, { body: data });

  it("answers a guest 401 and changes nothing", async () => {
    expect((await send({ interval: "daily" })).status).toBe(401);
    expect(service.updatePayoutSchedule).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403: the platform's own payouts are for an admin",
    async (role) => {
      signInAs(users[role]);

      expect((await send({ interval: "daily" })).status).toBe(403);
      expect(service.updatePayoutSchedule).not.toHaveBeenCalled();
    },
  );

  it("changes the schedule for an admin and answers what Stripe says, never cached", async () => {
    signInAs(users.admin);

    const res = await send({ interval: "weekly", weeklyDay: "friday" });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: result });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.updatePayoutSchedule).toHaveBeenCalledWith({
      interval: "weekly",
      weeklyDay: "friday",
    });
  });

  it.each([
    ["manual is never offered", { interval: "manual" }],
    ["an unknown interval", { interval: "hourly" }],
    ["weekly without a day", { interval: "weekly" }],
    ["an unknown weekday", { interval: "weekly", weeklyDay: "someday" }],
    ["monthly without a day", { interval: "monthly" }],
    ["a day of the month of 0", { interval: "monthly", monthlyDay: 0 }],
    ["a day of the month of 32", { interval: "monthly", monthlyDay: 32 }],
    [
      "a day that is not a whole number",
      { interval: "monthly", monthlyDay: 1.5 },
    ],
    [
      "a weekly schedule that also names a day of the month",
      { interval: "weekly", weeklyDay: "friday", monthlyDay: 5 },
    ],
    [
      "an account id (the platform's own account is the only one)",
      { interval: "daily", stripeAccount: "acct_other" },
    ],
    ["no body", undefined],
  ])(
    "answers an admin 400 for %s, and asks Stripe nothing",
    async (_name, data) => {
      signInAs(users.admin);

      const res = await send(data);

      expect(res.status).toBe(400);
      expect(service.updatePayoutSchedule).not.toHaveBeenCalled();
    },
  );

  it("answers 409 with the service's code when Stripe refused", async () => {
    signInAs(users.admin);
    service.updatePayoutSchedule.mockRejectedValue(
      new ConflictError(
        "PAYOUT_SCHEDULE_REJECTED",
        "Stripe did not accept this.",
      ),
    );

    const res = await send({ interval: "daily" });

    expect(res.status).toBe(409);
    expect((await body(res)).error?.code).toBe("PAYOUT_SCHEDULE_REJECTED");
  });

  it("answers 503 when Stripe does not answer", async () => {
    signInAs(users.admin);
    service.updatePayoutSchedule.mockRejectedValue(
      new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not answering.",
      ),
    );

    expect((await send({ interval: "daily" })).status).toBe(503);
  });

  it("answers 429 when the caller writes too often", async () => {
    signInAs(users.admin);
    rateLimited();

    expect((await send({ interval: "daily" })).status).toBe(429);
    expect(service.updatePayoutSchedule).not.toHaveBeenCalled();
  });
});
