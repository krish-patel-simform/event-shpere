import { ForbiddenError } from "../../../../core/http/errors";
import type { ScheduleRow } from "../speaker-schedule.repository";
import {
  createSpeakerScheduleService,
  toScheduleItemDto,
  type SpeakerScheduleActor,
} from "../speaker-schedule.service";

// An empty factory: the DB client and env are never loaded.
jest.mock("../speaker-schedule.repository", () => ({
  speakerScheduleRepository: {},
}));

const SPEAKER_ID = "99999999-9999-4999-8999-999999999999";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";

const speaker: SpeakerScheduleActor = {
  id: SPEAKER_ID,
  permissions: new Set(["SPEAKER_MANAGE_OWN"]),
};
const attendee: SpeakerScheduleActor = {
  id: "11111111-1111-4111-8111-111111111111",
  permissions: new Set(["REGISTRATION_VIEW_OWN"]),
};

const row = (over: Partial<ScheduleRow> = {}): ScheduleRow => ({
  id: "33333333-3333-4333-8333-333333333333",
  title: "Scaling Next.js",
  type: "talk",
  mode: "in_person",
  status: "scheduled",
  startAt: new Date("2026-12-10T04:30:00Z"),
  endAt: new Date("2026-12-10T05:15:00Z"),
  hallName: "Hall B",
  hallCapacity: 100,
  booked: 95,
  isMine: true,
  eventId: EVENT_ID,
  eventSlug: "summit",
  eventTitle: "Summit 2026",
  eventTimezone: "Asia/Kolkata",
  eventStatus: "published",
  speakers: [
    { firstName: "Ananya", lastName: "Rao", isYou: true },
    { firstName: "Karan", lastName: "Iyer", isYou: false },
  ],
  ...over,
});

const NOW = new Date("2026-12-10T12:00:00Z");

function setup(rows: ScheduleRow[] = [row()]) {
  const repository = {
    listDays: jest.fn().mockResolvedValue([{ date: "2026-12-10", count: 1 }]),
    listDay: jest.fn().mockResolvedValue(rows),
  };
  const service = createSpeakerScheduleService({
    repository,
    now: () => NOW,
  });
  return { service, repository };
}

describe("speakerScheduleService.getDay", () => {
  it("asks for the IST day: midnight to the next midnight (UTC 18:30 the day before)", async () => {
    const { service, repository } = setup();

    await service.getDay({ date: "2026-12-10", scope: "mine" }, speaker);

    expect(repository.listDay).toHaveBeenCalledWith({
      userId: SPEAKER_ID,
      scope: "mine",
      from: new Date("2026-12-09T18:30:00Z"),
      to: new Date("2026-12-10T18:30:00Z"),
      now: NOW,
    });
  });

  it("takes the user from the login, and passes the scope on", async () => {
    const { service, repository } = setup();

    await service.getDay({ date: "2026-12-10", scope: "programme" }, speaker);

    expect(repository.listDay).toHaveBeenCalledWith(
      expect.objectContaining({ userId: SPEAKER_ID, scope: "programme" }),
    );
  });

  it("maps a row to the DTO: ISO times, seats, event and who presents (you marked)", async () => {
    const { service } = setup();

    const items = await service.getDay(
      { date: "2026-12-10", scope: "mine" },
      speaker,
    );

    expect(items).toEqual([
      {
        id: "33333333-3333-4333-8333-333333333333",
        title: "Scaling Next.js",
        type: "talk",
        mode: "in_person",
        status: "scheduled",
        startAt: "2026-12-10T04:30:00.000Z",
        endAt: "2026-12-10T05:15:00.000Z",
        hallName: "Hall B",
        isMine: true,
        speakers: [
          { name: "Ananya Rao", isYou: true },
          { name: "Karan Iyer", isYou: false },
        ],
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

  it("answers an empty list for a day with no sessions", async () => {
    const { service } = setup([]);

    await expect(
      service.getDay({ date: "2026-12-10", scope: "mine" }, speaker),
    ).resolves.toEqual([]);
  });

  it("keeps a cancelled session, so the speaker sees it was cancelled", async () => {
    const { service } = setup([row({ status: "cancelled" })]);

    const [item] = await service.getDay(
      { date: "2026-12-10", scope: "mine" },
      speaker,
    );

    expect(item.status).toBe("cancelled");
  });

  it("leaves out a row that has no time or is a draft (the query never returns one)", async () => {
    const { service } = setup([
      row({ startAt: null }),
      row({ endAt: null }),
      row({ status: "draft" }),
    ]);

    await expect(
      service.getDay({ date: "2026-12-10", scope: "mine" }, speaker),
    ).resolves.toEqual([]);
  });

  it("refuses someone who is not a speaker (403) before reading anything", async () => {
    const { service, repository } = setup();

    await expect(
      service.getDay({ date: "2026-12-10", scope: "mine" }, attendee),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repository.listDay).not.toHaveBeenCalled();
  });
});

describe("speakerScheduleService.listDays", () => {
  it("answers the days of the login's user in the scope", async () => {
    const { service, repository } = setup();

    const days = await service.listDays({ scope: "programme" }, speaker);

    expect(days).toEqual([{ date: "2026-12-10", count: 1 }]);
    expect(repository.listDays).toHaveBeenCalledWith({
      userId: SPEAKER_ID,
      scope: "programme",
    });
  });

  it("refuses someone who is not a speaker (403) before reading anything", async () => {
    const { service, repository } = setup();

    await expect(
      service.listDays({ scope: "mine" }, attendee),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repository.listDays).not.toHaveBeenCalled();
  });
});

describe("toScheduleItemDto", () => {
  it("shows an online session with no hall and no seat limit", () => {
    const dto = toScheduleItemDto(
      row({ mode: "online", hallName: null, hallCapacity: null }),
    );

    expect(dto?.hallName).toBeNull();
    expect(dto?.registrations.capacity).toBeNull();
  });

  it("trims a name with an empty last name", () => {
    const dto = toScheduleItemDto(
      row({ speakers: [{ firstName: "Ananya", lastName: "", isYou: true }] }),
    );

    expect(dto?.speakers).toEqual([{ name: "Ananya", isYou: true }]);
  });
});
