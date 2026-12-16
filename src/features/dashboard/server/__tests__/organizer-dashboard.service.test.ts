import { ForbiddenError } from "../../../../core/http/errors";
import type { OrganizerTopEventRow } from "../organizer-dashboard.repository";
import {
  createOrganizerDashboardService,
  type OrganizerDashboardActor,
} from "../organizer-dashboard.service";

// Empty factories: the DB client and env are never loaded.
jest.mock("../organizer-dashboard.repository", () => ({
  organizerDashboardRepository: {},
}));
jest.mock("../../../organizer/server", () => ({ organizerService: {} }));

const ORGANIZER_PROFILE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const NOW = new Date("2026-12-14T10:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;

const organizer: OrganizerDashboardActor = {
  id: "44444444-4444-4444-8444-444444444444",
  role: "organizer",
  permissions: new Set(["ANALYTICS_VIEW_EVENT", "EVENT_MANAGE_OWN"]),
};
const admin: OrganizerDashboardActor = {
  id: "55555555-5555-4555-8555-555555555555",
  role: "admin",
  permissions: new Set(["ANALYTICS_VIEW_ALL", "EVENT_MANAGE_ALL"]),
};

const eventRow = (
  over: Partial<OrganizerTopEventRow> = {},
): OrganizerTopEventRow => ({
  id: "22222222-2222-4222-8222-222222222222",
  slug: "design-systems-day",
  title: "Design Systems Engineering Day",
  status: "published",
  startAt: new Date("2026-12-20T04:30:00Z"),
  endAt: new Date("2026-12-20T12:30:00Z"),
  timezone: "Asia/Kolkata",
  city: "Pune",
  ticketPrice: 150000,
  currency: "USD",
  capacity: 150,
  registered: 138,
  sessionCount: 9,
  ...over,
});

function setup() {
  const countEventsByStatus = jest
    .fn()
    .mockResolvedValue({ published: 2, draft: 1, completed: 1 });
  const countRegistrations = jest
    .fn()
    .mockResolvedValue({ total: 1284, thisWeek: 96 });
  const sumSeats = jest.fn().mockResolvedValue({ taken: 340, capacity: 500 });
  const countRegistrationsByDay = jest.fn().mockResolvedValue([]);
  const listTopEventsByRegistrations = jest
    .fn()
    .mockResolvedValue([eventRow()]);
  const sumTicketSalesByDay = jest.fn().mockResolvedValue([]);
  const countAttendanceByEvent = jest.fn().mockResolvedValue([]);
  const countVotersByPoll = jest.fn().mockResolvedValue([]);
  const assertVerifiedOrganizer = jest
    .fn()
    .mockResolvedValue(ORGANIZER_PROFILE_ID);
  const service = createOrganizerDashboardService({
    repository: {
      countEventsByStatus,
      countRegistrations,
      sumSeats,
      countRegistrationsByDay,
      listTopEventsByRegistrations,
      sumTicketSalesByDay,
      countAttendanceByEvent,
      countVotersByPoll,
    },
    organizerVerification: { assertVerifiedOrganizer },
    now: () => NOW,
  });
  return {
    service,
    countEventsByStatus,
    countRegistrations,
    sumSeats,
    countRegistrationsByDay,
    listTopEventsByRegistrations,
    sumTicketSalesByDay,
    countAttendanceByEvent,
    countVotersByPoll,
    assertVerifiedOrganizer,
  };
}

describe("who may read the organizer dashboard", () => {
  it.each([
    ["getKpis", (s: ReturnType<typeof setup>["service"]) => s.getKpis(admin)],
    [
      "getRegistrationsChart",
      (s: ReturnType<typeof setup>["service"]) =>
        s.getRegistrationsChart(admin),
    ],
    [
      "getTopEvents",
      (s: ReturnType<typeof setup>["service"]) => s.getTopEvents(admin),
    ],
  ])("%s refuses an admin (403) and reads nothing", async (_name, run) => {
    const ctx = setup();

    await expect(run(ctx.service)).rejects.toThrow(ForbiddenError);
    expect(ctx.assertVerifiedOrganizer).not.toHaveBeenCalled();
    expect(ctx.countEventsByStatus).not.toHaveBeenCalled();
    expect(ctx.countRegistrationsByDay).not.toHaveBeenCalled();
    expect(ctx.listTopEventsByRegistrations).not.toHaveBeenCalled();
  });

  it("an organizer who is not approved is refused (403) and nothing is read", async () => {
    const ctx = setup();
    ctx.assertVerifiedOrganizer.mockRejectedValue(
      new ForbiddenError(
        "Your organizer account is waiting for admin approval",
        "ORGANIZER_NOT_VERIFIED",
      ),
    );

    await expect(ctx.service.getKpis(organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(ctx.countEventsByStatus).not.toHaveBeenCalled();
  });

  it("a caller with no organizer profile id is refused, never allowed by default", async () => {
    const ctx = setup();
    ctx.assertVerifiedOrganizer.mockResolvedValue(null);

    await expect(ctx.service.getTopEvents(organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(ctx.listTopEventsByRegistrations).not.toHaveBeenCalled();
  });

  it("scopes every read to the organizer found from the login", async () => {
    const ctx = setup();

    await ctx.service.getKpis(organizer);
    await ctx.service.getRegistrationsChart(organizer);
    await ctx.service.getTopEvents(organizer);

    expect(ctx.assertVerifiedOrganizer).toHaveBeenCalledWith(organizer);
    expect(ctx.countEventsByStatus.mock.calls[0][0]).toBe(ORGANIZER_PROFILE_ID);
    expect(ctx.countRegistrations.mock.calls[0][0]).toBe(ORGANIZER_PROFILE_ID);
    expect(ctx.sumSeats.mock.calls[0][0]).toBe(ORGANIZER_PROFILE_ID);
    expect(ctx.countRegistrationsByDay.mock.calls[0][0]).toBe(
      ORGANIZER_PROFILE_ID,
    );
    expect(ctx.listTopEventsByRegistrations.mock.calls[0][0]).toBe(
      ORGANIZER_PROFILE_ID,
    );
  });
});

describe("organizerDashboardService.getKpis", () => {
  it("answers every KPI from the three counts", async () => {
    const { service } = setup();

    expect(await service.getKpis(organizer)).toEqual({
      publishedEvents: 2,
      draftEvents: 1,
      completedEvents: 1,
      registrations: 1284,
      registrationsThisWeek: 96,
      seatsFilledPct: 68,
    });
  });

  it("counts this week from seven days back", async () => {
    const { service, countRegistrations, countEventsByStatus, sumSeats } =
      setup();

    await service.getKpis(organizer);

    expect(countRegistrations).toHaveBeenCalledWith(
      ORGANIZER_PROFILE_ID,
      new Date(NOW.getTime() - 7 * DAY_MS),
    );
    expect(countEventsByStatus).toHaveBeenCalledWith(ORGANIZER_PROFILE_ID, NOW);
    expect(sumSeats).toHaveBeenCalledWith(ORGANIZER_PROFILE_ID, NOW);
  });

  it("sends all three count queries at once: none waits for another to answer", async () => {
    const { service, countEventsByStatus, countRegistrations, sumSeats } =
      setup();
    const never = new Promise<never>(() => undefined);
    countEventsByStatus.mockReturnValue(never);
    countRegistrations.mockReturnValue(never);
    sumSeats.mockReturnValue(never);

    void service.getKpis(organizer);
    // The organizer is looked up first (one awaited step), then the three go out together.
    await Promise.resolve();
    await Promise.resolve();

    expect(countEventsByStatus).toHaveBeenCalledTimes(1);
    expect(countRegistrations).toHaveBeenCalledTimes(1);
    expect(sumSeats).toHaveBeenCalledTimes(1);
  });

  it.each([
    [340, 500, 68],
    [0, 500, 0],
    [500, 500, 100],
    [2, 3, 67],
    [510, 500, 100],
  ])("seats taken %d of %d: %d %%", async (taken, capacity, pct) => {
    const { service, sumSeats } = setup();
    sumSeats.mockResolvedValue({ taken, capacity });

    expect((await service.getKpis(organizer)).seatsFilledPct).toBe(pct);
  });

  it("answers null seats filled when no event has a seat limit, not 0 %", async () => {
    const { service, sumSeats } = setup();
    sumSeats.mockResolvedValue({ taken: 0, capacity: 0 });

    expect((await service.getKpis(organizer)).seatsFilledPct).toBeNull();
  });

  it("fails as a whole when one count fails", async () => {
    const { service, sumSeats } = setup();
    sumSeats.mockRejectedValue(new Error("database down"));

    await expect(service.getKpis(organizer)).rejects.toThrow("database down");
  });
});

describe("organizerDashboardService.getRegistrationsChart", () => {
  it("answers the last 14 days oldest first, with zeros for the days with none", async () => {
    const { service, countRegistrationsByDay } = setup();
    countRegistrationsByDay.mockResolvedValue([
      { date: "2026-12-01", total: 5 },
      { date: "2026-12-14", total: 9 },
    ]);

    const { days } = await service.getRegistrationsChart(organizer);

    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ date: "2026-12-01", count: 5 });
    expect(days[1]).toEqual({ date: "2026-12-02", count: 0 });
    expect(days[13]).toEqual({ date: "2026-12-14", count: 9 });
  });

  it("reads one query that covers this period and the one before", async () => {
    const { service, countRegistrationsByDay } = setup();

    await service.getRegistrationsChart(organizer);

    // The chart starts on 1 Dec, so the period before starts 14 days earlier, on 17 Nov. Days are
    // IST days: 17 Nov starts at 18:30 UTC on 16 Nov.
    expect(countRegistrationsByDay).toHaveBeenCalledTimes(1);
    expect(countRegistrationsByDay).toHaveBeenCalledWith(
      ORGANIZER_PROFILE_ID,
      new Date("2026-11-16T18:30:00Z"),
    );
  });

  it.each([
    [
      [
        { date: "2026-12-10", total: 118 },
        { date: "2026-11-20", total: 100 },
      ],
      18,
    ],
    [
      [
        { date: "2026-12-10", total: 90 },
        { date: "2026-11-20", total: 100 },
      ],
      -10,
    ],
    [
      [
        { date: "2026-12-10", total: 100 },
        { date: "2026-11-30", total: 100 },
      ],
      0,
    ],
    [[{ date: "2026-12-10", total: 7 }], null],
    [[], null],
  ])("rows %j → change %s", async (rows, expected) => {
    const { service, countRegistrationsByDay } = setup();
    countRegistrationsByDay.mockResolvedValue(rows);

    expect((await service.getRegistrationsChart(organizer)).changePct).toBe(
      expected,
    );
  });

  it("does not count the days before the chart in the days it shows", async () => {
    const { service, countRegistrationsByDay } = setup();
    countRegistrationsByDay.mockResolvedValue([
      { date: "2026-11-30", total: 50 },
      { date: "2026-12-05", total: 4 },
    ]);

    const { days } = await service.getRegistrationsChart(organizer);

    expect(days.reduce((sum, day) => sum + day.count, 0)).toBe(4);
  });
});

describe("organizerDashboardService.getTopEvents", () => {
  it("asks for 5 events and keeps the order the repository gave", async () => {
    const { service, listTopEventsByRegistrations } = setup();
    listTopEventsByRegistrations.mockResolvedValue([
      eventRow({ id: "a", title: "Most", registered: 200 }),
      eventRow({ id: "b", title: "Next", registered: 10 }),
    ]);

    const items = await service.getTopEvents(organizer);

    expect(listTopEventsByRegistrations).toHaveBeenCalledWith(
      ORGANIZER_PROFILE_ID,
      5,
    );
    expect(items.map((item) => item.title)).toEqual(["Most", "Next"]);
  });

  it("maps a row field by field, dates as ISO strings", async () => {
    const { service } = setup();

    expect(await service.getTopEvents(organizer)).toEqual([
      {
        id: "22222222-2222-4222-8222-222222222222",
        slug: "design-systems-day",
        title: "Design Systems Engineering Day",
        status: "published",
        startAt: "2026-12-20T04:30:00.000Z",
        endAt: "2026-12-20T12:30:00.000Z",
        timezone: "Asia/Kolkata",
        city: "Pune",
        ticketPrice: 150000,
        currency: "USD",
        capacity: 150,
        registered: 138,
        sessionCount: 9,
      },
    ]);
  });

  it("shows a published event whose end has passed as completed", async () => {
    const { service, listTopEventsByRegistrations } = setup();
    listTopEventsByRegistrations.mockResolvedValue([
      eventRow({
        endAt: new Date("2026-12-10T12:30:00Z"),
        startAt: new Date("2026-12-10T04:30:00Z"),
      }),
    ]);

    const [item] = await service.getTopEvents(organizer);

    expect(item.status).toBe("completed");
  });

  it.each(["draft", "cancelled"] as const)(
    "keeps a %s event's own status, even when its date has passed",
    async (status) => {
      const { service, listTopEventsByRegistrations } = setup();
      listTopEventsByRegistrations.mockResolvedValue([
        eventRow({
          status,
          startAt: new Date("2026-12-01T04:30:00Z"),
          endAt: new Date("2026-12-01T12:30:00Z"),
        }),
      ]);

      const [item] = await service.getTopEvents(organizer);

      expect(item.status).toBe(status);
    },
  );

  it("keeps a null city and a null capacity (a draft with no venue, no limit)", async () => {
    const { service, listTopEventsByRegistrations } = setup();
    listTopEventsByRegistrations.mockResolvedValue([
      eventRow({ status: "draft", city: null, capacity: null, registered: 0 }),
    ]);

    const [item] = await service.getTopEvents(organizer);

    expect(item).toMatchObject({ city: null, capacity: null, registered: 0 });
  });

  it("answers an empty list when the organizer has no events", async () => {
    const { service, listTopEventsByRegistrations } = setup();
    listTopEventsByRegistrations.mockResolvedValue([]);

    expect(await service.getTopEvents(organizer)).toEqual([]);
  });
});

//* The analytics widgets. NOW is 14 Dec 2026, 15:30 IST, so the default range is 15 Nov to 14 Dec
// (30 days, today included): it starts at 00:00 IST on 15 Nov (18:30 UTC on the 14th) and ends
// before 00:00 IST on 15 Dec (18:30 UTC on the 14th).
const DEFAULT_FROM_AT = new Date("2026-11-14T18:30:00Z");
const DEFAULT_TO_AT = new Date("2026-12-14T18:30:00Z");

describe.each([
  ["getTicketSales"],
  ["getAttendance"],
  ["getPollParticipation"],
] as const)("organizerDashboardService.%s: who may ask", (method) => {
  it("refuses an admin (403) and reads nothing", async () => {
    const ctx = setup();

    await expect(ctx.service[method]({}, admin)).rejects.toThrow(
      ForbiddenError,
    );
    expect(ctx.assertVerifiedOrganizer).not.toHaveBeenCalled();
    expect(ctx.sumTicketSalesByDay).not.toHaveBeenCalled();
    expect(ctx.countAttendanceByEvent).not.toHaveBeenCalled();
    expect(ctx.countVotersByPoll).not.toHaveBeenCalled();
  });

  it("refuses an organizer who is not approved (403) and reads nothing", async () => {
    const ctx = setup();
    ctx.assertVerifiedOrganizer.mockRejectedValue(
      new ForbiddenError("waiting", "ORGANIZER_NOT_VERIFIED"),
    );

    await expect(ctx.service[method]({}, organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(ctx.sumTicketSalesByDay).not.toHaveBeenCalled();
    expect(ctx.countAttendanceByEvent).not.toHaveBeenCalled();
    expect(ctx.countVotersByPoll).not.toHaveBeenCalled();
  });

  it("reads only the organizer's own events: the profile id comes from the login", async () => {
    const ctx = setup();

    await ctx.service[method]({}, organizer);

    expect(ctx.assertVerifiedOrganizer).toHaveBeenCalledWith(organizer);
    const calls = [
      ctx.sumTicketSalesByDay,
      ctx.countAttendanceByEvent,
      ctx.countVotersByPoll,
    ].flatMap((fn) => fn.mock.calls);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(ORGANIZER_PROFILE_ID);
  });
});

describe("organizerDashboardService.getTicketSales", () => {
  it("reads the last 30 days (IST) when no range is asked for", async () => {
    const { service, sumTicketSalesByDay } = setup();

    const result = await service.getTicketSales({}, organizer);

    expect(sumTicketSalesByDay).toHaveBeenCalledWith(
      ORGANIZER_PROFILE_ID,
      DEFAULT_FROM_AT,
      DEFAULT_TO_AT,
    );
    expect(result.from).toBe("2026-11-15");
    expect(result.to).toBe("2026-12-14");
    expect(result.days).toHaveLength(30);
  });

  it("reads exactly the range that was asked for: its first IST midnight to the midnight after its last day", async () => {
    const { service, sumTicketSalesByDay } = setup();

    await service.getTicketSales(
      { from: "2026-12-01", to: "2026-12-03" },
      organizer,
    );

    expect(sumTicketSalesByDay).toHaveBeenCalledWith(
      ORGANIZER_PROFILE_ID,
      new Date("2026-11-30T18:30:00Z"),
      new Date("2026-12-03T18:30:00Z"),
    );
  });

  it("gives every day of the range, a day without a sale as zeros, and the totals", async () => {
    const { service, sumTicketSalesByDay } = setup();
    sumTicketSalesByDay.mockResolvedValue([
      { date: "2026-12-01", amountCents: 30000, tickets: 2 },
      { date: "2026-12-03", amountCents: 15000, tickets: 1 },
    ]);

    const result = await service.getTicketSales(
      { from: "2026-12-01", to: "2026-12-03" },
      organizer,
    );

    expect(result.days).toEqual([
      { date: "2026-12-01", amountCents: 30000, tickets: 2 },
      { date: "2026-12-02", amountCents: 0, tickets: 0 },
      { date: "2026-12-03", amountCents: 15000, tickets: 1 },
    ]);
    expect(result.totalCents).toBe(45000);
    expect(result.totalTickets).toBe(3);
  });

  it("is all zeros, never an error, for an organizer with no sales", async () => {
    const { service } = setup();

    const result = await service.getTicketSales(
      { from: "2026-12-01", to: "2026-12-02" },
      organizer,
    );

    expect(result.totalCents).toBe(0);
    expect(result.totalTickets).toBe(0);
    expect(result.days.every((day) => day.tickets === 0)).toBe(true);
  });
});

describe("organizerDashboardService.getAttendance", () => {
  const row = (
    over: Partial<{
      id: string;
      title: string;
      registered: number;
      attended: number;
    }>,
  ) => ({
    id: "22222222-2222-4222-8222-222222222222",
    title: "Design Systems Day",
    registered: 100,
    attended: 80,
    ...over,
  });

  it("asks for the events that started in the range and have begun, at most 8", async () => {
    const { service, countAttendanceByEvent } = setup();

    await service.getAttendance({}, organizer);

    expect(countAttendanceByEvent).toHaveBeenCalledWith(
      ORGANIZER_PROFILE_ID,
      DEFAULT_FROM_AT,
      DEFAULT_TO_AT,
      NOW,
      8,
    );
  });

  it("turns the newest-first rows around: the chart reads oldest to newest", async () => {
    const { service, countAttendanceByEvent } = setup();
    countAttendanceByEvent.mockResolvedValue([
      row({ title: "Newest" }),
      row({ title: "Oldest" }),
    ]);

    const result = await service.getAttendance({}, organizer);

    expect(result.events.map((event) => event.title)).toEqual([
      "Oldest",
      "Newest",
    ]);
  });

  it("never says more people came than registered", async () => {
    const { service, countAttendanceByEvent } = setup();
    countAttendanceByEvent.mockResolvedValue([
      row({ registered: 10, attended: 12 }),
    ]);

    const result = await service.getAttendance({}, organizer);

    expect(result.events[0].attended).toBe(10);
  });

  it("is an empty list when no event started in the range", async () => {
    const { service } = setup();

    expect((await service.getAttendance({}, organizer)).events).toEqual([]);
  });
});

describe("organizerDashboardService.getPollParticipation", () => {
  const poll = (n: number, voters: number) => ({
    id: `00000000-0000-4000-8000-00000000000${n}`,
    question: `Poll ${n}?`,
    voters,
  });

  it("reads the polls that opened in the default range", async () => {
    const { service, countVotersByPoll } = setup();

    await service.getPollParticipation({}, organizer);

    expect(countVotersByPoll).toHaveBeenCalledWith(
      ORGANIZER_PROFILE_ID,
      DEFAULT_FROM_AT,
      DEFAULT_TO_AT,
    );
  });

  it("gives each of up to 5 polls its own slice, with no 'Other polls' slice", async () => {
    const { service, countVotersByPoll } = setup();
    countVotersByPoll.mockResolvedValue([
      poll(1, 50),
      poll(2, 30),
      poll(3, 20),
    ]);

    const result = await service.getPollParticipation({}, organizer);

    expect(result.slices).toEqual([
      { label: "Poll 1?", voters: 50 },
      { label: "Poll 2?", voters: 30 },
      { label: "Poll 3?", voters: 20 },
    ]);
    expect(result.totalParticipations).toBe(100);
  });

  it("adds the polls after the fifth up as one 'Other polls' slice", async () => {
    const { service, countVotersByPoll } = setup();
    countVotersByPoll.mockResolvedValue([
      poll(1, 60),
      poll(2, 50),
      poll(3, 40),
      poll(4, 30),
      poll(5, 20),
      poll(6, 7),
      poll(7, 3),
    ]);

    const result = await service.getPollParticipation({}, organizer);

    expect(result.slices).toHaveLength(6);
    expect(result.slices[5]).toEqual({ label: "Other polls", voters: 10 });
    expect(result.totalParticipations).toBe(210);
  });

  it("has no slices and a total of 0 when nobody voted", async () => {
    const { service } = setup();

    const result = await service.getPollParticipation({}, organizer);

    expect(result.slices).toEqual([]);
    expect(result.totalParticipations).toBe(0);
  });
});
