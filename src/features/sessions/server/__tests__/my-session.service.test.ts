import { ForbiddenError, NotFoundError } from "../../../../core/http/errors";
import type {
  MySessionDetailRow,
  MySessionRow,
} from "../my-session.repository";
import {
  createMySessionService,
  type MySessionActor,
} from "../my-session.service";

// An empty factory: the DB client and env are never loaded.
jest.mock("../my-session.repository", () => ({ mySessionRepository: {} }));

const SPEAKER_ID = "99999999-9999-4999-8999-999999999999";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";

const speaker: MySessionActor = {
  id: SPEAKER_ID,
  permissions: new Set(["SPEAKER_MANAGE_OWN"]),
};

const row = (over: Partial<MySessionRow> = {}): MySessionRow => ({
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
  ...over,
});

const detailRow = (over: Partial<MySessionDetailRow> = {}) => ({
  ...row(),
  onlineUrl: null,
  ...over,
});

const counts = { all: 3, scheduled: 1, draft: 1, cancelled: 0, past: 1 };
const events = [{ id: EVENT_ID, title: "Summit 2026" }];
const defaults = {
  status: "all" as const,
  sort: "date" as const,
  page: 1,
  pageSize: 10,
};

const NOW = new Date("2026-12-10T12:00:00Z");

function setup(rows: MySessionRow[] = [row()]) {
  const repository = {
    listForSpeaker: jest
      .fn()
      .mockResolvedValue({ rows, total: rows.length, counts, events }),
    findForSpeaker: jest.fn().mockResolvedValue(detailRow()),
    listSpeakers: jest.fn().mockResolvedValue([
      { firstName: "Ananya", lastName: "Rao", role: "speaker", isYou: true },
      { firstName: "Karan", lastName: "Iyer", role: "moderator", isYou: false },
    ]),
    countRegistrationsByDay: jest.fn().mockResolvedValue([]),
    countCheckIns: jest.fn().mockResolvedValue(0),
  };
  return {
    repository,
    service: createMySessionService({ repository, now: () => NOW }),
  };
}

describe("listMySessions", () => {
  it("lists the caller's own sessions: the repository is asked with the caller's user id", async () => {
    const { service, repository } = setup();

    await service.listMySessions(defaults, speaker);

    expect(repository.listForSpeaker).toHaveBeenCalledWith({
      userId: SPEAKER_ID,
      status: "all",
      search: undefined,
      eventId: undefined,
      type: undefined,
      sort: "date",
      limit: 10,
      offset: 0,
    });
  });

  it("turns page 3 of 10 into limit 10, offset 20", async () => {
    const { service, repository } = setup();

    await service.listMySessions({ ...defaults, page: 3 }, speaker);

    expect(repository.listForSpeaker).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 10, offset: 20 }),
    );
  });

  it("passes the tab, search, event, format and sort on", async () => {
    const { service, repository } = setup();

    await service.listMySessions(
      {
        ...defaults,
        status: "past",
        search: "next",
        eventId: EVENT_ID,
        type: "workshop",
        sort: "registrations",
      },
      speaker,
    );

    expect(repository.listForSpeaker).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "past",
        search: "next",
        eventId: EVENT_ID,
        type: "workshop",
        sort: "registrations",
      }),
    );
  });

  it("treats an empty search as no search", async () => {
    const { service, repository } = setup();

    await service.listMySessions({ ...defaults, search: "" }, speaker);

    expect(repository.listForSpeaker).toHaveBeenCalledWith(
      expect.objectContaining({ search: undefined }),
    );
  });

  it("answers each session with its times as ISO strings, seats and event", async () => {
    const { service } = setup();

    const { items } = await service.listMySessions(defaults, speaker);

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
      },
    ]);
  });

  it("keeps a draft's missing times as null, and an online session's missing hall", async () => {
    const { service } = setup([
      row({
        status: "draft",
        startAt: null,
        endAt: null,
        hallName: null,
        hallCapacity: null,
        booked: 0,
      }),
    ]);

    const { items } = await service.listMySessions(defaults, speaker);

    expect(items[0]).toMatchObject({
      startAt: null,
      endAt: null,
      hallName: null,
      registrations: { registered: 0, capacity: null },
    });
  });

  it("sends only the fields of the contract, never a raw column", async () => {
    const { service } = setup();

    const { items } = await service.listMySessions(defaults, speaker);

    expect(Object.keys(items[0]).sort()).toEqual(
      [
        "endAt",
        "event",
        "hallName",
        "id",
        "mode",
        "price",
        "registrations",
        "startAt",
        "status",
        "title",
        "type",
        "updatedAt",
      ].sort(),
    );
  });

  it("carries the paging meta with the tab counts and the events for the select", async () => {
    const { service } = setup();

    const { meta } = await service.listMySessions(
      { ...defaults, page: 2, pageSize: 5 },
      speaker,
    );

    expect(meta).toEqual({
      page: 2,
      pageSize: 5,
      total: 1,
      counts,
      events,
    });
  });

  it("refuses someone who is not a speaker (403) before touching the database", async () => {
    const { service, repository } = setup();

    await expect(
      service.listMySessions(defaults, {
        id: SPEAKER_ID,
        permissions: new Set(),
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repository.listForSpeaker).not.toHaveBeenCalled();
  });
});

describe("getMySession", () => {
  const SESSION_ID = "11111111-1111-4111-8111-111111111111";

  it("finds the session through the caller's own link, never by the id alone", async () => {
    const { service, repository } = setup();

    await service.getMySession(SESSION_ID, speaker);

    expect(repository.findForSpeaker).toHaveBeenCalledWith({
      userId: SPEAKER_ID,
      sessionId: SESSION_ID,
    });
    expect(repository.listSpeakers).toHaveBeenCalledWith({
      sessionId: SESSION_ID,
      userId: SPEAKER_ID,
    });
  });

  it("answers 404 for a session that is not theirs, and reads nothing else about it", async () => {
    const { service, repository } = setup();
    repository.findForSpeaker.mockResolvedValue(null);

    await expect(
      service.getMySession(SESSION_ID, speaker),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repository.listSpeakers).not.toHaveBeenCalled();
    expect(repository.countRegistrationsByDay).not.toHaveBeenCalled();
  });

  it("refuses someone who is not a speaker (403) before touching the database", async () => {
    const { service, repository } = setup();

    await expect(
      service.getMySession(SESSION_ID, {
        id: SPEAKER_ID,
        permissions: new Set(),
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repository.findForSpeaker).not.toHaveBeenCalled();
  });

  it("answers the list's fields plus the join link, names, roles and who is the caller", async () => {
    const { service, repository } = setup();
    repository.findForSpeaker.mockResolvedValue(
      detailRow({ onlineUrl: "https://meet.example.com/abc" }),
    );

    const dto = await service.getMySession(SESSION_ID, speaker);

    expect(dto).toMatchObject({
      id: SESSION_ID,
      title: "Scaling Next.js",
      startAt: "2026-12-10T09:00:00.000Z",
      registrations: { registered: 95, capacity: 100 },
      event: { slug: "summit", status: "published" },
      onlineUrl: "https://meet.example.com/abc",
      speakers: [
        { name: "Ananya Rao", role: "speaker", isYou: true },
        { name: "Karan Iyer", role: "moderator", isYou: false },
      ],
    });
  });

  it("charts the last 7 days in the event's zone, with zero for a day with no bookings", async () => {
    const { service, repository } = setup();
    // 12:00 UTC on 10 Dec is 17:30 on 10 Dec in India.
    repository.countRegistrationsByDay.mockResolvedValue([
      { day: "2026-12-10", count: 5 },
      { day: "2026-12-08", count: 2 },
    ]);

    const { registrationTrend } = await service.getMySession(
      SESSION_ID,
      speaker,
    );

    expect(registrationTrend).toEqual([
      { date: "2026-12-04", count: 0 },
      { date: "2026-12-05", count: 0 },
      { date: "2026-12-06", count: 0 },
      { date: "2026-12-07", count: 0 },
      { date: "2026-12-08", count: 2 },
      { date: "2026-12-09", count: 0 },
      { date: "2026-12-10", count: 5 },
    ]);
    expect(repository.countRegistrationsByDay).toHaveBeenCalledWith({
      sessionId: SESSION_ID,
      timezone: "Asia/Kolkata",
      since: new Date("2026-12-02T12:00:00Z"),
    });
  });

  it("counts check-ins only once the session is over", async () => {
    const upcoming = setup();
    // The default session ended this morning; this one is tomorrow.
    upcoming.repository.findForSpeaker.mockResolvedValue(
      detailRow({
        startAt: new Date("2026-12-11T09:00:00Z"),
        endAt: new Date("2026-12-11T09:45:00Z"),
      }),
    );
    expect(
      (await upcoming.service.getMySession(SESSION_ID, speaker)).attended,
    ).toBeNull();
    expect(upcoming.repository.countCheckIns).not.toHaveBeenCalled();

    const over = setup();
    over.repository.findForSpeaker.mockResolvedValue(
      detailRow({
        startAt: new Date("2026-12-09T09:00:00Z"),
        endAt: new Date("2026-12-09T09:45:00Z"),
      }),
    );
    over.repository.countCheckIns.mockResolvedValue(41);

    expect(
      (await over.service.getMySession(SESSION_ID, speaker)).attended,
    ).toBe(41);
  });

  it.each(["draft", "cancelled"] as const)(
    "has no chart and no bookings query for a %s session",
    async (status) => {
      const { service, repository } = setup();
      repository.findForSpeaker.mockResolvedValue(
        detailRow({
          status,
          startAt: status === "draft" ? null : row().startAt,
          endAt: status === "draft" ? null : row().endAt,
        }),
      );

      const dto = await service.getMySession(SESSION_ID, speaker);

      expect(dto.registrationTrend).toEqual([]);
      expect(dto.attended).toBeNull();
      expect(repository.countRegistrationsByDay).not.toHaveBeenCalled();
    },
  );

  it("sends only the fields of the contract", async () => {
    const { service } = setup();

    const dto = await service.getMySession(SESSION_ID, speaker);

    expect(Object.keys(dto).sort()).toEqual(
      [
        "attended",
        "endAt",
        "event",
        "hallName",
        "id",
        "mode",
        "onlineUrl",
        "price",
        "registrationTrend",
        "registrations",
        "speakers",
        "startAt",
        "status",
        "title",
        "type",
        "updatedAt",
      ].sort(),
    );
  });
});
