import { ForbiddenError } from "../../../../core/http/errors";
import type { RefundRow } from "../earnings.repository";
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

function setup(over: Partial<EarningsServiceDeps["repository"]> = {}) {
  const repository: EarningsServiceDeps["repository"] = {
    findOrganizerId: jest.fn().mockResolvedValue(ORGANIZER_ID),
    listSalesByDay: jest.fn().mockResolvedValue([]),
    listSalesByEvent: jest.fn().mockResolvedValue([]),
    listRefunds: jest.fn().mockResolvedValue([]),
    countTransactions: jest.fn().mockResolvedValue(0),
    ...over,
  };
  return {
    repository,
    service: createEarningsService({ repository, now: () => NOW }),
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
      countTransactions: jest.fn().mockResolvedValue(4),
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
    expect(overview.events).toEqual([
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
    expect(overview.transactionCount).toBe(4);
  });

  it("never takes the platform fee off the organizer when the organizer cancels", async () => {
    const { service } = setup({
      // The whole total went back: 10,500 = price 10,000 + fee 500. The organizer's loss is 10,000.
      listRefunds: jest.fn().mockResolvedValue([refund({ amount: 10_500 })]),
    });

    const overview = await service.getOverview(USER, { period: "7_days" });

    expect(overview.summary.refundedCents).toBe(10_000);
    expect(overview.events[0]?.refundedCents).toBe(10_000);
  });

  it("lists an event that only had refunds in the period, and orders events by net", async () => {
    const { service } = setup({
      listSalesByEvent: jest.fn().mockResolvedValue([
        {
          eventId: EVENT_A,
          title: "Event A",
          tickets: 1,
          seats: 0,
          salesCents: 5_000,
        },
      ]),
      listRefunds: jest
        .fn()
        .mockResolvedValue([
          refund({ eventId: EVENT_B, eventTitle: "Event B", amount: 2_000 }),
        ]),
    });

    const overview = await service.getOverview(USER, { period: "30_days" });

    expect(overview.events.map((e) => [e.title, e.netCents])).toEqual([
      ["Event A", 5_000],
      ["Event B", -2_000],
    ]);
    expect(overview.events[1]).toMatchObject({ tickets: 0, salesCents: 0 });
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
    expect(overview.events).toEqual([]);
    expect(overview.days).toHaveLength(7);
  });

  it("returns no days for all time when there is no data at all", async () => {
    const { service } = setup();

    const overview = await service.getOverview(USER, { period: "all_time" });

    expect(overview.days).toEqual([]);
  });
});
