import Stripe from "stripe";
import {
  ConflictError,
  ServiceUnavailableError,
  ValidationError,
} from "../../../../core/http/errors";
import type { RevenuePayoutsQuery } from "../../schemas/revenue-payouts.schemas";
import type { RevenueTransactionsQuery } from "../../schemas/revenue-transactions.schemas";
import {
  createRevenueStripeService,
  MAX_LEDGER_LINES_PER_TYPE,
  toLedgerLineRow,
  toPlatformPayoutRow,
  type RevenueStripeServiceDeps,
} from "../revenue-stripe.service";
import type {
  LedgerLineView,
  LedgerTotal,
  PlatformPayoutView,
} from "../stripe-platform.gateway";

const NOW = new Date("2026-12-03T06:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

/** A payout sent `daysAgo` days before NOW. */
const payout = (
  id: string,
  daysAgo: number,
  over: Partial<PlatformPayoutView> = {},
): PlatformPayoutView => ({
  id,
  status: "paid",
  amountCents: 1_000,
  createdAt: new Date(NOW.getTime() - daysAgo * DAY),
  arrivesAt: new Date(NOW.getTime() - (daysAgo - 2) * DAY),
  bankLabel: "HDFC Bank ••4821",
  ...over,
});

/** A ledger line of the platform, created `minutesAgo` minutes before NOW. */
const line = (
  id: string,
  minutesAgo = 0,
  over: Partial<LedgerLineView> = {},
): LedgerLineView => ({
  id,
  type: "charge",
  amountCents: 1_000,
  feeCents: 59,
  netCents: 941,
  status: "available",
  availableOn: new Date(NOW.getTime() - minutesAgo * 60_000),
  createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  ...over,
});

/** What `sumLedger` answers for one type. */
const total = (over: Partial<LedgerTotal> = {}): LedgerTotal => ({
  count: 0,
  amountCents: 0,
  feeCents: 0,
  truncated: false,
  ...over,
});

function setup(gatewayOver: Partial<RevenueStripeServiceDeps["gateway"]> = {}) {
  const gateway: RevenueStripeServiceDeps["gateway"] = {
    retrieveBalance: jest
      .fn()
      .mockResolvedValue({ availableCents: 0, pendingCents: 0 }),
    retrievePayoutSchedule: jest.fn().mockResolvedValue(null),
    updatePayoutSchedule: jest.fn().mockResolvedValue(null),
    listPayouts: jest.fn().mockResolvedValue({ payouts: [], truncated: false }),
    listPayoutsPage: jest
      .fn()
      .mockResolvedValue({ payouts: [], hasMore: false }),
    listLedgerPage: jest.fn().mockResolvedValue({ lines: [], hasMore: false }),
    sumLedger: jest.fn().mockResolvedValue(total()),
    ...gatewayOver,
  };
  return {
    gateway,
    service: createRevenueStripeService({ gateway, now: () => NOW }),
  };
}

const listOf = (payouts: PlatformPayoutView[], truncated = false) =>
  jest.fn().mockResolvedValue({ payouts, truncated });

beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

describe("toPlatformPayoutRow", () => {
  it("gives the browser no Stripe object, account or bank id", () => {
    const row = toPlatformPayoutRow(payout("po_paid00001", 3));

    expect(row).toEqual({
      id: "po_paid00001",
      sentAt: new Date(NOW.getTime() - 3 * DAY).toISOString(),
      arrivesAt: new Date(NOW.getTime() - DAY).toISOString(),
      amountCents: 1_000,
      bankLabel: "HDFC Bank ••4821",
      status: "paid",
    });
  });

  it("names the bank 'Bank account' when Stripe does not, and has no arrival for a failed payout", () => {
    const row = toPlatformPayoutRow(
      payout("po_failed001", 3, {
        bankLabel: null,
        status: "failed",
        arrivesAt: null,
      }),
    );

    expect(row.bankLabel).toBe("Bank account");
    expect(row.arrivesAt).toBeNull();
  });
});

describe("revenueStripeService.updatePayoutSchedule", () => {
  it("changes the PLATFORM's schedule (no account) and returns what Stripe says", async () => {
    const { service, gateway } = setup({
      updatePayoutSchedule: jest.fn().mockResolvedValue({
        interval: "monthly",
        weeklyDays: [],
        monthlyDays: [15],
      }),
    });

    const result = await service.updatePayoutSchedule({
      interval: "monthly",
      monthlyDay: 15,
    });

    // The only argument is the request: nothing takes an account from the browser.
    expect(gateway.updatePayoutSchedule).toHaveBeenCalledWith({
      interval: "monthly",
      monthlyDay: 15,
    });
    expect(result).toEqual({
      schedule: { interval: "monthly", weeklyDay: null, monthlyDay: 15 },
      scheduleLabel: "Monthly on the 15th",
    });
  });

  it("answers with Stripe's word, not the request, when they differ", async () => {
    const { service } = setup({
      updatePayoutSchedule: jest.fn().mockResolvedValue({
        interval: "daily",
        weeklyDays: [],
        monthlyDays: [],
      }),
    });

    const result = await service.updatePayoutSchedule({
      interval: "weekly",
      weeklyDay: "monday",
    });

    expect(result.scheduleLabel).toBe("Daily");
  });

  it("answers 409, saying nothing changed and with none of Stripe's words, when Stripe refuses", async () => {
    const { service } = setup({
      updatePayoutSchedule: jest.fn().mockRejectedValue(
        new Stripe.errors.StripeInvalidRequestError({
          type: "invalid_request_error",
          message: "Some raw Stripe message",
        }),
      ),
    });

    const error = await service
      .updatePayoutSchedule({ interval: "daily" })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("PAYOUT_SCHEDULE_REJECTED");
    expect((error as ConflictError).message).not.toContain("raw Stripe");
  });

  it("answers 503 when Stripe does not answer", async () => {
    const { service } = setup({
      updatePayoutSchedule: jest.fn().mockRejectedValue(new Error("timeout")),
    });

    await expect(
      service.updatePayoutSchedule({ interval: "daily" }),
    ).rejects.toBeInstanceOf(ServiceUnavailableError);
  });
});

describe("revenueStripeService.getBalance", () => {
  it("asks Stripe for the PLATFORM's own balance and payouts, with no account", async () => {
    const { service, gateway } = setup();

    await service.getBalance();

    // The platform gateway has no account parameter at all: it is EventSphere's own ledger.
    expect(gateway.retrieveBalance).toHaveBeenCalledWith();
    expect(gateway.listPayouts).toHaveBeenCalledWith({ max: 50 });
  });

  it("returns Stripe's figures, including a negative pending balance, as they are", async () => {
    const { service } = setup({
      retrieveBalance: jest
        .fn()
        .mockResolvedValue({ availableCents: 321, pendingCents: -117 }),
    });

    const result = await service.getBalance();

    expect(result).toEqual({
      stripe: "ok",
      balances: {
        availableCents: 321,
        pendingCents: -117,
        inTransitCents: 0,
        inTransitArrivesAt: null,
      },
      failedPayout: null,
      scheduleLabel: null,
      schedule: null,
      asOf: NOW.toISOString(),
    });
  });

  it("asks Stripe for the platform's own payout schedule (no account) and puts it in words", async () => {
    const { service, gateway } = setup({
      retrievePayoutSchedule: jest.fn().mockResolvedValue({
        interval: "weekly",
        weeklyDays: ["friday"],
        monthlyDays: [],
      }),
    });

    const result = await service.getBalance();

    expect(gateway.retrievePayoutSchedule).toHaveBeenCalledWith();
    expect(result.scheduleLabel).toBe("Weekly on Fridays");
    // The form starts from the same schedule as data: one weekday, no day of the month.
    expect(result.schedule).toEqual({
      interval: "weekly",
      weeklyDay: "friday",
      monthlyDay: null,
    });
  });

  it("still shows the balance, with no interval, when only the payout schedule fails", async () => {
    const { service } = setup({
      retrieveBalance: jest
        .fn()
        .mockResolvedValue({ availableCents: 321, pendingCents: 0 }),
      retrievePayoutSchedule: jest
        .fn()
        .mockRejectedValue(new Error("settings down")),
    });

    const result = await service.getBalance();

    expect(result.stripe).toBe("ok");
    expect(result.balances?.availableCents).toBe(321);
    expect(result.scheduleLabel).toBeNull();
  });

  it("adds up the payouts still on their way and gives the soonest arrival", async () => {
    const soon = payout("po_transit01", 1, {
      status: "in_transit",
      amountCents: 700,
      arrivesAt: new Date(NOW.getTime() + 1 * DAY),
    });
    const later = payout("po_pending01", 0, {
      status: "pending",
      amountCents: 300,
      arrivesAt: new Date(NOW.getTime() + 3 * DAY),
    });
    const { service } = setup({
      listPayouts: listOf([later, soon, payout("po_paid00001", 9)]),
    });

    const { balances } = await service.getBalance();

    expect(balances?.inTransitCents).toBe(1_000);
    expect(balances?.inTransitArrivesAt).toBe(soon.arrivesAt?.toISOString());
  });

  it("warns about the latest failed payout when nothing went out after it", async () => {
    const { service } = setup({
      listPayouts: listOf([
        payout("po_cancel001", 2, { status: "canceled", arrivesAt: null }),
        payout("po_failed001", 5, {
          status: "failed",
          arrivesAt: null,
          amountCents: 8_000,
        }),
      ]),
    });

    const { failedPayout } = await service.getBalance();

    expect(failedPayout).toMatchObject({
      id: "po_failed001",
      amountCents: 8_000,
    });
  });

  it("does not warn when a newer payout is already pending, on its way or paid", async () => {
    for (const status of ["pending", "in_transit", "paid"] as const) {
      const { service } = setup({
        listPayouts: listOf([
          payout("po_newer0001", 1, { status }),
          payout("po_failed001", 9, { status: "failed", arrivesAt: null }),
        ]),
      });

      expect((await service.getBalance()).failedPayout).toBeNull();
    }
  });

  it("answers 'unavailable' with no figures, never a zero, when Stripe fails", async () => {
    const { service } = setup({
      retrieveBalance: jest.fn().mockRejectedValue(new Error("stripe down")),
    });

    const result = await service.getBalance();

    expect(result).toEqual({
      stripe: "unavailable",
      balances: null,
      failedPayout: null,
      scheduleLabel: null,
      schedule: null,
      asOf: NOW.toISOString(),
    });
  });

  it("answers 'unavailable' too when only the payouts list fails (a half answer is not shown)", async () => {
    const { service } = setup({
      listPayouts: jest.fn().mockRejectedValue(new Error("stripe down")),
    });

    expect((await service.getBalance()).stripe).toBe("unavailable");
  });
});

const query = (
  over: Partial<RevenuePayoutsQuery> = {},
): RevenuePayoutsQuery => ({
  status: "all",
  from: "2026-11-01",
  to: "2026-12-03",
  pageSize: 10,
  ...over,
});

/** What `listPayoutsPage` answers: one page and Stripe's `has_more`. */
const pageOf = (payouts: PlatformPayoutView[], hasMore = false) =>
  jest.fn().mockResolvedValue({ payouts, hasMore });

describe("revenueStripeService.listPayouts (Stripe's cursors)", () => {
  it("asks Stripe for ONE page of the range, in India-day bounds, with the page size and no cursor", async () => {
    const { service, gateway } = setup();

    await service.listPayouts(query({ pageSize: 25 }));

    expect(gateway.listPayoutsPage).toHaveBeenCalledTimes(1);
    expect(gateway.listPayoutsPage).toHaveBeenCalledWith({
      from: new Date("2026-11-01T00:00:00+05:30"),
      to: new Date("2026-12-04T00:00:00+05:30"),
      status: undefined,
      limit: 25,
      startingAfter: undefined,
      endingBefore: undefined,
    });
    // The whole list is never read for the tab.
    expect(gateway.listPayouts).not.toHaveBeenCalled();
  });

  it("passes one status to Stripe (in_transit included), and none for 'all statuses'", async () => {
    const { service, gateway } = setup();

    await service.listPayouts(query({ status: "in_transit" }));

    expect(gateway.listPayoutsPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "in_transit" }),
    );

    await service.listPayouts(query({ status: "all" }));

    expect(gateway.listPayoutsPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: undefined }),
    );
  });

  it("gives the browser our rows, and no Stripe object", async () => {
    const { service } = setup({
      listPayoutsPage: pageOf([payout("po_paid00001", 3)]),
    });

    const { items } = await service.listPayouts(query());

    expect(items).toEqual([toPlatformPayoutRow(payout("po_paid00001", 3))]);
  });

  it("on the newest page has a next page when Stripe says there is more, and no previous one", async () => {
    const { service } = setup({
      listPayoutsPage: pageOf(
        [payout("po_new000001", 1), payout("po_old000002", 2)],
        true,
      ),
    });

    const { items, meta } = await service.listPayouts(query());

    expect(items.map((row) => row.id)).toEqual([
      "po_new000001",
      "po_old000002",
    ]);
    expect(meta).toEqual({
      pageSize: 10,
      hasNext: true,
      hasPrevious: false,
      // The page's last payout takes you to the older ones, its first to the newer ones.
      nextCursor: "po_old000002",
      previousCursor: "po_new000001",
    });
  });

  it("with `after` (the next page) has a previous page, and a next one only if Stripe says so", async () => {
    const { service, gateway } = setup({
      listPayoutsPage: pageOf([payout("po_last000003", 3)], false),
    });

    const { meta } = await service.listPayouts(
      query({ after: "po_old000002" }),
    );

    expect(gateway.listPayoutsPage).toHaveBeenCalledWith(
      expect.objectContaining({
        startingAfter: "po_old000002",
        endingBefore: undefined,
      }),
    );
    expect(meta.hasPrevious).toBe(true);
    expect(meta.hasNext).toBe(false);
  });

  it("with `after` and more older payouts has a next page too", async () => {
    const { service } = setup({
      listPayoutsPage: pageOf([payout("po_mid0000003", 3)], true),
    });

    const { meta } = await service.listPayouts(
      query({ after: "po_old000002" }),
    );

    expect(meta).toMatchObject({ hasNext: true, hasPrevious: true });
  });

  it("with `before` (the previous page) always has a next page, the one we came from, and a previous one only if Stripe says so", async () => {
    const { service, gateway } = setup({
      listPayoutsPage: pageOf(
        [payout("po_new000001", 1), payout("po_old000002", 2)],
        false,
      ),
    });

    const { meta } = await service.listPayouts(
      query({ before: "po_mid0000003" }),
    );

    expect(gateway.listPayoutsPage).toHaveBeenCalledWith(
      expect.objectContaining({
        endingBefore: "po_mid0000003",
        startingAfter: undefined,
      }),
    );
    expect(meta.hasNext).toBe(true);
    // Stripe says there is nothing newer: this is the newest page.
    expect(meta.hasPrevious).toBe(false);
  });

  it("with `before` has a previous page when Stripe has more newer payouts", async () => {
    const { service } = setup({
      listPayoutsPage: pageOf([payout("po_old000002", 2)], true),
    });

    const { meta } = await service.listPayouts(
      query({ before: "po_mid0000003" }),
    );

    expect(meta.hasPrevious).toBe(true);
  });

  it("gives null cursors, and no next or previous page, on an empty first page", async () => {
    const { service } = setup();

    const { items, meta } = await service.listPayouts(query());

    expect(items).toEqual([]);
    expect(meta).toMatchObject({
      hasNext: false,
      hasPrevious: false,
      nextCursor: null,
      previousCursor: null,
    });
  });

  it("has no total, no count and no `truncated` in the meta: Stripe cannot give them", async () => {
    const { service } = setup({
      listPayoutsPage: pageOf([payout("po_p0000001", 1)]),
    });

    const { meta } = await service.listPayouts(query());

    for (const key of ["page", "total", "payoutCount", "truncated"]) {
      expect(meta).not.toHaveProperty(key);
    }
  });

  it("answers 503, not an empty list, when Stripe does not answer, and logs without data", async () => {
    const { service } = setup({
      listPayoutsPage: jest.fn().mockRejectedValue(new Error("stripe down")),
    });

    await expect(service.listPayouts(query())).rejects.toBeInstanceOf(
      ServiceUnavailableError,
    );
    expect(console.error).toHaveBeenCalled();
  });

  it("answers 400, not 503, and reports nothing, when Stripe refuses the cursor", async () => {
    const { service } = setup({
      listPayoutsPage: jest.fn().mockRejectedValue(
        new Stripe.errors.StripeInvalidRequestError({
          type: "invalid_request_error",
          code: "resource_missing",
          param: "starting_after",
          message: "No such payout: 'po_x'",
        }),
      ),
    });

    const error = await service
      .listPayouts(query({ after: "po_1Ui8aTC9BiGAPoUm8POdXMsH" }))
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toMatchObject({ status: 400, details: { field: "after" } });
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("toLedgerLineRow", () => {
  it("gives the browser Stripe's fields in our names, and no source or description", () => {
    expect(toLedgerLineRow(line("txn_charge001", 5))).toEqual({
      id: "txn_charge001",
      type: "charge",
      amountCents: 1_000,
      stripeCostCents: 59,
      netCents: 941,
      status: "available",
      availableOn: new Date(NOW.getTime() - 5 * 60_000).toISOString(),
      createdAt: new Date(NOW.getTime() - 5 * 60_000).toISOString(),
    });
  });
});

describe("revenueStripeService.listTransactions", () => {
  const txQuery = (over: Partial<RevenueTransactionsQuery> = {}) => ({
    from: "2026-11-01",
    to: "2026-11-30",
    pageSize: 10,
    type: "all" as const,
    ...over,
  });

  it("asks Stripe for ONE page of the range, in India-day bounds, with the page size and no cursor", async () => {
    const { service, gateway } = setup();

    await service.listTransactions(txQuery({ pageSize: 25 }));

    expect(gateway.listLedgerPage).toHaveBeenCalledTimes(1);
    expect(gateway.listLedgerPage).toHaveBeenCalledWith({
      from: new Date("2026-11-01T00:00:00+05:30"),
      to: new Date("2026-12-01T00:00:00+05:30"),
      type: undefined,
      limit: 25,
      startingAfter: undefined,
      endingBefore: undefined,
    });
  });

  it("passes one ledger type to Stripe, and none for 'all types'", async () => {
    const { service, gateway } = setup();

    await service.listTransactions(txQuery({ type: "application_fee" }));

    expect(gateway.listLedgerPage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "application_fee" }),
    );
  });

  it("on the newest page has a next page when Stripe says there is more, and no previous one", async () => {
    const { service } = setup({
      listLedgerPage: jest.fn().mockResolvedValue({
        lines: [line("txn_a0000001", 1), line("txn_b0000002", 2)],
        hasMore: true,
      }),
    });

    const { items, meta } = await service.listTransactions(txQuery());

    expect(items.map((item) => item.id)).toEqual([
      "txn_a0000001",
      "txn_b0000002",
    ]);
    expect(meta).toEqual({
      pageSize: 10,
      hasNext: true,
      hasPrevious: false,
      // The page's last line takes you to the older lines, its first to the newer ones.
      nextCursor: "txn_b0000002",
      previousCursor: "txn_a0000001",
    });
  });

  it("with `after` (the next page) has a previous page, and a next one only if Stripe says so", async () => {
    const { service, gateway } = setup({
      listLedgerPage: jest.fn().mockResolvedValue({
        lines: [line("txn_c0000003", 3)],
        hasMore: false,
      }),
    });

    const { meta } = await service.listTransactions(
      txQuery({ after: "txn_b0000002" }),
    );

    expect(gateway.listLedgerPage).toHaveBeenCalledWith(
      expect.objectContaining({
        startingAfter: "txn_b0000002",
        endingBefore: undefined,
      }),
    );
    expect(meta.hasPrevious).toBe(true);
    expect(meta.hasNext).toBe(false);
  });

  it("with `before` (the previous page) always has a next page, the one we came from, and a previous one only if Stripe says so", async () => {
    const { service, gateway } = setup({
      listLedgerPage: jest.fn().mockResolvedValue({
        lines: [line("txn_a0000001", 1), line("txn_b0000002", 2)],
        hasMore: false,
      }),
    });

    const { meta } = await service.listTransactions(
      txQuery({ before: "txn_c0000003" }),
    );

    expect(gateway.listLedgerPage).toHaveBeenCalledWith(
      expect.objectContaining({
        endingBefore: "txn_c0000003",
        startingAfter: undefined,
      }),
    );
    expect(meta.hasNext).toBe(true);
    // Stripe says there is nothing newer: this is the newest page.
    expect(meta.hasPrevious).toBe(false);
  });

  it("with `before` has a previous page when Stripe has more newer lines", async () => {
    const { service } = setup({
      listLedgerPage: jest.fn().mockResolvedValue({
        lines: [line("txn_b0000002", 2)],
        hasMore: true,
      }),
    });

    const { meta } = await service.listTransactions(
      txQuery({ before: "txn_c0000003" }),
    );

    expect(meta.hasPrevious).toBe(true);
  });

  it("gives null cursors on an empty page", async () => {
    const { service } = setup();

    const { items, meta } = await service.listTransactions(txQuery());

    expect(items).toEqual([]);
    expect(meta).toMatchObject({
      hasNext: false,
      hasPrevious: false,
      nextCursor: null,
      previousCursor: null,
    });
  });

  it("answers 503, not an empty list, when Stripe does not answer, and logs without data", async () => {
    const { service } = setup({
      listLedgerPage: jest.fn().mockRejectedValue(new Error("stripe down")),
    });

    await expect(service.listTransactions(txQuery())).rejects.toBeInstanceOf(
      ServiceUnavailableError,
    );
    expect(console.error).toHaveBeenCalled();
  });

  it("answers 400, not 503, and reports nothing, when Stripe refuses the cursor", async () => {
    const { service } = setup({
      listLedgerPage: jest.fn().mockRejectedValue(
        new Stripe.errors.StripeInvalidRequestError({
          type: "invalid_request_error",
          code: "resource_missing",
          param: "ending_before",
          message: "No such balance transaction: 'txn_x'",
        }),
      ),
    });

    const error = await service
      .listTransactions(txQuery({ before: "txn_3BBBBBB2" }))
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toMatchObject({ status: 400, details: { field: "before" } });
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("revenueStripeService.getSummary", () => {
  const range = { from: "2026-11-01", to: "2026-11-30" };

  /** A gateway whose `sumLedger` answers per ledger type. */
  const byType = (answers: Record<string, LedgerTotal>) =>
    jest
      .fn()
      .mockImplementation(({ type }: { type: string }) =>
        Promise.resolve(answers[type] ?? total()),
      );

  it("adds up the fees Stripe collected and returned, its cost, and the net, from the ledger", async () => {
    const { service } = setup({
      sumLedger: byType({
        charge: total({ count: 10, amountCents: 27_284, feeCents: 1_319 }),
        refund: total({ count: 4, amountCents: -3_916 }),
        application_fee: total({ count: 11, amountCents: 1_578 }),
        application_fee_refund: total({ count: 1, amountCents: -54 }),
      }),
    });

    const summary = await service.getSummary(range);

    expect(summary).toEqual({
      stripe: "ok",
      figures: {
        paymentCount: 10,
        refundCount: 4,
        feesCollectedCents: 1_578,
        // A fee refund is a negative line: the fee given back is its size.
        feesReturnedCents: 54,
        stripeCostCents: 1_319,
        // 1,578 - 54 - 1,319
        netCents: 205,
      },
      asOf: NOW.toISOString(),
    });
  });

  it("reads each type separately, as the platform, for the range in India-day bounds, up to the cap", async () => {
    const { service, gateway } = setup();

    await service.getSummary(range);

    const types = jest
      .mocked(gateway.sumLedger)
      .mock.calls.map(([opts]) => opts.type)
      .sort();
    expect(types).toEqual([
      "application_fee",
      "application_fee_refund",
      "charge",
      "refund",
    ]);
    expect(gateway.sumLedger).toHaveBeenCalledWith({
      from: new Date("2026-11-01T00:00:00+05:30"),
      to: new Date("2026-12-01T00:00:00+05:30"),
      type: "charge",
      max: MAX_LEDGER_LINES_PER_TYPE,
    });
  });

  it("shows a net below zero as it is (costs higher than the fees)", async () => {
    const { service } = setup({
      sumLedger: byType({
        charge: total({ count: 2, amountCents: 2_000, feeCents: 300 }),
        application_fee: total({ count: 2, amountCents: 100 }),
      }),
    });

    const { figures } = await service.getSummary(range);

    expect(figures?.netCents).toBe(-200);
  });

  it("answers 'too_large' with no figures when any type has more lines than were read", async () => {
    const { service } = setup({
      sumLedger: byType({
        application_fee: total({
          count: MAX_LEDGER_LINES_PER_TYPE,
          truncated: true,
        }),
      }),
    });

    expect(await service.getSummary(range)).toEqual({
      stripe: "too_large",
      figures: null,
      asOf: NOW.toISOString(),
    });
  });

  it("answers 200-style 'unavailable' with no figures, never a made-up zero, when Stripe does not answer", async () => {
    const { service } = setup({
      sumLedger: jest.fn().mockRejectedValue(new Error("stripe down")),
    });

    expect(await service.getSummary(range)).toEqual({
      stripe: "unavailable",
      figures: null,
      asOf: NOW.toISOString(),
    });
    expect(console.error).toHaveBeenCalled();
  });
});
