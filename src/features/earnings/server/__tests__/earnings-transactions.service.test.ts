import Stripe from "stripe";
import {
  ForbiddenError,
  ServiceUnavailableError,
  ValidationError,
} from "../../../../core/http/errors";
import type { EarningsTransactionsQuery } from "../../schemas/earnings-transactions.schemas";
import {
  createEarningsTransactionsService,
  toLedgerLineRow,
  type EarningsTransactionsServiceDeps,
} from "../earnings-transactions.service";
import type { LedgerLineView } from "../stripe-earnings.gateway";

const NOW = new Date("2026-12-03T06:00:00.000Z");
const ACTOR = { id: "11111111-1111-4111-8111-111111111111" };
const ORGANIZER_ID = "22222222-2222-4222-8222-222222222222";

const account = (stripeAccountId: string, closedAt: Date | null = null) => ({
  stripeAccountId,
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disconnectedAt: null,
  closedAt,
});

/** A ledger line created `minutesAgo` minutes before NOW. */
const line = (
  id: string,
  minutesAgo = 0,
  over: Partial<LedgerLineView> = {},
): LedgerLineView => ({
  id,
  type: "payment",
  amountCents: 1_000,
  feeCents: 100,
  netCents: 900,
  status: "available",
  availableOn: new Date(NOW.getTime() - minutesAgo * 60_000),
  createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  ...over,
});

function setup(
  over: {
    accounts?: ReturnType<typeof account>[];
    organizerId?: string | null;
    listLedgerPage?: jest.Mock;
  } = {},
) {
  const deps: EarningsTransactionsServiceDeps = {
    repository: {
      findOrganizerId: jest
        .fn()
        .mockResolvedValue(
          over.organizerId === undefined ? ORGANIZER_ID : over.organizerId,
        ),
      listPayoutAccounts: jest
        .fn()
        .mockResolvedValue(over.accounts ?? [account("acct_open0001")]),
    },
    gateway: {
      listLedgerPage:
        over.listLedgerPage ??
        jest.fn().mockResolvedValue({ lines: [], hasMore: false }),
    },
    now: () => NOW,
  };
  return { deps, service: createEarningsTransactionsService(deps) };
}

const query = (
  over: Partial<EarningsTransactionsQuery> = {},
): EarningsTransactionsQuery => ({
  period: "all_time",
  type: "all",
  pageSize: 10,
  ...over,
});

beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

describe("toLedgerLineRow", () => {
  it("gives the browser Stripe's fields in our names, and no source, description or account", () => {
    expect(toLedgerLineRow(line("txn_payment001", 5))).toEqual({
      id: "txn_payment001",
      type: "payment",
      amountCents: 1_000,
      platformFeeCents: 100,
      netCents: 900,
      status: "available",
      availableOn: new Date(NOW.getTime() - 5 * 60_000).toISOString(),
      createdAt: new Date(NOW.getTime() - 5 * 60_000).toISOString(),
    });
  });
});

describe("earningsTransactionsService.listTransactions", () => {
  it("asks Stripe for ONE page as the organizer's OWN account, from our records, with the page size and no cursor", async () => {
    const { service, deps } = setup();

    await service.listTransactions(ACTOR, query({ pageSize: 25 }));

    expect(deps.repository.findOrganizerId).toHaveBeenCalledWith(ACTOR.id);
    expect(deps.gateway.listLedgerPage).toHaveBeenCalledTimes(1);
    expect(deps.gateway.listLedgerPage).toHaveBeenCalledWith("acct_open0001", {
      from: undefined,
      type: undefined,
      limit: 25,
      startingAfter: undefined,
      endingBefore: undefined,
    });
  });

  it("turns a period into the moment it starts, and one type into Stripe's type filter", async () => {
    const { service, deps } = setup();

    await service.listTransactions(
      ACTOR,
      query({ period: "7_days", type: "payment_refund" }),
    );

    // 7 days = today and the 6 before it, from 00:00 India time.
    expect(deps.gateway.listLedgerPage).toHaveBeenCalledWith(
      "acct_open0001",
      expect.objectContaining({
        from: new Date("2026-11-26T18:30:00.000Z"),
        type: "payment_refund",
      }),
    );
  });

  it("reads the OPEN account, even when it is not the first, and says an earlier closed one exists", async () => {
    const { service, deps } = setup({
      accounts: [
        account("acct_open0001"),
        account("acct_closed01", new Date("2026-10-01T00:00:00.000Z")),
      ],
    });

    const { meta } = await service.listTransactions(ACTOR, query());

    expect(deps.gateway.listLedgerPage).toHaveBeenCalledWith(
      "acct_open0001",
      expect.anything(),
    );
    expect(meta.hasClosedAccounts).toBe(true);
  });

  it("reads the newest closed account when none is open", async () => {
    const { service, deps } = setup({
      accounts: [
        account("acct_closed02", new Date("2026-11-01T00:00:00.000Z")),
        account("acct_closed01", new Date("2026-10-01T00:00:00.000Z")),
      ],
    });

    const { meta } = await service.listTransactions(ACTOR, query());

    expect(deps.gateway.listLedgerPage).toHaveBeenCalledWith(
      "acct_closed02",
      expect.anything(),
    );
    expect(meta.hasClosedAccounts).toBe(true);
  });

  it("says no closed account is hidden when the organizer has only one account", async () => {
    const { service } = setup();
    expect((await service.listTransactions(ACTOR, query())).meta).toMatchObject(
      { hasClosedAccounts: false },
    );
  });

  it("answers an empty page, and never calls Stripe, for an organizer with no payout account", async () => {
    const { service, deps } = setup({ accounts: [] });

    const { items, meta } = await service.listTransactions(ACTOR, query());

    expect(items).toEqual([]);
    expect(meta).toMatchObject({
      hasNext: false,
      hasPrevious: false,
      nextCursor: null,
      previousCursor: null,
    });
    expect(deps.gateway.listLedgerPage).not.toHaveBeenCalled();
  });

  it("answers 403, and never calls Stripe, for a user with no organizer profile", async () => {
    const { service, deps } = setup({ organizerId: null });

    await expect(
      service.listTransactions(ACTOR, query()),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(deps.gateway.listLedgerPage).not.toHaveBeenCalled();
  });

  it("on the newest page has a next page when Stripe says there is more, and no previous one", async () => {
    const { service } = setup({
      listLedgerPage: jest.fn().mockResolvedValue({
        lines: [line("txn_a0000001", 1), line("txn_b0000002", 2)],
        hasMore: true,
      }),
    });

    const { items, meta } = await service.listTransactions(ACTOR, query());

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
      hasClosedAccounts: false,
    });
  });

  it("with `after` (the next page) has a previous page, and a next one only if Stripe says so", async () => {
    const { service, deps } = setup({
      listLedgerPage: jest.fn().mockResolvedValue({
        lines: [line("txn_c0000003", 3)],
        hasMore: false,
      }),
    });

    const { meta } = await service.listTransactions(
      ACTOR,
      query({ after: "txn_b0000002" }),
    );

    expect(deps.gateway.listLedgerPage).toHaveBeenCalledWith(
      "acct_open0001",
      expect.objectContaining({
        startingAfter: "txn_b0000002",
        endingBefore: undefined,
      }),
    );
    expect(meta.hasPrevious).toBe(true);
    expect(meta.hasNext).toBe(false);
  });

  it("with `before` (the previous page) always has a next page, the one we came from, and a previous one only if Stripe says so", async () => {
    const { service, deps } = setup({
      listLedgerPage: jest.fn().mockResolvedValue({
        lines: [line("txn_a0000001", 1), line("txn_b0000002", 2)],
        hasMore: false,
      }),
    });

    const { meta } = await service.listTransactions(
      ACTOR,
      query({ before: "txn_c0000003" }),
    );

    expect(deps.gateway.listLedgerPage).toHaveBeenCalledWith(
      "acct_open0001",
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
      ACTOR,
      query({ before: "txn_c0000003" }),
    );

    expect(meta.hasPrevious).toBe(true);
  });

  it("has no next or previous page after `before` when the page came back empty", async () => {
    // The cursor line is gone, or it was already the newest: nothing to go back to.
    const { service } = setup({
      listLedgerPage: jest
        .fn()
        .mockResolvedValue({ lines: [], hasMore: false }),
    });

    const { items, meta } = await service.listTransactions(
      ACTOR,
      query({ before: "txn_c0000003" }),
    );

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

    await expect(
      service.listTransactions(ACTOR, query()),
    ).rejects.toBeInstanceOf(ServiceUnavailableError);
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
      .listTransactions(ACTOR, query({ before: "txn_c0000003" }))
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toMatchObject({ status: 400, details: { field: "before" } });
    expect(console.error).not.toHaveBeenCalled();
  });
});
