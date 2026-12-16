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
