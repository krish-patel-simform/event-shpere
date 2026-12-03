import {
  earningsLedgerLineSchema,
  earningsTransactionsMetaSchema,
  earningsTransactionsQuerySchema,
} from "../earnings-transactions.schemas";

describe("earningsTransactionsQuerySchema", () => {
  it("fills in every period, the newest page of ten, every type, no cursor", () => {
    const parsed = earningsTransactionsQuerySchema.parse({});
    expect(parsed).toMatchObject({
      period: "all_time",
      type: "all",
      pageSize: 10,
    });
    expect(parsed.after).toBeUndefined();
    expect(parsed.before).toBeUndefined();
  });

  it("reads numbers from the query string and accepts a ledger type and a cursor", () => {
    expect(
      earningsTransactionsQuerySchema.parse({
        period: "30_days",
        type: "payment_refund",
        pageSize: "25",
        after: "txn_1Payment01",
      }),
    ).toMatchObject({
      period: "30_days",
      type: "payment_refund",
      pageSize: 25,
      after: "txn_1Payment01",
    });
  });

  it.each([
    { type: "chargeback" },
    { type: "refund" },
    { period: "custom" },
    { pageSize: "30" },
    { after: "po_123456789" },
    { before: "not-a-cursor" },
    { after: "txn_1Payment01", before: "txn_1Refund002" },
  ])("refuses %j", (bad) => {
    expect(earningsTransactionsQuerySchema.safeParse(bad).success).toBe(false);
  });

  it("ignores a search, an event, an organizer or an account: Stripe's ledger cannot answer them", () => {
    const parsed = earningsTransactionsQuerySchema.parse({
      search: "asha",
      event: "x",
      organizerId: "y",
      account: "acct_z",
    });
    for (const key of ["search", "event", "organizerId", "account"]) {
      expect(parsed).not.toHaveProperty(key);
    }
  });
});

describe("response schemas", () => {
  const line = {
    id: "txn_1Payment01",
    type: "payment",
    amountCents: 1_000,
    platformFeeCents: 100,
    netCents: 900,
    status: "pending" as const,
    availableOn: "2026-12-04T00:00:00.000Z",
    createdAt: "2026-11-30T10:27:46.000Z",
  };

  it("accepts a payment, money out as a negative amount, and a type Stripe adds later", () => {
    expect(earningsLedgerLineSchema.safeParse(line).success).toBe(true);
    expect(
      earningsLedgerLineSchema.safeParse({
        ...line,
        type: "payout",
        amountCents: -900,
        platformFeeCents: 0,
        netCents: -900,
      }).success,
    ).toBe(true);
    expect(
      earningsLedgerLineSchema.safeParse({ ...line, type: "payout_failure" })
        .success,
    ).toBe(true);
  });

  it("refuses an id that is not a balance transaction, or a negative platform fee", () => {
    expect(
      earningsLedgerLineSchema.safeParse({ ...line, id: "py_1Payment01" })
        .success,
    ).toBe(false);
    expect(
      earningsLedgerLineSchema.safeParse({ ...line, platformFeeCents: -1 })
        .success,
    ).toBe(false);
  });

  it("does not let a Stripe account, source or description through to the browser", () => {
    const parsed = earningsLedgerLineSchema.parse({
      ...line,
      account: "acct_123",
      source: "py_123",
      description: "something",
    });
    for (const key of ["account", "source", "description"]) {
      expect(parsed).not.toHaveProperty(key);
    }
  });

  it("accepts the cursors of a page, null on an empty one, and says if a closed account is hidden", () => {
    const meta = {
      pageSize: 10,
      hasNext: true,
      hasPrevious: false,
      nextCursor: "txn_1Payment01",
      previousCursor: "txn_1Payment01",
      hasClosedAccounts: true,
    };
    expect(earningsTransactionsMetaSchema.safeParse(meta).success).toBe(true);
    expect(
      earningsTransactionsMetaSchema.safeParse({
        ...meta,
        hasNext: false,
        nextCursor: null,
        previousCursor: null,
      }).success,
    ).toBe(true);
    expect(
      earningsTransactionsMetaSchema.safeParse({ ...meta, nextCursor: "oops" })
        .success,
    ).toBe(false);
  });
});
