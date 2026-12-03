import type {
  FeeGroupRow,
  OrganizerPaymentRow,
  RefundRow,
} from "../revenue.repository";
import {
  createRevenueService,
  type RevenueServiceDeps,
} from "../revenue.service";

const NOW = new Date("2026-12-03T06:00:00.000Z");
const RANGE = { from: "2026-11-01", to: "2026-11-30" };
const ORG_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORG_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function setup(over: Partial<RevenueServiceDeps["repository"]> = {}) {
  const repository: RevenueServiceDeps["repository"] = {
    findFeeInForce: jest.fn().mockResolvedValue({ cents: 500 }),
    findScheduledFee: jest.fn().mockResolvedValue(null),
    listFeeGroups: jest.fn().mockResolvedValue([]),
    listPaymentDays: jest.fn().mockResolvedValue([]),
    listRefunds: jest.fn().mockResolvedValue([]),
    listOrganizerPayments: jest.fn().mockResolvedValue([]),
    ...over,
  };
  return {
    repository,
    service: createRevenueService({ repository, now: () => NOW }),
  };
}

const group = (over: Partial<FeeGroupRow> = {}): FeeGroupRow => ({
  feeSettingId: "11111111-1111-4111-8111-111111111111",
  feeCents: 500,
  effectiveFrom: new Date("2026-10-01T00:00:00.000Z"),
  count: 3,
  volumeCents: 31_500,
  ...over,
});

const refund = (over: Partial<RefundRow> = {}): RefundRow => ({
  amount: 4_000,
  itemAmount: 10_000,
  feeAmount: 500,
  organizerId: ORG_A,
  ...over,
});

const orgRow = (
  over: Partial<OrganizerPaymentRow> = {},
): OrganizerPaymentRow => ({
  organizerId: ORG_A,
  name: "Org A",
  owner: "Asha Patel",
  payments: 3,
  volumeCents: 31_500,
  feesCents: 1_500,
  ...over,
});

describe("revenueService.getOverview", () => {
  it("asks for the range as India days, from 00:00 on the first to 00:00 after the last", async () => {
    const { service, repository } = setup();

    await service.getOverview(RANGE);

    const start = new Date("2026-10-31T18:30:00.000Z");
    const end = new Date("2026-11-30T18:30:00.000Z");
    expect(repository.listFeeGroups).toHaveBeenCalledWith(start, end);
    expect(repository.listRefunds).toHaveBeenCalledWith(start, end);
  });

  it("adds up what our records count, and has nothing of Stripe's in the answer", async () => {
    const { service } = setup({
      listFeeGroups: jest.fn().mockResolvedValue([group()]),
    });

    const overview = await service.getOverview(RANGE);

    expect(overview.breakdown).toEqual({ paymentCount: 3, refundCount: 0 });
    expect(overview.volumeCents).toBe(31_500);
    expect(overview.fee).toEqual({ currentCents: 500, scheduled: null });
    expect(overview.feeChange).toBeNull();
    // Stripe's cost and the net are Stripe's to say: not here, not even as null.
    for (const stripes of [
      "stripeCostCents",
      "netCents",
      "feePerPaymentCents",
      "feesCollectedCents",
      "feesReturnedCents",
    ]) {
      expect(overview.breakdown).not.toHaveProperty(stripes);
    }
    expect(overview).not.toHaveProperty("transactionCount");
  });

  it("takes the fee off an organizer only when its own cancel gave it back, never for a buyer's own cancel", async () => {
    const { service } = setup({
      listFeeGroups: jest.fn().mockResolvedValue([group()]),
      listOrganizerPayments: jest
        .fn()
        .mockResolvedValue([orgRow({ feesCents: 1_500 })]),
      listRefunds: jest.fn().mockResolvedValue([
        // A buyer's own cancel: 4,000 of a 10,000 price, so no fee goes back.
        refund(),
        // An organizer's cancel: the whole 10,500 goes back, so the 500 fee goes back too.
        refund({ amount: 10_500 }),
      ]),
    });

    const { breakdown, topOrganizers } = await service.getOverview(RANGE);

    expect(breakdown.refundCount).toBe(2);
    // 1,500 collected minus the one 500 fee that went back.
    expect(topOrganizers[0]?.feesCents).toBe(1_000);
    expect(topOrganizers[0]?.refunds).toBe(2);
  });

  it("lists each fee's payments, oldest first, when the range spans a fee change", async () => {
    const { service } = setup({
      listFeeGroups: jest.fn().mockResolvedValue([
        group({
          feeCents: 5_000,
          effectiveFrom: new Date("2026-10-01T00:00:00.000Z"),
          count: 2,
          volumeCents: 50_000,
        }),
        group({
          feeCents: 500,
          effectiveFrom: new Date("2026-11-30T06:30:00.000Z"),
          count: 1,
          volumeCents: 10_500,
        }),
      ]),
    });

    const { feeChange, breakdown, volumeCents } =
      await service.getOverview(RANGE);

    expect(feeChange).toEqual([
      { label: "Before 30 Nov 2026", count: 2, feeCents: 5_000 },
      { label: "From 30 Nov 2026", count: 1, feeCents: 500 },
    ]);
    // The payments of both fees are counted, and so is their volume.
    expect(breakdown.paymentCount).toBe(3);
    expect(volumeCents).toBe(60_500);
  });

  it("labels three fees: the first by when the second began, the others by when they began", async () => {
    const { service } = setup({
      listFeeGroups: jest.fn().mockResolvedValue([
        group({
          feeCents: 5_000,
          effectiveFrom: new Date("2026-10-01T00:00:00.000Z"),
          count: 2,
          volumeCents: 50_000,
        }),
        group({
          feeCents: 500,
          effectiveFrom: new Date("2026-11-15T06:30:00.000Z"),
          count: 1,
          volumeCents: 10_500,
        }),
        group({
          feeCents: 800,
          effectiveFrom: new Date("2026-11-30T06:30:00.000Z"),
          count: 4,
          volumeCents: 40_000,
        }),
      ]),
    });

    const { feeChange, breakdown, volumeCents } =
      await service.getOverview(RANGE);

    expect(feeChange).toEqual([
      { label: "Before 15 Nov 2026", count: 2, feeCents: 5_000 },
      { label: "From 15 Nov 2026", count: 1, feeCents: 500 },
      { label: "From 30 Nov 2026", count: 4, feeCents: 800 },
    ]);
    expect(breakdown.paymentCount).toBe(7);
    expect(volumeCents).toBe(100_500);
  });

  it("shows a fee change that has been set but not started", async () => {
    const from = new Date("2027-01-01T00:00:00.000Z");
    const { service } = setup({
      findScheduledFee: jest.fn().mockResolvedValue({ cents: 700, from }),
    });

    const { fee } = await service.getOverview(RANGE);

    expect(fee.scheduled).toEqual({ cents: 700, from: from.toISOString() });
  });

  it("says the fee is zero when none was ever set, rather than failing", async () => {
    const { service } = setup({
      findFeeInForce: jest.fn().mockResolvedValue(null),
    });

    const { fee } = await service.getOverview(RANGE);

    expect(fee.currentCents).toBe(0);
  });

  it("groups the days for the chart, with a zero bar for every quiet day, and keeps the total", async () => {
    const { service } = setup({
      listFeeGroups: jest.fn().mockResolvedValue([group({ count: 2 })]),
      listPaymentDays: jest.fn().mockResolvedValue([
        { day: "2026-11-10", count: 1, feesCents: 500 },
        { day: "2026-11-12", count: 1, feesCents: 500 },
      ]),
    });

    const { days, groupBy } = await service.getOverview(RANGE);

    expect(groupBy).toBe("day");
    expect(days).toHaveLength(30);
    expect(days.find((d) => d.date === "2026-11-11")).toEqual({
      date: "2026-11-11",
      count: 0,
      feesCents: 0,
    });
    expect(days.reduce((sum, d) => sum + d.feesCents, 0)).toBe(1_000);
  });

  it("groups a long range by week, with the Monday of each week", async () => {
    const { service } = setup({
      listPaymentDays: jest
        .fn()
        .mockResolvedValue([{ day: "2026-10-07", count: 1, feesCents: 500 }]),
    });

    const { days, groupBy } = await service.getOverview({
      from: "2026-09-01",
      to: "2026-11-30",
    });

    expect(groupBy).toBe("week");
    expect(
      days.every((d) => new Date(`${d.date}T00:00:00Z`).getUTCDay() === 1),
    ).toBe(true);
    expect(days.find((d) => d.date === "2026-10-05")?.feesCents).toBe(500);
  });

  it("ranks organizers by the fees they leave after refunds, with their refunds, and no net", async () => {
    const { service } = setup({
      listOrganizerPayments: jest.fn().mockResolvedValue([
        orgRow({ organizerId: ORG_A, name: "Org A", feesCents: 1_500 }),
        orgRow({
          organizerId: ORG_B,
          name: "Org B",
          feesCents: 1_400,
          payments: 2,
        }),
      ]),
      listRefunds: jest.fn().mockResolvedValue([
        // Org A's organizer cancelled: its fee of 500 went back, so A has 1,000 left, below B.
        refund({ organizerId: ORG_A, amount: 10_500 }),
      ]),
    });

    const { topOrganizers } = await service.getOverview(RANGE);

    expect(topOrganizers.map((o) => [o.name, o.feesCents, o.refunds])).toEqual([
      ["Org B", 1_400, 0],
      ["Org A", 1_000, 1],
    ]);
    // The organizer's net is Stripe's to say and a ledger line names no organizer.
    expect(topOrganizers.every((o) => !("netCents" in o))).toBe(true);
  });

  it("lists at most three organizers, the ones with the most fees", async () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      orgRow({
        organizerId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        name: `Org ${i}`,
        feesCents: 100 + i,
      }),
    );
    const { service } = setup({
      listOrganizerPayments: jest.fn().mockResolvedValue(many),
    });

    const { topOrganizers } = await service.getOverview(RANGE);

    expect(topOrganizers.map((o) => o.name)).toEqual([
      "Org 13",
      "Org 12",
      "Org 11",
    ]);
  });

  it("returns zeros, quiet days and no organizers (not an error) for a range with nothing in it", async () => {
    const { service } = setup();

    const overview = await service.getOverview(RANGE);

    expect(overview.breakdown.paymentCount).toBe(0);
    expect(overview.volumeCents).toBe(0);
    expect(overview.topOrganizers).toEqual([]);
    expect(overview.days).toHaveLength(30);
  });
});
