import type Stripe from "stripe";
import {
  cursorParams,
  destinationLabel,
  fromUnix,
  toLedgerLineView,
  toPayoutScheduleView,
  toPayoutViewBase,
  toScheduleUpdateParams,
  toUnix,
  usdAmount,
} from "../stripe-views";

/** A Stripe object cut down to the fields the mappers read. */
const asStripe = <T>(value: unknown) => value as T;

describe("usdAmount", () => {
  it("reads the usd line of a balance", () => {
    expect(
      usdAmount([
        { currency: "inr", amount: 5 },
        { currency: "usd", amount: 1_250 },
      ]),
    ).toBe(1_250);
  });

  it("is 0, not undefined, when there is no usd line", () => {
    expect(usdAmount([{ currency: "inr", amount: 5 }])).toBe(0);
    expect(usdAmount([])).toBe(0);
  });

  it("keeps a negative balance (refunds outran sales)", () => {
    expect(usdAmount([{ currency: "usd", amount: -300 }])).toBe(-300);
  });
});

describe("fromUnix and toUnix", () => {
  it("turn Stripe's unix SECONDS into a Date and back", () => {
    expect(fromUnix(1_764_000_000).toISOString()).toBe(
      "2025-11-24T16:00:00.000Z",
    );
    expect(toUnix(new Date("2025-11-24T16:00:00.000Z"))).toBe(1_764_000_000);
  });

  it("toUnix drops the milliseconds instead of rounding up", () => {
    expect(toUnix(new Date("2025-11-24T16:00:00.999Z"))).toBe(1_764_000_000);
  });
});

describe("destinationLabel", () => {
  const label = (destination: unknown) =>
    destinationLabel(asStripe<Stripe.Payout["destination"]>(destination));

  it("names a bank account with its last four digits", () => {
    expect(
      label({ object: "bank_account", bank_name: "HDFC Bank", last4: "4821" }),
    ).toBe("HDFC Bank ••4821");
  });

  it("says Bank when the bank has no name", () => {
    expect(
      label({ object: "bank_account", bank_name: null, last4: "0009" }),
    ).toBe("Bank ••0009");
  });

  it("names a card by its brand", () => {
    expect(label({ object: "card", brand: "Visa", last4: "4242" })).toBe(
      "Visa ••4242",
    );
  });

  it("is null for an id only, nothing, or a removed bank or card", () => {
    expect(label("ba_123")).toBeNull();
    expect(label(null)).toBeNull();
    expect(
      label({ id: "ba_1", object: "bank_account", deleted: true }),
    ).toBeNull();
  });

  it("is null for a destination of a kind we do not know", () => {
    expect(label({ object: "wallet" })).toBeNull();
  });
});

describe("toPayoutViewBase", () => {
  const payout = asStripe<Stripe.Payout>({
    id: "po_1",
    amount: 12_345,
    created: 1_764_000_000,
    arrival_date: 1_764_100_000,
    destination: { object: "card", brand: "Visa", last4: "4242" },
  });

  it("keeps the common fields and drops every Stripe object", () => {
    expect(toPayoutViewBase(payout, "paid")).toEqual({
      id: "po_1",
      status: "paid",
      amountCents: 12_345,
      createdAt: new Date(1_764_000_000 * 1000),
      arrivesAt: new Date(1_764_100_000 * 1000),
      bankLabel: "Visa ••4242",
    });
  });

  it.each(["failed", "canceled"])(
    "has no arrival for a %s payout: it never arrived",
    (status) => {
      expect(toPayoutViewBase(payout, status).arrivesAt).toBeNull();
    },
  );

  it.each(["pending", "in_transit", "paid"])(
    "has an arrival for a %s payout",
    (status) => {
      expect(toPayoutViewBase(payout, status).arrivesAt).toEqual(
        new Date(1_764_100_000 * 1000),
      );
    },
  );
});

describe("toLedgerLineView", () => {
  const line = (over: Partial<Stripe.BalanceTransaction> = {}) =>
    asStripe<Stripe.BalanceTransaction>({
      id: "txn_1",
      type: "payment",
      amount: 1_000,
      fee: 100,
      net: 900,
      status: "pending",
      available_on: 1_764_100_000,
      created: 1_764_000_000,
      ...over,
    });

  it("gives Stripe's fields in our names, with real dates", () => {
    expect(toLedgerLineView(line())).toEqual({
      id: "txn_1",
      type: "payment",
      amountCents: 1_000,
      feeCents: 100,
      netCents: 900,
      status: "pending",
      availableOn: new Date(1_764_100_000 * 1000),
      createdAt: new Date(1_764_000_000 * 1000),
    });
  });

  it("is pending only when Stripe says pending, available for anything else", () => {
    expect(toLedgerLineView(line({ status: "available" })).status).toBe(
      "available",
    );
    expect(
      toLedgerLineView(
        line({
          status: "future_status" as Stripe.BalanceTransaction["status"],
        }),
      ).status,
    ).toBe("available");
  });
});

describe("cursorParams", () => {
  it("sends nothing for the newest page", () => {
    expect(cursorParams({})).toEqual({});
    expect(Object.keys(cursorParams({}))).toHaveLength(0);
  });

  it("maps `startingAfter` to the next page and `endingBefore` to the previous one", () => {
    expect(cursorParams({ startingAfter: "txn_a" })).toEqual({
      starting_after: "txn_a",
    });
    expect(cursorParams({ endingBefore: "txn_b" })).toEqual({
      ending_before: "txn_b",
    });
  });

  it("leaves an empty cursor out, instead of sending an empty string", () => {
    expect(cursorParams({ startingAfter: "", endingBefore: "" })).toEqual({});
  });
});

describe("toScheduleUpdateParams", () => {
  const schedule = (input: Parameters<typeof toScheduleUpdateParams>[0]) =>
    toScheduleUpdateParams(input).payments?.payouts?.schedule;

  it("sends only the interval for daily, so no stale day is left behind", () => {
    expect(schedule({ interval: "daily" })).toEqual({ interval: "daily" });
  });

  it("sends one weekday for weekly and no day of the month", () => {
    expect(schedule({ interval: "weekly", weeklyDay: "friday" })).toEqual({
      interval: "weekly",
      weekly_payout_days: ["friday"],
    });
  });

  it("sends one day of the month for monthly and no weekday", () => {
    expect(schedule({ interval: "monthly", monthlyDay: 15 })).toEqual({
      interval: "monthly",
      monthly_payout_days: [15],
    });
  });

  it("changes only the schedule: nothing else of the payout settings is sent", () => {
    expect(toScheduleUpdateParams({ interval: "daily" })).toEqual({
      payments: { payouts: { schedule: { interval: "daily" } } },
    });
  });
});

describe("toPayoutScheduleView", () => {
  it("keeps the interval and the days Stripe names", () => {
    expect(
      toPayoutScheduleView(
        asStripe({
          payments: {
            payouts: {
              schedule: { interval: "weekly", weekly_payout_days: ["friday"] },
            },
          },
        }),
      ),
    ).toEqual({ interval: "weekly", weeklyDays: ["friday"], monthlyDays: [] });
    expect(
      toPayoutScheduleView(
        asStripe({
          payments: {
            payouts: {
              schedule: { interval: "monthly", monthly_payout_days: [5] },
            },
          },
        }),
      ),
    ).toEqual({ interval: "monthly", weeklyDays: [], monthlyDays: [5] });
  });

  it("has no days for a daily schedule", () => {
    expect(
      toPayoutScheduleView(
        asStripe({
          payments: { payouts: { schedule: { interval: "daily" } } },
        }),
      ),
    ).toEqual({ interval: "daily", weeklyDays: [], monthlyDays: [] });
  });

  it("is null, not a guess, when Stripe sent no schedule", () => {
    expect(toPayoutScheduleView(asStripe({}))).toBeNull();
    expect(toPayoutScheduleView(asStripe({ payments: {} }))).toBeNull();
    expect(
      toPayoutScheduleView(asStripe({ payments: { payouts: {} } })),
    ).toBeNull();
  });
});
