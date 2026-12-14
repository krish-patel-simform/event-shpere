import { ForbiddenError } from "../../../../core/http/errors";
import type { AdminSessionRow } from "../admin-session.repository";
import {
  createAdminSessionService,
  type AdminSessionActor,
} from "../admin-session.service";

// An empty factory: the DB client and env are never loaded.
jest.mock("../admin-session.repository", () => ({
  adminSessionRepository: {},
}));
jest.mock("../my-session.repository", () => ({ mySessionRepository: {} }));

const EVENT_ID = "22222222-2222-4222-8222-222222222222";
const ORGANIZER_ID = "33333333-3333-4333-8333-333333333333";

const admin: AdminSessionActor = {
  id: "44444444-4444-4444-8444-444444444444",
  permissions: new Set(["EVENT_MANAGE_ALL"]),
};
const organizer: AdminSessionActor = {
  id: "55555555-5555-4555-8555-555555555555",
  permissions: new Set(["EVENT_MANAGE_OWN", "SESSION_MANAGE"]),
};

const row = (over: Partial<AdminSessionRow> = {}): AdminSessionRow => ({
  id: "11111111-1111-4111-8111-111111111111",
  title: "Scaling Next.js",
  type: "talk",
  mode: "in_person",
  status: "scheduled",
  startAt: new Date("2026-12-10T09:00:00Z"),
  endAt: new Date("2026-12-10T09:45:00Z"),
  updatedAt: new Date("2026-12-01T08:00:00Z"),
  price: 0,
  hallName: "Hall B",
  hallCapacity: 100,
  booked: 95,
  eventId: EVENT_ID,
  eventSlug: "summit",
  eventTitle: "Summit 2026",
  eventTimezone: "Asia/Kolkata",
  eventStatus: "published",
  organizerId: ORGANIZER_ID,
  organizerName: "Kinetic Events",
  ...over,
});

const counts = { all: 3, scheduled: 1, draft: 1, cancelled: 0, past: 1 };
const defaults = { status: "all" as const, page: 1, pageSize: 10 };

function setup(rows: AdminSessionRow[] = [row()]) {
  const listAll = jest.fn().mockResolvedValue({
    rows,
    total: rows.length,
    counts,
  });
  const service = createAdminSessionService({ repository: { listAll } });
  return { service, listAll };
}

describe("adminSessionService.listSessions", () => {
  it("turns a row into a DTO: ISO dates, seats, the event and the organizer", async () => {
    const { service } = setup();

    const { items, meta } = await service.listSessions(defaults, admin);

    expect(items).toEqual([
      {
        id: "11111111-1111-4111-8111-111111111111",
        title: "Scaling Next.js",
        type: "talk",
        mode: "in_person",
        status: "scheduled",
        startAt: "2026-12-10T09:00:00.000Z",
        endAt: "2026-12-10T09:45:00.000Z",
        updatedAt: "2026-12-01T08:00:00.000Z",
        price: 0,
        hallName: "Hall B",
        registrations: { registered: 95, capacity: 100 },
        event: {
          id: EVENT_ID,
          slug: "summit",
          title: "Summit 2026",
          timezone: "Asia/Kolkata",
          status: "published",
        },
        organizer: { id: ORGANIZER_ID, name: "Kinetic Events" },
      },
    ]);
    expect(meta).toEqual({
      page: 1,
      pageSize: 10,
      total: 1,
      counts,
    });
  });

  it("keeps a draft's missing slot and hall as nulls", async () => {
    const { service } = setup([
      row({ status: "draft", startAt: null, endAt: null, hallName: null }),
    ]);

    const { items } = await service.listSessions(defaults, admin);

    expect(items[0]).toMatchObject({
      status: "draft",
      startAt: null,
      endAt: null,
      hallName: null,
    });
  });

  it("passes every filter on, and turns the page into limit and offset", async () => {
    const { service, listAll } = setup();

    await service.listSessions(
      {
        status: "past",
        search: "next",
        eventId: EVENT_ID,
        organizerId: ORGANIZER_ID,
        mode: "online",
        type: "workshop",
        page: 3,
        pageSize: 20,
      },
      admin,
    );

    expect(listAll).toHaveBeenCalledWith({
      status: "past",
      search: "next",
      eventId: EVENT_ID,
      organizerId: ORGANIZER_ID,
      mode: "online",
      type: "workshop",
      limit: 20,
      offset: 40,
    });
  });

  it("treats an empty search as no search", async () => {
    const { service, listAll } = setup();

    await service.listSessions({ ...defaults, search: "" }, admin);

    expect(listAll).toHaveBeenCalledWith(
      expect.objectContaining({ search: undefined, limit: 10, offset: 0 }),
    );
  });

  it("refuses anyone without EVENT_MANAGE_ALL (an organizer included) and never reads", async () => {
    const { service, listAll } = setup();

    await expect(service.listSessions(defaults, organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(listAll).not.toHaveBeenCalled();
  });
});
