import Stripe from "stripe";
import {
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
} from "../../../../core/http/errors";
import type { EarningsEventsQuery } from "../../schemas/earnings-events.schemas";
import type {
  EventSalesRow,
  PayoutAccountRow,
  RefundRow,
} from "../earnings.repository";
import {
  createEarningsService,
  type EarningsServiceDeps,
} from "../earnings.service";

const USER = { id: "11111111-1111-4111-8111-111111111111" };
const ORGANIZER_ID = "44444444-4444-4444-8444-444444444444";
const EVENT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EVENT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
// 2026-12-03 in India.
const NOW = new Date("2026-12-03T06:00:00.000Z");

function setup(
  over: Partial<EarningsServiceDeps["repository"]> = {},
  gatewayOver: Partial<EarningsServiceDeps["gateway"]> = {},
) {
  const repository: EarningsServiceDeps["repository"] = {
    findOrganizerId: jest.fn().mockResolvedValue(ORGANIZER_ID),
    listPayoutAccounts: jest.fn().mockResolvedValue([]),
    listSalesByDay: jest.fn().mockResolvedValue([]),
    listSalesByEvent: jest.fn().mockResolvedValue([]),
    listRefunds: jest.fn().mockResolvedValue([]),
    ...over,
  };
  const gateway: EarningsServiceDeps["gateway"] = {
    retrieveBalance: jest
      .fn()
      .mockResolvedValue({ availableCents: 0, pendingCents: 0 }),
    listPayoutsSummary: jest
      .fn()
      .mockResolvedValue({ inTransitCents: 0, bankLabel: null }),
    retrievePayoutSchedule: jest.fn().mockResolvedValue(null),
    updatePayoutSchedule: jest.fn().mockResolvedValue(null),
    ...gatewayOver,
  };
  return {
    repository,
    gateway,
    service: createEarningsService({ repository, gateway, now: () => NOW }),
  };
}

const refund = (over: Partial<RefundRow> = {}): RefundRow => ({
  refundedAt: new Date("2026-12-02T10:00:00.000Z"),
  amount: 4_000,
  itemAmount: 10_000,
  feeAmount: 500,
  eventId: EVENT_A,
  eventTitle: "Event A",
  ...over,
});

describe("earningsService.getOverview", () => {
  it("answers 403 for a user with no organizer profile and reads nothing else", async () => {
    const { service, repository } = setup({
      findOrganizerId: jest.fn().mockResolvedValue(null),
    });

    await expect(
      service.getOverview(USER, { period: "7_days" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repository.listSalesByDay).not.toHaveBeenCalled();
  });

  it("reads only this organizer's rows, from the start of the period", async () => {
    const { service, repository } = setup();

    await service.getOverview(USER, { period: "7_days" });

    // 7 days = today (3 Dec) and the 6 days before it: it starts at 00:00 on 27 Nov in India.
    const from = new Date("2026-11-26T18:30:00.000Z");
    expect(repository.findOrganizerId).toHaveBeenCalledWith(USER.id);
    expect(repository.listSalesByDay).toHaveBeenCalledWith(
      ORGANIZER_ID,
      from,
      null,
    );
    expect(repository.listRefunds).toHaveBeenCalledWith(
      ORGANIZER_ID,
      from,
      null,
    );
  });

  it("has no start date for all time", async () => {
    const { service, repository } = setup();

    await service.getOverview(USER, { period: "all_time" });

    expect(repository.listSalesByDay).toHaveBeenCalledWith(
      ORGANIZER_ID,
      null,
      null,
    );
  });

  it("adds up sales, takes off only the price part of a refund, and fills quiet days", async () => {
    const { service } = setup({
      listSalesByDay: jest.fn().mockResolvedValue([
        { day: "2026-12-01", count: 2, salesCents: 20_000 },
        { day: "2026-12-03", count: 1, salesCents: 10_000 },
      ]),
      listSalesByEvent: jest.fn().mockResolvedValue([
        {
          eventId: EVENT_A,
          title: "Event A",
          tickets: 3,
          seats: 0,
          salesCents: 30_000,
        },
      ]),
      // A buyer's own cancel: 4,000 back, inside the price, so no fee goes back.
      listRefunds: jest.fn().mockResolvedValue([refund()]),
    });

    const overview = await service.getOverview(USER, { period: "7_days" });

    expect(overview.summary).toEqual({
      salesCents: 30_000,
      paymentCount: 3,
      refundedCents: 4_000,
      refundCount: 1,
    });
    expect(overview.days).toHaveLength(7);
    expect(overview.days.at(0)?.date).toBe("2026-11-27");
    expect(overview.days.at(-1)?.date).toBe("2026-12-03");
    expect(overview.days.find((d) => d.date === "2026-12-01")).toEqual({
      date: "2026-12-01",
      count: 2,
      amountCents: 20_000,
    });
    // The refund was made on 2 Dec: that day has no sales, so it is a negative bar.
    expect(overview.days.find((d) => d.date === "2026-12-02")).toEqual({
      date: "2026-12-02",
      count: 0,
      amountCents: -4_000,
    });
    expect(
      overview.days.find((d) => d.date === "2026-11-30")?.amountCents,
    ).toBe(0);
  });

  it("never takes the platform fee off the organizer when the organizer cancels", async () => {
    const { service } = setup({
      // The whole total went back: 10,500 = price 10,000 + fee 500. The organizer's loss is 10,000.
      listRefunds: jest.fn().mockResolvedValue([refund({ amount: 10_500 })]),
    });

    const overview = await service.getOverview(USER, { period: "7_days" });

    expect(overview.summary.refundedCents).toBe(10_000);
  });

  it("does not read the per-event sales (the table is its own paged read)", async () => {
    const { service, repository } = setup();

    const overview = await service.getOverview(USER, { period: "30_days" });

    expect(repository.listSalesByEvent).not.toHaveBeenCalled();
    expect(overview).not.toHaveProperty("events");
  });

  it("returns zeros and quiet days (not an error) for an organizer with no sales", async () => {
    const { service } = setup();

    const overview = await service.getOverview(USER, { period: "7_days" });

    expect(overview.summary).toEqual({
      salesCents: 0,
      paymentCount: 0,
      refundedCents: 0,
      refundCount: 0,
    });
    expect(overview.days).toHaveLength(7);
  });

  it("returns no days for all time when there is no data at all", async () => {
    const { service } = setup();

    const overview = await service.getOverview(USER, { period: "all_time" });

    expect(overview.days).toEqual([]);
  });
});

// ---- listEventEarnings ------------------------------------------------------------------------

const sales = (over: Partial<EventSalesRow> = {}): EventSalesRow => ({
  eventId: EVENT_A,
  title: "Event A",
  tickets: 1,
  seats: 0,
  salesCents: 5_000,
  ...over,
});

/** `count` events, "Event 01" ... , each with 2 tickets and $100, so the order is by title. */
const manySales = (count: number): EventSalesRow[] =>
  Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    return sales({
      eventId: `eeeeeeee-eeee-4eee-8eee-${number.padStart(12, "0")}`,
      title: `Event ${number}`,
      tickets: 2,
      salesCents: 10_000,
    });
  });

describe("earningsService.listEventEarnings", () => {
  const query = (
    over: Partial<EarningsEventsQuery> = {},
  ): EarningsEventsQuery => ({
    period: "30_days",
    page: 1,
    pageSize: 10,
    ...over,
  });

  it("answers 403 for a user with no organizer profile and reads nothing else", async () => {
    const { service, repository } = setup({
      findOrganizerId: jest.fn().mockResolvedValue(null),
    });

    await expect(
      service.listEventEarnings(USER, query()),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repository.listSalesByEvent).not.toHaveBeenCalled();
    expect(repository.listRefunds).not.toHaveBeenCalled();
  });

  it("reads only this organizer's rows, from the start of the period, and passes the search down to both reads", async () => {
    const { service, repository } = setup();

    await service.listEventEarnings(
      USER,
      query({ period: "7_days", search: "summit" }),
    );

    const from = new Date("2026-11-26T18:30:00.000Z");
    expect(repository.findOrganizerId).toHaveBeenCalledWith(USER.id);
    expect(repository.listSalesByEvent).toHaveBeenCalledWith(
      ORGANIZER_ID,
      from,
      null,
      "summit",
    );
    expect(repository.listRefunds).toHaveBeenCalledWith(
      ORGANIZER_ID,
      from,
      null,
      "summit",
    );
  });

  it("sends no search when none was typed, and no start date for all time", async () => {
    const { service, repository } = setup();

    await service.listEventEarnings(USER, query({ period: "all_time" }));

    expect(repository.listSalesByEvent).toHaveBeenCalledWith(
      ORGANIZER_ID,
      null,
      null,
      undefined,
    );
  });

  it("adds the price part of each refund to its event, and the net follows", async () => {
    const { service } = setup({
      listSalesByEvent: jest
        .fn()
        .mockResolvedValue([sales({ tickets: 3, salesCents: 30_000 })]),
      // A buyer's own cancel: 4,000 back, inside the price, so no fee goes back.
      listRefunds: jest.fn().mockResolvedValue([refund()]),
    });

    const { items } = await service.listEventEarnings(USER, query());

    expect(items).toEqual([
      {
        id: EVENT_A,
        title: "Event A",
        tickets: 3,
        seats: 0,
        salesCents: 30_000,
        refundedCents: 4_000,
        netCents: 26_000,
      },
    ]);
  });

  it("never takes the platform fee off the organizer when the organizer cancels", async () => {
    const { service } = setup({
      listSalesByEvent: jest.fn().mockResolvedValue([sales()]),
      // 10,500 = price 10,000 + fee 500: the organizer's loss is 10,000.
      listRefunds: jest.fn().mockResolvedValue([refund({ amount: 10_500 })]),
    });

    const { items } = await service.listEventEarnings(USER, query());

    expect(items[0]?.refundedCents).toBe(10_000);
  });

  it("lists an event that only had refunds in the period, and orders events by net, then title", async () => {
    const { service } = setup({
      listSalesByEvent: jest
        .fn()
        .mockResolvedValue([
          sales({ eventId: EVENT_B, title: "Event B", salesCents: 5_000 }),
          sales({ eventId: EVENT_A, title: "Event A", salesCents: 5_000 }),
        ]),
      listRefunds: jest.fn().mockResolvedValue([
        refund({
          eventId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          eventTitle: "Event C",
          amount: 2_000,
        }),
      ]),
    });

    const { items, meta } = await service.listEventEarnings(USER, query());

    // Equal nets sort by title; the refund-only event is last, below zero.
    expect(items.map((event) => [event.title, event.netCents])).toEqual([
      ["Event A", 5_000],
      ["Event B", 5_000],
      ["Event C", -2_000],
    ]);
    expect(items[2]).toMatchObject({ tickets: 0, salesCents: 0 });
    expect(meta.total).toBe(3);
  });

  it("cuts one page, and counts and totals every matching event, not only the page", async () => {
    const { service } = setup({
      listSalesByEvent: jest.fn().mockResolvedValue(manySales(12)),
    });

    const first = await service.listEventEarnings(USER, query());
    const second = await service.listEventEarnings(USER, query({ page: 2 }));

    expect(first.items).toHaveLength(10);
    expect(first.items[0]?.title).toBe("Event 01");
    expect(second.items.map((event) => event.title)).toEqual([
      "Event 11",
      "Event 12",
    ]);
    for (const { meta } of [first, second]) {
      expect(meta.total).toBe(12);
      expect(meta.totals).toEqual({
        tickets: 24,
        seats: 0,
        salesCents: 120_000,
        refundedCents: 0,
        netCents: 120_000,
      });
    }
    expect(second.meta).toMatchObject({ page: 2, pageSize: 10 });
  });

  it("honours the page size", async () => {
    const { service } = setup({
      listSalesByEvent: jest.fn().mockResolvedValue(manySales(12)),
    });

    const { items, meta } = await service.listEventEarnings(
      USER,
      query({ page: 3, pageSize: 5 }),
    );

    expect(items.map((event) => event.title)).toEqual(["Event 11", "Event 12"]);
    expect(meta).toMatchObject({ page: 3, pageSize: 5, total: 12 });
  });

  it("answers an empty page, with the true total, for a page past the end", async () => {
    const { service } = setup({
      listSalesByEvent: jest.fn().mockResolvedValue(manySales(3)),
    });

    const { items, meta } = await service.listEventEarnings(
      USER,
      query({ page: 9 }),
    );

    expect(items).toEqual([]);
    expect(meta).toMatchObject({ page: 9, total: 3 });
    expect(meta.totals.salesCents).toBe(30_000);
  });

  it("answers an empty list and zero totals for an organizer with no sales", async () => {
    const { service } = setup();

    const { items, meta } = await service.listEventEarnings(USER, query());

    expect(items).toEqual([]);
    expect(meta).toEqual({
      page: 1,
      pageSize: 10,
      total: 0,
      totals: {
        tickets: 0,
        seats: 0,
        salesCents: 0,
        refundedCents: 0,
        netCents: 0,
      },
    });
  });
});

// ---- getBalance (Stripe is the gateway, mocked) ---------------------------------------------------

const ACCT_OPEN = "acct_open";
const ACCT_CLOSED = "acct_closed";

const account = (over: Partial<PayoutAccountRow> = {}): PayoutAccountRow => ({
  stripeAccountId: ACCT_OPEN,
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disconnectedAt: null,
  closedAt: null,
  ...over,
});

/** A gateway whose answers depend on which account is asked. */
const byAccount = <T>(answers: Record<string, T | Error>) =>
  jest.fn(async (id: string) => {
    const answer = answers[id];
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw new Error("unexpected account");
    return answer;
  });

describe("earningsService.getBalance", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("answers 403 for a user with no organizer profile and asks Stripe nothing", async () => {
    const { service, gateway } = setup({
      findOrganizerId: jest.fn().mockResolvedValue(null),
    });

    await expect(service.getBalance(USER)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(gateway.retrieveBalance).not.toHaveBeenCalled();
  });

  it("says there is nothing to ask when the organizer has no payout account", async () => {
    const { service, gateway } = setup();

    const result = await service.getBalance(USER);

    expect(result.stripe).toBe("none");
    expect(result.account.state).toBe("not_connected");
    expect(result.balance).toMatchObject({
      availableCents: 0,
      pendingCents: 0,
      inTransitCents: 0,
    });
    expect(gateway.retrieveBalance).not.toHaveBeenCalled();
  });

  it("reads the organizer's own account as that account and returns Stripe's figures", async () => {
    const { service, repository, gateway } = setup(
      { listPayoutAccounts: jest.fn().mockResolvedValue([account()]) },
      {
        retrieveBalance: byAccount({
          [ACCT_OPEN]: { availableCents: 500, pendingCents: 11_945 },
        }),
        listPayoutsSummary: byAccount({
          [ACCT_OPEN]: {
            inTransitCents: 100,
            bankLabel: "STRIPE TEST BANK ••0009",
          },
        }),
        retrievePayoutSchedule: byAccount({
          [ACCT_OPEN]: {
            interval: "weekly",
            weeklyDays: ["friday"],
            monthlyDays: [],
          },
        }),
      },
    );

    const result = await service.getBalance(USER);

    expect(repository.listPayoutAccounts).toHaveBeenCalledWith(ORGANIZER_ID);
    expect(gateway.retrieveBalance).toHaveBeenCalledWith(ACCT_OPEN);
    expect(result).toEqual({
      account: {
        state: "active",
        disconnectedOn: null,
        scheduleLabel: "Weekly on Fridays",
        schedule: { interval: "weekly", weeklyDay: "friday", monthlyDay: null },
        bankLabel: "STRIPE TEST BANK ••0009",
      },
      stripe: "ok",
      balance: {
        availableCents: 500,
        pendingCents: 11_945,
        inTransitCents: 100,
        owedToPlatformCents: 0,
        asOf: NOW.toISOString(),
      },
    });
  });

  it("turns a balance below zero into money owed, and never shows a negative figure", async () => {
    const { service } = setup(
      { listPayoutAccounts: jest.fn().mockResolvedValue([account()]) },
      {
        retrieveBalance: jest
          .fn()
          .mockResolvedValue({ availableCents: -1_200, pendingCents: -300 }),
      },
    );

    const { balance } = await service.getBalance(USER);

    expect(balance).toMatchObject({
      availableCents: 0,
      pendingCents: 0,
      owedToPlatformCents: 1_500,
    });
  });

  it("is unavailable, with no figures and no zero, when Stripe fails for the open account", async () => {
    const { service } = setup(
      { listPayoutAccounts: jest.fn().mockResolvedValue([account()]) },
      {
        retrieveBalance: jest.fn().mockRejectedValue(new Error("stripe down")),
      },
    );

    const result = await service.getBalance(USER);

    expect(result.stripe).toBe("unavailable");
    expect(result.balance).toBeNull();
    // The account's state still comes from our own row.
    expect(result.account.state).toBe("active");
  });

  it("keeps the label empty, not the whole balance, when only the schedule fails", async () => {
    const { service } = setup(
      { listPayoutAccounts: jest.fn().mockResolvedValue([account()]) },
      {
        retrieveBalance: jest
          .fn()
          .mockResolvedValue({ availableCents: 700, pendingCents: 0 }),
        retrievePayoutSchedule: jest
          .fn()
          .mockRejectedValue(new Error("settings down")),
      },
    );

    const result = await service.getBalance(USER);

    expect(result.stripe).toBe("ok");
    expect(result.balance?.availableCents).toBe(700);
    expect(result.account.scheduleLabel).toBeNull();
  });

  it("adds a closed account's money to the open one's, and asks it without the schedule", async () => {
    const { service, gateway } = setup(
      {
        listPayoutAccounts: jest
          .fn()
          .mockResolvedValue([
            account(),
            account({ stripeAccountId: ACCT_CLOSED, closedAt: new Date() }),
          ]),
      },
      {
        retrieveBalance: byAccount({
          [ACCT_OPEN]: { availableCents: 500, pendingCents: 100 },
          [ACCT_CLOSED]: { availableCents: 200, pendingCents: 50 },
        }),
        listPayoutsSummary: byAccount({
          [ACCT_OPEN]: { inTransitCents: 0, bankLabel: null },
          [ACCT_CLOSED]: { inTransitCents: 300, bankLabel: "Old bank ••1111" },
        }),
      },
    );

    const { balance, account: shown } = await service.getBalance(USER);

    expect(balance).toMatchObject({
      availableCents: 700,
      pendingCents: 150,
      inTransitCents: 300,
    });
    expect(shown.bankLabel).toBe("Old bank ••1111");
    expect(gateway.retrievePayoutSchedule).toHaveBeenCalledTimes(1);
    expect(gateway.retrievePayoutSchedule).toHaveBeenCalledWith(ACCT_OPEN);
  });

  it("skips a closed account Stripe cannot read, so it does not hide the open account", async () => {
    const { service } = setup(
      {
        listPayoutAccounts: jest
          .fn()
          .mockResolvedValue([
            account(),
            account({ stripeAccountId: ACCT_CLOSED, closedAt: new Date() }),
          ]),
      },
      {
        retrieveBalance: byAccount({
          [ACCT_OPEN]: { availableCents: 500, pendingCents: 0 },
          [ACCT_CLOSED]: new Error("account_invalid"),
        }),
        listPayoutsSummary: byAccount({
          [ACCT_OPEN]: { inTransitCents: 0, bankLabel: null },
          [ACCT_CLOSED]: { inTransitCents: 0, bankLabel: null },
        }),
      },
    );

    const result = await service.getBalance(USER);

    expect(result.stripe).toBe("ok");
    expect(result.balance?.availableCents).toBe(500);
  });

  it("is unavailable when only a closed account exists and Stripe cannot read it", async () => {
    const { service } = setup(
      {
        listPayoutAccounts: jest
          .fn()
          .mockResolvedValue([account({ closedAt: new Date() })]),
      },
      {
        retrieveBalance: jest
          .fn()
          .mockRejectedValue(new Error("account_invalid")),
      },
    );

    const result = await service.getBalance(USER);

    expect(result.stripe).toBe("unavailable");
    expect(result.account.state).toBe("not_connected");
  });

  it("reports a paused account as disconnected, with the day, and still reads its balance", async () => {
    const pausedAt = new Date("2026-11-20T08:00:00.000Z");
    const { service, gateway } = setup(
      {
        listPayoutAccounts: jest
          .fn()
          .mockResolvedValue([account({ disconnectedAt: pausedAt })]),
      },
      {
        retrieveBalance: jest
          .fn()
          .mockResolvedValue({ availableCents: 900, pendingCents: 0 }),
      },
    );

    const result = await service.getBalance(USER);

    expect(result.account.state).toBe("disconnected");
    expect(result.account.disconnectedOn).toBe(pausedAt.toISOString());
    expect(gateway.retrieveBalance).toHaveBeenCalled();
    expect(result.balance?.availableCents).toBe(900);
  });
});

describe("earningsService.updatePayoutSchedule", () => {
  const WEEKLY_FRIDAY = { interval: "weekly", weeklyDay: "friday" } as const;
  const STRIPE_SAYS_FRIDAY = {
    interval: "weekly",
    weeklyDays: ["friday"],
    monthlyDays: [],
  };

  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("changes the schedule of the organizer's OPEN account and returns what Stripe says", async () => {
    const { service, repository, gateway } = setup(
      { listPayoutAccounts: jest.fn().mockResolvedValue([account()]) },
      {
        updatePayoutSchedule: jest.fn().mockResolvedValue(STRIPE_SAYS_FRIDAY),
      },
    );

    const result = await service.updatePayoutSchedule(USER, WEEKLY_FRIDAY);

    expect(repository.findOrganizerId).toHaveBeenCalledWith(USER.id);
    expect(gateway.updatePayoutSchedule).toHaveBeenCalledWith(
      ACCT_OPEN,
      WEEKLY_FRIDAY,
    );
    expect(result).toEqual({
      schedule: { interval: "weekly", weeklyDay: "friday", monthlyDay: null },
      scheduleLabel: "Weekly on Fridays",
    });
  });

  it("changes a closed account's schedule never: only the open one is touched", async () => {
    const { service, gateway } = setup(
      {
        listPayoutAccounts: jest
          .fn()
          .mockResolvedValue([
            account({ stripeAccountId: "acct_old", closedAt: new Date() }),
            account(),
          ]),
      },
      {
        updatePayoutSchedule: jest.fn().mockResolvedValue(STRIPE_SAYS_FRIDAY),
      },
    );

    await service.updatePayoutSchedule(USER, WEEKLY_FRIDAY);

    expect(gateway.updatePayoutSchedule).toHaveBeenCalledTimes(1);
    expect(gateway.updatePayoutSchedule).toHaveBeenCalledWith(
      ACCT_OPEN,
      WEEKLY_FRIDAY,
    );
  });

  it("answers 403 for a user with no organizer profile and asks Stripe nothing", async () => {
    const { service, gateway } = setup({
      findOrganizerId: jest.fn().mockResolvedValue(null),
    });

    await expect(
      service.updatePayoutSchedule(USER, WEEKLY_FRIDAY),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(gateway.updatePayoutSchedule).not.toHaveBeenCalled();
  });

  it.each([
    ["has no payout account", []],
    ["only has a closed account", [account({ closedAt: new Date() })]],
    [
      "has paused the account",
      [account({ disconnectedAt: new Date("2026-11-20T08:00:00.000Z") })],
    ],
    ["has an account Stripe holds back", [account({ payoutsEnabled: false })]],
    [
      "has not finished onboarding",
      [account({ detailsSubmitted: false, payoutsEnabled: false })],
    ],
  ])(
    "answers 409 and sends nothing to Stripe when the organizer %s",
    async (_name, rows) => {
      const { service, gateway } = setup({
        listPayoutAccounts: jest.fn().mockResolvedValue(rows),
      });

      const error = await service
        .updatePayoutSchedule(USER, WEEKLY_FRIDAY)
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).code).toBe("PAYOUT_ACCOUNT_NOT_ACTIVE");
      expect(gateway.updatePayoutSchedule).not.toHaveBeenCalled();
    },
  );

  it("answers 409, and says nothing changed, when Stripe refuses the change", async () => {
    const { service } = setup(
      { listPayoutAccounts: jest.fn().mockResolvedValue([account()]) },
      {
        updatePayoutSchedule: jest.fn().mockRejectedValue(
          new Stripe.errors.StripeInvalidRequestError({
            type: "invalid_request_error",
            message: "Cannot set the schedule of acct_open",
          }),
        ),
      },
    );

    const error = await service
      .updatePayoutSchedule(USER, WEEKLY_FRIDAY)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("PAYOUT_SCHEDULE_REJECTED");
    // Stripe's own words (they name an account) never reach the browser.
    expect((error as ConflictError).message).not.toContain("acct_open");
    expect(console.error).toHaveBeenCalled();
  });

  it("answers 503 when Stripe does not answer", async () => {
    const { service } = setup(
      { listPayoutAccounts: jest.fn().mockResolvedValue([account()]) },
      {
        updatePayoutSchedule: jest
          .fn()
          .mockRejectedValue(new Error("connection reset")),
      },
    );

    await expect(
      service.updatePayoutSchedule(USER, WEEKLY_FRIDAY),
    ).rejects.toBeInstanceOf(ServiceUnavailableError);
  });
});
