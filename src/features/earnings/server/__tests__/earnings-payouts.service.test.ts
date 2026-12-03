import Stripe from "stripe";
import {
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../../../../core/http/errors";
import type { EarningsPayoutsQuery } from "../../schemas/earnings-payouts.schemas";
import type { PayoutAccountRow } from "../earnings.repository";
import {
  createEarningsPayoutsService,
  MAX_PAYOUTS_PER_ACCOUNT,
  toPayoutRow,
  type EarningsPayoutsServiceDeps,
} from "../earnings-payouts.service";
import type { PayoutView } from "../stripe-earnings.gateway";

const USER = { id: "11111111-1111-4111-8111-111111111111" };
const ORGANIZER_ID = "44444444-4444-4444-8444-444444444444";
const NOW = new Date("2026-12-03T06:00:00.000Z");
const OPEN = "acct_open";
const CLOSED = "acct_closed";

const account = (over: Partial<PayoutAccountRow> = {}): PayoutAccountRow => ({
  stripeAccountId: OPEN,
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disconnectedAt: null,
  closedAt: null,
  ...over,
});

/** A payout sent `daysAgo` days before NOW. */
const payout = (
  id: string,
  daysAgo: number,
  over: Partial<PayoutView> = {},
): PayoutView => ({
  id,
  status: "paid",
  amountCents: 1_000,
  createdAt: new Date(NOW.getTime() - daysAgo * 24 * 60 * 60 * 1000),
  arrivesAt: new Date(NOW.getTime() - (daysAgo - 2) * 24 * 60 * 60 * 1000),
  bankLabel: "HDFC Bank ••4821",
  failureCode: null,
  ...over,
});

function setup(
  accounts: PayoutAccountRow[],
  gatewayOver: Partial<EarningsPayoutsServiceDeps["gateway"]> = {},
) {
  const repository: EarningsPayoutsServiceDeps["repository"] = {
    findOrganizerId: jest.fn().mockResolvedValue(ORGANIZER_ID),
    listPayoutAccounts: jest.fn().mockResolvedValue(accounts),
  };
  const gateway: EarningsPayoutsServiceDeps["gateway"] = {
    listPayouts: jest.fn().mockResolvedValue({ payouts: [], truncated: false }),
    listPayoutsPage: jest
      .fn()
      .mockResolvedValue({ payouts: [], hasMore: false }),
    retrievePayout: jest.fn().mockResolvedValue(null),
    ...gatewayOver,
  };
  return {
    repository,
    gateway,
    service: createEarningsPayoutsService({
      repository,
      gateway,
      now: () => NOW,
    }),
  };
}

/** A gateway list that answers per account (a payout list, or an Error to throw). */
const listByAccount = (
  answers: Record<string, PayoutView[] | Error>,
  truncated = false,
) =>
  jest.fn(async (id: string) => {
    const answer = answers[id];
    if (answer instanceof Error) throw answer;
    if (!answer) throw new Error("unexpected account");
    return { payouts: answer, truncated };
  });

/** What `listPayoutsPage` answers: one page and Stripe's `has_more`. */
const pageOf = (payouts: PayoutView[], hasMore = false) =>
  jest.fn().mockResolvedValue({ payouts, hasMore });

const query = (
  over: Partial<EarningsPayoutsQuery> = {},
): EarningsPayoutsQuery => ({
  status: "all",
  period: "all_time",
  pageSize: 10,
  ...over,
});

beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

describe("toPayoutRow", () => {
  it("gives the browser our words and no Stripe code, account or bank id", () => {
    const row = toPayoutRow(
      payout("po_failed1", 3, {
        status: "failed",
        arrivesAt: null,
        failureCode: "invalid_account_number",
      }),
    );

    expect(row).toEqual({
      id: "po_failed1",
      sentAt: new Date(NOW.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString(),
      arrivesAt: null,
      amountCents: 1_000,
      bankLabel: "HDFC Bank ••4821",
      status: "failed",
      failureMessage: "The bank account number is not valid.",
    });
    expect(Object.keys(row)).not.toContain("failureCode");
  });

  it("names the bank 'Bank account' when Stripe does not, and gives no failure words to a paid payout", () => {
    const row = toPayoutRow(
      payout("po_paid0001", 1, { bankLabel: null, failureCode: "declined" }),
    );

    expect(row.bankLabel).toBe("Bank account");
    expect(row.failureMessage).toBeNull();
  });
});

describe("earningsPayoutsService.listPayouts", () => {
  it("answers 403 for a user with no organizer profile and asks Stripe nothing", async () => {
    const { service, repository, gateway } = setup([account()]);
    jest.mocked(repository.findOrganizerId).mockResolvedValue(null);

    await expect(service.listPayouts(USER, query())).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(gateway.listPayoutsPage).not.toHaveBeenCalled();
  });

  it("asks Stripe for ONE page as the organizer's OWN account, from our records, with the page size and no cursor", async () => {
    const { service, repository, gateway } = setup([account()]);

    await service.listPayouts(USER, query({ pageSize: 25 }));

    expect(repository.listPayoutAccounts).toHaveBeenCalledWith(ORGANIZER_ID);
    expect(gateway.listPayoutsPage).toHaveBeenCalledTimes(1);
    expect(gateway.listPayoutsPage).toHaveBeenCalledWith(OPEN, {
      from: undefined,
      status: undefined,
      limit: 25,
      startingAfter: undefined,
      endingBefore: undefined,
    });
    // The list never reads the organizer's whole history.
    expect(gateway.listPayouts).not.toHaveBeenCalled();
  });

  it("sends the status and the period's start to Stripe", async () => {
    const { service, gateway } = setup([account()]);

    await service.listPayouts(
      USER,
      query({ status: "failed", period: "7_days" }),
    );

    // 7 days = today and the 6 before it, from 00:00 India time.
    expect(gateway.listPayoutsPage).toHaveBeenCalledWith(
      OPEN,
      expect.objectContaining({
        status: "failed",
        from: new Date("2026-11-26T18:30:00.000Z"),
      }),
    );
  });

  it("reads the OPEN account, even when it is not the first, and says an earlier closed one exists", async () => {
    const { service, gateway } = setup(
      [
        account({ stripeAccountId: CLOSED, closedAt: NOW }),
        account({ stripeAccountId: OPEN }),
      ],
      { listPayoutsPage: pageOf([payout("po_open_new", 1)]) },
    );

    const { meta } = await service.listPayouts(USER, query());

    expect(gateway.listPayoutsPage).toHaveBeenCalledTimes(1);
    expect(gateway.listPayoutsPage).toHaveBeenCalledWith(
      OPEN,
      expect.anything(),
    );
    expect(meta.hasClosedAccounts).toBe(true);
  });

  it("reads the newest closed account when none is open", async () => {
    const { service, gateway } = setup([
      account({ stripeAccountId: "acct_closed2", closedAt: NOW }),
      account({ stripeAccountId: CLOSED, closedAt: new Date(0) }),
    ]);

    const { meta } = await service.listPayouts(USER, query());

    expect(gateway.listPayoutsPage).toHaveBeenCalledWith(
      "acct_closed2",
      expect.anything(),
    );
    expect(meta.hasClosedAccounts).toBe(true);
  });

  it("says no closed account is hidden when the organizer has only one account", async () => {
    const { service } = setup([account()]);

    expect((await service.listPayouts(USER, query())).meta).toMatchObject({
      hasClosedAccounts: false,
    });
  });

  it("returns an empty page, not an error, and never calls Stripe, when the organizer has no account", async () => {
    const { service, gateway } = setup([]);

    const { items, meta } = await service.listPayouts(USER, query());

    expect(items).toEqual([]);
    expect(meta).toEqual({
      pageSize: 10,
      hasNext: false,
      hasPrevious: false,
      nextCursor: null,
      previousCursor: null,
      hasClosedAccounts: false,
    });
    expect(gateway.listPayoutsPage).not.toHaveBeenCalled();
  });

  it("on the newest page has a next page when Stripe says there is more, and no previous one", async () => {
    const { service } = setup([account()], {
      listPayoutsPage: pageOf(
        [payout("po_a0000001", 1), payout("po_b0000002", 2)],
        true,
      ),
    });

    const { items, meta } = await service.listPayouts(USER, query());

    expect(items.map((row) => row.id)).toEqual(["po_a0000001", "po_b0000002"]);
    expect(meta).toEqual({
      pageSize: 10,
      hasNext: true,
      hasPrevious: false,
      // The page's last payout takes you to the older payouts, its first to the newer ones.
      nextCursor: "po_b0000002",
      previousCursor: "po_a0000001",
      hasClosedAccounts: false,
    });
  });

  it("with `after` (the next page) has a previous page, and a next one only if Stripe says so", async () => {
    const { service, gateway } = setup([account()], {
      listPayoutsPage: pageOf([payout("po_c0000003", 3)], false),
    });

    const { meta } = await service.listPayouts(
      USER,
      query({ after: "po_b0000002" }),
    );

    expect(gateway.listPayoutsPage).toHaveBeenCalledWith(
      OPEN,
      expect.objectContaining({
        startingAfter: "po_b0000002",
        endingBefore: undefined,
      }),
    );
    expect(meta.hasPrevious).toBe(true);
    expect(meta.hasNext).toBe(false);
  });

  it("with `before` (the previous page) always has a next page, the one we came from, and a previous one only if Stripe says so", async () => {
    const { service, gateway } = setup([account()], {
      listPayoutsPage: pageOf(
        [payout("po_a0000001", 1), payout("po_b0000002", 2)],
        false,
      ),
    });

    const { meta } = await service.listPayouts(
      USER,
      query({ before: "po_c0000003" }),
    );

    expect(gateway.listPayoutsPage).toHaveBeenCalledWith(
      OPEN,
      expect.objectContaining({
        endingBefore: "po_c0000003",
        startingAfter: undefined,
      }),
    );
    expect(meta.hasNext).toBe(true);
    // Stripe says there is nothing newer: this is the newest page.
    expect(meta.hasPrevious).toBe(false);
  });

  it("with `before` has a previous page when Stripe has more newer payouts", async () => {
    const { service } = setup([account()], {
      listPayoutsPage: pageOf([payout("po_b0000002", 2)], true),
    });

    const { meta } = await service.listPayouts(
      USER,
      query({ before: "po_c0000003" }),
    );

    expect(meta.hasPrevious).toBe(true);
  });

  it("has no previous page after `after` when the page came back empty", async () => {
    const { service } = setup([account()], {
      listPayoutsPage: pageOf([], false),
    });

    const { items, meta } = await service.listPayouts(
      USER,
      query({ after: "po_b0000002" }),
    );

    expect(items).toEqual([]);
    expect(meta).toMatchObject({
      hasNext: false,
      hasPrevious: false,
      nextCursor: null,
      previousCursor: null,
    });
  });

  it("gives the browser our words for a failed payout", async () => {
    const { service } = setup([account()], {
      listPayoutsPage: pageOf([
        payout("po_failed01", 2, {
          status: "failed",
          arrivesAt: null,
          failureCode: "account_closed",
        }),
      ]),
    });

    const { items } = await service.listPayouts(USER, query());

    expect(items[0]).toMatchObject({
      status: "failed",
      failureMessage: "The bank account is closed.",
    });
  });

  it("answers 503, not an empty list, when Stripe does not answer, and logs without data", async () => {
    const { service } = setup([account()], {
      listPayoutsPage: jest.fn().mockRejectedValue(new Error("stripe down")),
    });

    await expect(service.listPayouts(USER, query())).rejects.toBeInstanceOf(
      ServiceUnavailableError,
    );
    expect(console.error).toHaveBeenCalled();
  });

  it("answers 400, not 503, and reports nothing, when Stripe refuses the cursor", async () => {
    const { service } = setup([account()], {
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
      .listPayouts(USER, query({ after: "po_b0000002" }))
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toMatchObject({ status: 400, details: { field: "after" } });
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("earningsPayoutsService.getSummary", () => {
  it("gives the four newest payouts whatever the period", async () => {
    const { service, gateway } = setup([account()], {
      listPayouts: listByAccount({
        [OPEN]: [1, 2, 3, 4, 5, 6].map((days) =>
          payout(`po_p${days}00000`, days * 20),
        ),
      }),
    });

    const summary = await service.getSummary(USER, { period: "7_days" });

    expect(summary.recent.map((row) => row.id)).toEqual([
      "po_p100000",
      "po_p200000",
      "po_p300000",
      "po_p400000",
    ]);
    // The summary still reads the organizer's own accounts' payouts, up to the cap.
    expect(gateway.listPayouts).toHaveBeenCalledWith(OPEN, {
      max: MAX_PAYOUTS_PER_ACCOUNT,
    });
  });

  it("adds up the paid payouts that arrived in the period", async () => {
    const { service } = setup([account()], {
      listPayouts: listByAccount({
        [OPEN]: [
          payout("po_in_wk_01", 3, { amountCents: 500 }),
          payout("po_in_wk_02", 5, { amountCents: 250 }),
          payout("po_old_0001", 40, { amountCents: 9_000 }),
          payout("po_transit1", 1, { status: "in_transit", amountCents: 700 }),
        ],
      }),
    });

    const week = await service.getSummary(USER, { period: "7_days" });
    const all = await service.getSummary(USER, { period: "all_time" });

    expect(week).toMatchObject({ paidToBankCents: 750, paidCount: 2 });
    expect(all).toMatchObject({ paidToBankCents: 9_750, paidCount: 3 });
  });

  it("warns about the latest failed payout when nothing went out after it", async () => {
    const failed = payout("po_failed01", 5, {
      status: "failed",
      arrivesAt: null,
      failureCode: "account_closed",
    });
    const { service } = setup([account()], {
      listPayouts: listByAccount({
        [OPEN]: [
          payout("po_cancel01", 2, { status: "canceled", arrivesAt: null }),
          failed,
        ],
      }),
    });

    const summary = await service.getSummary(USER, { period: "30_days" });

    expect(summary.failedPayout).toMatchObject({
      id: "po_failed01",
      failureMessage: "The bank account is closed.",
    });
  });

  it("does not warn when a newer payout is already on its way or paid", async () => {
    const failed = payout("po_failed01", 9, {
      status: "failed",
      arrivesAt: null,
    });
    for (const status of ["pending", "in_transit", "paid"] as const) {
      const { service } = setup([account()], {
        listPayouts: listByAccount({
          [OPEN]: [payout("po_newer001", 1, { status }), failed],
        }),
      });

      const summary = await service.getSummary(USER, { period: "30_days" });

      expect(summary.failedPayout).toBeNull();
    }
  });

  it("has nothing to warn about, and zero totals, for an organizer with no payouts", async () => {
    const { service } = setup([]);

    expect(await service.getSummary(USER, { period: "30_days" })).toEqual({
      recent: [],
      failedPayout: null,
      paidToBankCents: 0,
      paidCount: 0,
    });
  });

  it("answers 503 when the open account cannot be read, so the page never shows 'no payouts'", async () => {
    const { service } = setup([account()], {
      listPayouts: jest.fn().mockRejectedValue(new Error("stripe down")),
    });

    await expect(
      service.getSummary(USER, { period: "30_days" }),
    ).rejects.toBeInstanceOf(ServiceUnavailableError);
  });
});

describe("earningsPayoutsService.getPayout", () => {
  it("asks Stripe for the payout as each of the organizer's own accounts and returns the one that has it", async () => {
    const { service, gateway } = setup(
      [account(), account({ stripeAccountId: CLOSED, closedAt: NOW })],
      {
        retrievePayout: jest.fn(async (id: string) =>
          id === CLOSED ? payout("po_closed_one", 6) : null,
        ),
      },
    );

    const detail = await service.getPayout(USER, "po_closed_one");

    expect(gateway.retrievePayout).toHaveBeenCalledWith(OPEN, "po_closed_one");
    expect(gateway.retrievePayout).toHaveBeenCalledWith(
      CLOSED,
      "po_closed_one",
    );
    expect(detail.payout.id).toBe("po_closed_one");
    expect(detail.createdAt).toBe(
      new Date(NOW.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString(),
    );
  });

  it("answers 404 for a payout none of the organizer's accounts has (someone else's, or unknown)", async () => {
    const { service } = setup([account()]);

    await expect(
      service.getPayout(USER, "po_someone_else"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("answers 404, not 403, so it never confirms that another organizer's payout exists", async () => {
    const { service } = setup([account()]);

    await expect(
      service.getPayout(USER, "po_someone_else"),
    ).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
  });

  it("answers 403 for a user with no organizer profile", async () => {
    const { service, repository } = setup([account()]);
    jest.mocked(repository.findOrganizerId).mockResolvedValue(null);

    await expect(
      service.getPayout(USER, "po_whatever1"),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("answers 404 for an organizer with no account at all", async () => {
    const { service, gateway } = setup([]);

    await expect(
      service.getPayout(USER, "po_whatever1"),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(gateway.retrievePayout).not.toHaveBeenCalled();
  });

  it("answers 503, not a false 404, when the OPEN account could not be asked", async () => {
    const { service } = setup([account()], {
      retrievePayout: jest.fn().mockRejectedValue(new Error("stripe down")),
    });

    await expect(
      service.getPayout(USER, "po_whatever1"),
    ).rejects.toBeInstanceOf(ServiceUnavailableError);
  });

  it("answers 404 when only a closed account could not be asked", async () => {
    const { service } = setup(
      [account(), account({ stripeAccountId: CLOSED, closedAt: NOW })],
      {
        retrievePayout: jest.fn(async (id: string) => {
          if (id === CLOSED) throw new Error("account_invalid");
          return null;
        }),
      },
    );

    await expect(
      service.getPayout(USER, "po_whatever1"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("still returns the payout when another account could not be asked", async () => {
    const { service } = setup(
      [account(), account({ stripeAccountId: CLOSED, closedAt: NOW })],
      {
        retrievePayout: jest.fn(async (id: string) => {
          if (id === CLOSED) throw new Error("account_invalid");
          return payout("po_open_one1", 2);
        }),
      },
    );

    expect((await service.getPayout(USER, "po_open_one1")).payout.id).toBe(
      "po_open_one1",
    );
  });
});
