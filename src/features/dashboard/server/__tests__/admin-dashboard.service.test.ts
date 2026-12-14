import { ForbiddenError } from "../../../../core/http/errors";
import type {
  PendingOrganizerRow,
  UpcomingEventRow,
} from "../admin-dashboard.repository";
import {
  createAdminDashboardService,
  type AdminDashboardActor,
} from "../admin-dashboard.service";

// An empty factory: the DB client and env are never loaded.
jest.mock("../admin-dashboard.repository", () => ({
  adminDashboardRepository: {},
}));

const admin: AdminDashboardActor = {
  id: "44444444-4444-4444-8444-444444444444",
  permissions: new Set([
    "ORGANIZER_MANAGE",
    "EVENT_MANAGE_ALL",
    "ANALYTICS_VIEW_ALL",
  ]),
};
const organizer: AdminDashboardActor = {
  id: "55555555-5555-4555-8555-555555555555",
  permissions: new Set(["EVENT_MANAGE_OWN", "SESSION_MANAGE"]),
};

const NOW = new Date("2026-12-14T10:00:00Z");

const pendingRow = (
  over: Partial<PendingOrganizerRow> = {},
): PendingOrganizerRow => ({
  id: "11111111-1111-4111-8111-111111111111",
  organizerFirstName: "Ananya",
  organizerLastName: "Rao",
  email: "ananya.rao@example.com",
  emailVerifiedAt: new Date("2026-10-20T09:30:00Z"),
  organizationName: "Acme Events Pvt Ltd",
  organizationWebsite: "https://acme-events.example.com",
  appliedAt: new Date("2026-10-20T09:15:00Z"),
  ...over,
});

const eventRow = (over: Partial<UpcomingEventRow> = {}): UpcomingEventRow => ({
  id: "22222222-2222-4222-8222-222222222222",
  slug: "design-systems-day",
  title: "Design Systems Engineering Day",
  status: "published",
  startAt: new Date("2026-12-20T04:30:00Z"),
  endAt: new Date("2026-12-20T12:30:00Z"),
  timezone: "Asia/Kolkata",
  venueName: "Hyatt Regency",
  venueCity: "Pune",
  organizerId: "33333333-3333-4333-8333-333333333333",
  organizerName: "Kinetic Events",
  capacity: 200,
  registered: 188,
  ...over,
});

function setup(
  opts: { pending?: PendingOrganizerRow[]; total?: number } & {
    events?: UpcomingEventRow[];
  } = {},
) {
  const pending = opts.pending ?? [pendingRow()];
  const listPendingOrganizers = jest
    .fn()
    .mockResolvedValue({ rows: pending, total: opts.total ?? pending.length });
  const listUpcomingEvents = jest
    .fn()
    .mockResolvedValue(opts.events ?? [eventRow()]);
  const countUsers = jest
    .fn()
    .mockResolvedValue({ total: 4812, newSince: 312, suspended: 6 });
  const countOrganizers = jest
    .fn()
    .mockResolvedValue({ approved: 37, pending: 5 });
  const countEvents = jest.fn().mockResolvedValue({ published: 52, draft: 14 });
  const countRegistrations = jest
    .fn()
    .mockResolvedValue({ current: 111, previous: 100 });
  // The 8 weeks before NOW (Monday 2026-12-14) start on 2026-10-26 and end on 2026-12-14.
  const countAttendeeSignupsByWeek = jest.fn().mockResolvedValue([
    { weekStart: "2026-10-26", total: 41 },
    { weekStart: "2026-12-14", total: 96 },
  ]);
  const countOrganizerApplicationsByWeek = jest
    .fn()
    .mockResolvedValue([{ weekStart: "2026-12-07", total: 3 }]);
  const countEventsByStatus = jest.fn().mockResolvedValue({
    published: 52,
    draft: 14,
    completed: 31,
    cancelled: 6,
  });
  const countAccountsByRole = jest.fn().mockResolvedValue([
    { role: "user", total: 4701 },
    { role: "speaker", total: 70 },
    { role: "organizer", total: 37 },
    { role: "admin", total: 4 },
  ]);
  const service = createAdminDashboardService({
    repository: {
      countUsers,
      countOrganizers,
      countEvents,
      countRegistrations,
      countAttendeeSignupsByWeek,
      countOrganizerApplicationsByWeek,
      countEventsByStatus,
      countAccountsByRole,
      listPendingOrganizers,
      listUpcomingEvents,
    },
    now: () => NOW,
  });
  return {
    service,
    listPendingOrganizers,
    listUpcomingEvents,
    countUsers,
    countOrganizers,
    countEvents,
    countRegistrations,
    countAttendeeSignupsByWeek,
    countOrganizerApplicationsByWeek,
    countEventsByStatus,
    countAccountsByRole,
  };
}

describe("adminDashboardService.getCharts", () => {
  it("answers 8 weeks oldest first, filling the weeks with no sign-up with zeros", async () => {
    const { service } = setup();

    const { weeklySignups } = await service.getCharts(admin);

    expect(weeklySignups.map((week) => week.weekStart)).toEqual([
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
    ]);
    expect(weeklySignups[0]).toEqual({
      weekStart: "2026-10-26",
      attendees: 41,
      organizerApplications: 0,
    });
    expect(weeklySignups[3]).toEqual({
      weekStart: "2026-11-16",
      attendees: 0,
      organizerApplications: 0,
    });
    expect(weeklySignups[6]).toEqual({
      weekStart: "2026-12-07",
      attendees: 0,
      organizerApplications: 3,
    });
    expect(weeklySignups[7].attendees).toBe(96);
  });

  it("asks for the sign-ups from the first Monday on, so the oldest bar is a whole week", async () => {
    const {
      service,
      countAttendeeSignupsByWeek,
      countOrganizerApplicationsByWeek,
    } = setup();

    await service.getCharts(admin);

    const since = new Date("2026-10-26T00:00:00Z");
    expect(countAttendeeSignupsByWeek).toHaveBeenCalledWith(since);
    expect(countOrganizerApplicationsByWeek).toHaveBeenCalledWith(since);
  });

  it("answers events by status as counted, and accounts by role", async () => {
    const { service } = setup();

    const charts = await service.getCharts(admin);

    expect(charts.eventsByStatus).toEqual({
      published: 52,
      draft: 14,
      completed: 31,
      cancelled: 6,
    });
    expect(charts.accountsByRole).toEqual({
      user: 4701,
      speaker: 70,
      organizer: 37,
      admin: 4,
    });
  });

  it("adds a zero for a role nobody holds", async () => {
    const { service, countAccountsByRole } = setup();
    countAccountsByRole.mockResolvedValue([
      { role: "user", total: 10 },
      { role: "admin", total: 1 },
    ]);

    const { accountsByRole } = await service.getCharts(admin);

    expect(accountsByRole).toEqual({
      user: 10,
      speaker: 0,
      organizer: 0,
      admin: 1,
    });
  });

  it("sends all four count queries at once: none waits for another to answer", async () => {
    const {
      service,
      countAttendeeSignupsByWeek,
      countOrganizerApplicationsByWeek,
      countEventsByStatus,
      countAccountsByRole,
    } = setup();
    const never = new Promise<never>(() => undefined);
    countAttendeeSignupsByWeek.mockReturnValue(never);
    countOrganizerApplicationsByWeek.mockReturnValue(never);
    countEventsByStatus.mockReturnValue(never);
    countAccountsByRole.mockReturnValue(never);

    void service.getCharts(admin);

    expect(countAttendeeSignupsByWeek).toHaveBeenCalledTimes(1);
    expect(countOrganizerApplicationsByWeek).toHaveBeenCalledTimes(1);
    expect(countEventsByStatus).toHaveBeenCalledTimes(1);
    expect(countAccountsByRole).toHaveBeenCalledTimes(1);
  });

  it("fails as a whole when one count fails", async () => {
    const { service, countEventsByStatus } = setup();
    countEventsByStatus.mockRejectedValue(new Error("database down"));

    await expect(service.getCharts(admin)).rejects.toThrow("database down");
  });

  it("refuses a caller without ANALYTICS_VIEW_ALL (403) and counts nothing", async () => {
    const { service, countAccountsByRole, countEventsByStatus } = setup();

    await expect(service.getCharts(organizer)).rejects.toThrow(ForbiddenError);
    expect(countAccountsByRole).not.toHaveBeenCalled();
    expect(countEventsByStatus).not.toHaveBeenCalled();
  });
});

const DAY_MS = 24 * 60 * 60 * 1000;

describe("adminDashboardService.getKpis", () => {
  it("answers every KPI from the four counts", async () => {
    const { service } = setup();

    const kpis = await service.getKpis({ periodDays: 30 }, admin);

    expect(kpis).toEqual({
      periodDays: 30,
      totalUsers: 4812,
      newUsers: 312,
      approvedOrganizers: 37,
      pendingOrganizers: 5,
      publishedEvents: 52,
      draftEvents: 14,
      registrations: 111,
      registrationsChangePct: 11,
      suspendedUsers: 6,
    });
  });

  it("sends all four count queries at once: none waits for another to answer", async () => {
    const {
      service,
      countUsers,
      countOrganizers,
      countEvents,
      countRegistrations,
    } = setup();
    // None of them answers: if the service awaited one after the other, only the first would
    // have been called by now.
    const never = new Promise<never>(() => undefined);
    countUsers.mockReturnValue(never);
    countOrganizers.mockReturnValue(never);
    countEvents.mockReturnValue(never);
    countRegistrations.mockReturnValue(never);

    void service.getKpis({ periodDays: 30 }, admin);

    expect(countUsers).toHaveBeenCalledTimes(1);
    expect(countOrganizers).toHaveBeenCalledTimes(1);
    expect(countEvents).toHaveBeenCalledTimes(1);
    expect(countRegistrations).toHaveBeenCalledTimes(1);
  });

  it("measures the period back from now, and the one before it right behind", async () => {
    const { service, countUsers, countEvents, countRegistrations } = setup();

    await service.getKpis({ periodDays: 7 }, admin);

    const periodStart = new Date(NOW.getTime() - 7 * DAY_MS);
    const previousStart = new Date(NOW.getTime() - 14 * DAY_MS);
    expect(countUsers).toHaveBeenCalledWith(periodStart);
    expect(countRegistrations).toHaveBeenCalledWith(periodStart, previousStart);
    expect(countEvents).toHaveBeenCalledWith(NOW);
  });

  it.each([
    [111, 100, 11],
    [90, 100, -10],
    [100, 100, 0],
    [2, 3, -33],
    [5, 0, null],
    [0, 0, null],
  ])(
    "registrations %d against %d before: change %s %%",
    async (current, previous, expected) => {
      const { service, countRegistrations } = setup();
      countRegistrations.mockResolvedValue({ current, previous });

      const kpis = await service.getKpis({ periodDays: 30 }, admin);

      expect(kpis.registrationsChangePct).toBe(expected);
    },
  );

  it("fails as a whole when one count fails, instead of answering with a missing card", async () => {
    const { service, countEvents } = setup();
    countEvents.mockRejectedValue(new Error("database down"));

    await expect(service.getKpis({ periodDays: 30 }, admin)).rejects.toThrow(
      "database down",
    );
  });

  it("refuses a caller without ANALYTICS_VIEW_ALL (403) and counts nothing", async () => {
    const { service, countUsers, countOrganizers } = setup();

    await expect(
      service.getKpis({ periodDays: 30 }, organizer),
    ).rejects.toThrow(ForbiddenError);
    expect(countUsers).not.toHaveBeenCalled();
    expect(countOrganizers).not.toHaveBeenCalled();
  });
});

describe("adminDashboardService.listPendingOrganizers", () => {
  it("asks the repository for at most 5 and answers the total of all who wait", async () => {
    const { service, listPendingOrganizers } = setup({ total: 12 });

    const result = await service.listPendingOrganizers(admin);

    expect(listPendingOrganizers).toHaveBeenCalledWith(5);
    expect(result.meta).toEqual({ page: 1, pageSize: 5, total: 12 });
    expect(result.items).toHaveLength(1);
  });

  it("maps a row field by field: dates as ISO strings and the email check as yes/no", async () => {
    const { service } = setup();

    const { items } = await service.listPendingOrganizers(admin);

    expect(items).toEqual([
      {
        id: "11111111-1111-4111-8111-111111111111",
        organizerFirstName: "Ananya",
        organizerLastName: "Rao",
        email: "ananya.rao@example.com",
        emailVerified: true,
        organizationName: "Acme Events Pvt Ltd",
        organizationWebsite: "https://acme-events.example.com",
        appliedAt: "2026-10-20T09:15:00.000Z",
      },
    ]);
  });

  it("marks an applicant who has not confirmed their email as not verified", async () => {
    const { service } = setup({
      pending: [pendingRow({ emailVerifiedAt: null })],
    });

    const { items } = await service.listPendingOrganizers(admin);

    expect(items[0].emailVerified).toBe(false);
  });

  it("answers an empty list and a zero total when nobody waits", async () => {
    const { service } = setup({ pending: [], total: 0 });

    const result = await service.listPendingOrganizers(admin);

    expect(result).toEqual({
      items: [],
      meta: { page: 1, pageSize: 5, total: 0 },
    });
  });

  it("never sends a field the DTO does not name", async () => {
    const { service } = setup({
      pending: [
        {
          ...pendingRow(),
          passwordHash: "secret",
        } as PendingOrganizerRow,
      ],
    });

    const { items } = await service.listPendingOrganizers(admin);

    expect(JSON.stringify(items)).not.toContain("secret");
    expect(items[0]).not.toHaveProperty("emailVerifiedAt");
  });

  it("refuses a caller without ORGANIZER_MANAGE (403) and reads nothing", async () => {
    const { service, listPendingOrganizers } = setup();

    await expect(service.listPendingOrganizers(organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(listPendingOrganizers).not.toHaveBeenCalled();
  });
});

describe("adminDashboardService.listUpcomingEvents", () => {
  it("asks for at most 5 events from now on", async () => {
    const { service, listUpcomingEvents } = setup();

    await service.listUpcomingEvents(admin);

    expect(listUpcomingEvents).toHaveBeenCalledWith(NOW, 5);
  });

  it("maps a row field by field with the venue, the organizer and the seats", async () => {
    const { service } = setup();

    const items = await service.listUpcomingEvents(admin);

    expect(items).toEqual([
      {
        id: "22222222-2222-4222-8222-222222222222",
        slug: "design-systems-day",
        title: "Design Systems Engineering Day",
        status: "published",
        startAt: "2026-12-20T04:30:00.000Z",
        endAt: "2026-12-20T12:30:00.000Z",
        timezone: "Asia/Kolkata",
        venue: { name: "Hyatt Regency", city: "Pune" },
        organizer: {
          id: "33333333-3333-4333-8333-333333333333",
          name: "Kinetic Events",
        },
        capacity: 200,
        registered: 188,
      },
    ]);
  });

  it("answers venue null for a draft with no venue, and keeps a null capacity", async () => {
    const { service } = setup({
      events: [
        eventRow({
          status: "draft",
          venueName: null,
          venueCity: null,
          capacity: null,
          registered: 0,
        }),
      ],
    });

    const [item] = await service.listUpcomingEvents(admin);

    expect(item).toMatchObject({
      status: "draft",
      venue: null,
      capacity: null,
      registered: 0,
    });
  });

  it("keeps the order the repository gave", async () => {
    const { service } = setup({
      events: [
        eventRow({ id: "a", title: "First" }),
        eventRow({ id: "b", title: "Second" }),
      ],
    });

    const items = await service.listUpcomingEvents(admin);

    expect(items.map((item) => item.title)).toEqual(["First", "Second"]);
  });

  it("refuses a caller without EVENT_MANAGE_ALL (403) and reads nothing", async () => {
    const { service, listUpcomingEvents } = setup();

    await expect(service.listUpcomingEvents(organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(listUpcomingEvents).not.toHaveBeenCalled();
  });
});
