import { ForbiddenError } from "../../../../core/http/errors";
import type {
  OverviewEventRow,
  OverviewSessionRow,
} from "../poll-overview.repository";
import {
  createPollOverviewService,
  type PollOverviewActor,
} from "../poll-overview.service";

// Empty factories: the DB client and env are never loaded.
jest.mock("../poll-overview.repository", () => ({
  pollOverviewRepository: {},
}));
jest.mock("../poll.repository", () => ({ pollRepository: {} }));
jest.mock("../../../organizer/server", () => ({ organizerService: {} }));
jest.mock("../poll-change-signal", () => ({ pollChangeSignal: {} }));

const NOW = new Date("2026-12-03T05:00:00Z");
const ORGANIZER_PROFILE = "44444444-4444-4444-8444-444444444444";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const POLL_ID = "33333333-3333-4333-8333-333333333333";

const actor = (...permissions: string[]): PollOverviewActor => ({
  id: "99999999-9999-4999-8999-999999999999",
  role: "user",
  permissions: new Set(permissions),
});
const admin = actor("POLL_VIEW", "POLL_MANAGE_ALL", "POLL_CREATE_ALL");
const organizer = actor("POLL_VIEW", "POLL_MANAGE_EVENT");
const speaker = actor("POLL_VIEW", "POLL_MANAGE_ASSIGNED");
const plainUser = actor("POLL_VIEW", "POLL_VOTE");

const sessionRow = (
  over: Partial<OverviewSessionRow> = {},
): OverviewSessionRow => ({
  id: SESSION_ID,
  title: "Opening Keynote",
  startAt: new Date("2026-12-03T04:30:00Z"),
  endAt: new Date("2026-12-03T05:15:00Z"),
  hallName: "Hall B",
  speakers: ["Ananya Rao"],
  open: 1,
  closed: 2,
  draft: 0,
  votes: 300,
  voters: 120,
  roomSize: 200,
  openPoll: {
    id: POLL_ID,
    question: "Which rendering strategy?",
    votes: 120,
    openedAt: new Date("2026-12-03T04:42:00Z"),
  },
  ...over,
});

const eventRow = (over: Partial<OverviewEventRow> = {}): OverviewEventRow => ({
  id: EVENT_ID,
  title: "Summit 2026",
  startAt: new Date("2026-12-03T03:30:00Z"),
  endAt: new Date("2026-12-05T12:30:00Z"),
  timezone: "Asia/Kolkata",
  venueName: "Convention Centre",
  venueCity: "Pune",
  organizerId: ORGANIZER_PROFILE,
  organizerName: "Kinetic Events",
  sessions: [sessionRow()],
  ...over,
});

const counts = { all: 1, live: 1, upcoming: 0, closed: 1 };
const totals = {
  events: 1,
  eventsUsingPolls: 1,
  eventsWithOpenPoll: 1,
  organizers: 1,
  sessions: 1,
  sessionsWithPolls: 1,
  sessionsWithOpenPoll: 1,
  liveSessions: 1,
  polls: 3,
  openPolls: 1,
  votes: 300,
  averageReach: 60,
};
const eventOptions = [{ id: EVENT_ID, title: "Summit 2026" }];
const defaults = { status: "all" as const, page: 1, pageSize: 5 };

function setup(events: OverviewEventRow[] = [eventRow()]) {
  const repository = {
    listOverview: jest.fn().mockResolvedValue({
      events,
      total: events.length,
      counts,
      totals,
      eventOptions,
    }),
  };
  const pollRepository = { closeDue: jest.fn().mockResolvedValue([]) };
  const organizerVerification = {
    assertVerifiedOrganizer: jest.fn().mockResolvedValue(ORGANIZER_PROFILE),
  };
  const changeSignal = { bumpPoll: jest.fn().mockResolvedValue(undefined) };
  const service = createPollOverviewService({
    repository,
    pollRepository,
    organizerVerification,
    changeSignal,
    now: () => NOW,
  });
  return {
    service,
    repository,
    pollRepository,
    organizerVerification,
    changeSignal,
  };
}

describe("pollOverviewService.listOverview: who sees which sessions", () => {
  it("gives an admin every session", async () => {
    const { service, repository } = setup();

    await service.listOverview(defaults, admin);

    expect(repository.listOverview).toHaveBeenCalledWith(
      expect.objectContaining({ scope: { kind: "all" } }),
    );
  });

  it("gives an organizer the sessions of their own organizer profile, after checking their approval", async () => {
    const { service, repository, organizerVerification } = setup();

    await service.listOverview(defaults, organizer);

    expect(organizerVerification.assertVerifiedOrganizer).toHaveBeenCalledWith(
      organizer,
    );
    expect(repository.listOverview).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: { kind: "organizer", organizerId: ORGANIZER_PROFILE },
      }),
    );
  });

  it("refuses an organizer whose approval was taken back, and never reads", async () => {
    const { service, repository, organizerVerification } = setup();
    organizerVerification.assertVerifiedOrganizer.mockRejectedValue(
      new ForbiddenError(),
    );

    await expect(service.listOverview(defaults, organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(repository.listOverview).not.toHaveBeenCalled();
  });

  it("refuses someone with the organizer permission but no organizer profile", async () => {
    const { service, repository, organizerVerification } = setup();
    organizerVerification.assertVerifiedOrganizer.mockResolvedValue(null);

    await expect(service.listOverview(defaults, organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(repository.listOverview).not.toHaveBeenCalled();
  });

  it("gives a speaker the sessions they present, found by their own user id", async () => {
    const { service, repository, organizerVerification } = setup();

    await service.listOverview(defaults, speaker);

    expect(repository.listOverview).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: { kind: "speaker", userId: speaker.id },
      }),
    );
    expect(
      organizerVerification.assertVerifiedOrganizer,
    ).not.toHaveBeenCalled();
  });

  it("lets the widest permission win when someone holds several", async () => {
    const { service, repository } = setup();

    await service.listOverview(
      defaults,
      actor("POLL_MANAGE_ASSIGNED", "POLL_MANAGE_EVENT", "POLL_MANAGE_ALL"),
    );

    expect(repository.listOverview).toHaveBeenCalledWith(
      expect.objectContaining({ scope: { kind: "all" } }),
    );
  });

  it("refuses someone who manages no polls, and never reads", async () => {
    const { service, repository, pollRepository } = setup();

    await expect(service.listOverview(defaults, plainUser)).rejects.toThrow(
      ForbiddenError,
    );
    expect(repository.listOverview).not.toHaveBeenCalled();
    // Nobody who is refused causes a write.
    expect(pollRepository.closeDue).not.toHaveBeenCalled();
  });
});

describe("pollOverviewService.listOverview: the query", () => {
  it("reads the organizer filter for an admin only", async () => {
    const { service, repository } = setup();
    const query = { ...defaults, organizerId: ORGANIZER_PROFILE };

    await service.listOverview(query, admin);
    expect(repository.listOverview).toHaveBeenLastCalledWith(
      expect.objectContaining({ organizerId: ORGANIZER_PROFILE }),
    );

    await service.listOverview(query, organizer);
    expect(repository.listOverview).toHaveBeenLastCalledWith(
      expect.objectContaining({ organizerId: undefined }),
    );

    await service.listOverview(query, speaker);
    expect(repository.listOverview).toHaveBeenLastCalledWith(
      expect.objectContaining({ organizerId: undefined }),
    );
  });

  it("passes the status, the event, withPolls and the moment on, and turns the page into limit and offset", async () => {
    const { service, repository } = setup();

    await service.listOverview(
      {
        status: "closed",
        eventId: EVENT_ID,
        withPolls: true,
        page: 3,
        pageSize: 5,
      },
      organizer,
    );

    expect(repository.listOverview).toHaveBeenCalledWith({
      scope: { kind: "organizer", organizerId: ORGANIZER_PROFILE },
      at: NOW,
      status: "closed",
      eventId: EVENT_ID,
      organizerId: undefined,
      withPolls: true,
      limit: 5,
      offset: 10,
    });
  });

  it("closes the polls whose time has come before counting, and tells the live stream", async () => {
    const { service, pollRepository, changeSignal, repository } = setup();
    pollRepository.closeDue.mockResolvedValue([
      { id: POLL_ID, sessionId: SESSION_ID },
    ]);

    await service.listOverview(defaults, admin);

    expect(pollRepository.closeDue).toHaveBeenCalledWith(NOW);
    expect(changeSignal.bumpPoll).toHaveBeenCalledWith(POLL_ID);
    // It runs first: the counts are taken after the due polls are closed.
    expect(pollRepository.closeDue.mock.invocationCallOrder[0]).toBeLessThan(
      repository.listOverview.mock.invocationCallOrder[0],
    );
  });
});

describe("pollOverviewService.listOverview: the answer", () => {
  it("builds the event and session DTOs: ISO times, venue, organizer, counts, reach and the open poll", async () => {
    const { service } = setup();

    const { items, meta } = await service.listOverview(defaults, admin);

    expect(items).toEqual([
      {
        id: EVENT_ID,
        title: "Summit 2026",
        status: "live",
        startAt: "2026-12-03T03:30:00.000Z",
        endAt: "2026-12-05T12:30:00.000Z",
        timezone: "Asia/Kolkata",
        venue: { name: "Convention Centre", city: "Pune" },
        organizer: { id: ORGANIZER_PROFILE, name: "Kinetic Events" },
        sessions: [
          {
            id: SESSION_ID,
            title: "Opening Keynote",
            status: "live",
            startAt: "2026-12-03T04:30:00.000Z",
            endAt: "2026-12-03T05:15:00.000Z",
            hallName: "Hall B",
            speakers: ["Ananya Rao"],
            polls: { open: 1, closed: 2, draft: 0 },
            votes: 300,
            // 120 of the 200 people with a seat voted.
            reach: 60,
            roomSize: 200,
            openPoll: {
              id: POLL_ID,
              question: "Which rendering strategy?",
              votes: 120,
              openedAt: "2026-12-03T04:42:00.000Z",
            },
          },
        ],
      },
    ]);
    expect(meta).toEqual({
      page: 1,
      pageSize: 5,
      total: 1,
      counts,
      totals,
      events: eventOptions,
    });
  });

  it("works out upcoming and ended from the one moment the whole answer is measured at", async () => {
    const { service } = setup([
      eventRow({
        startAt: new Date("2026-12-10T03:30:00Z"),
        endAt: new Date("2026-12-11T12:30:00Z"),
        sessions: [
          sessionRow({
            startAt: new Date("2026-12-10T04:30:00Z"),
            endAt: new Date("2026-12-10T05:15:00Z"),
          }),
        ],
      }),
      eventRow({
        id: "55555555-5555-4555-8555-555555555555",
        startAt: new Date("2026-11-01T03:30:00Z"),
        endAt: new Date("2026-11-02T12:30:00Z"),
        sessions: [
          sessionRow({
            startAt: new Date("2026-11-01T04:30:00Z"),
            endAt: new Date("2026-11-01T05:15:00Z"),
          }),
        ],
      }),
    ]);

    const { items } = await service.listOverview(defaults, admin);

    expect(items.map((e) => e.status)).toEqual(["upcoming", "ended"]);
    expect(items.map((e) => e.sessions[0].status)).toEqual([
      "upcoming",
      "ended",
    ]);
  });

  it("has no reach with no votes or no seats, and caps it at 100", async () => {
    const { service } = setup([
      eventRow({
        sessions: [
          sessionRow({ id: "a1111111-1111-4111-8111-111111111111", voters: 0 }),
          sessionRow({
            id: "b1111111-1111-4111-8111-111111111111",
            roomSize: 0,
          }),
          sessionRow({
            id: "c1111111-1111-4111-8111-111111111111",
            voters: 250,
          }),
        ],
      }),
    ]);

    const { items } = await service.listOverview(defaults, admin);

    expect(items[0].sessions.map((s) => s.reach)).toEqual([null, null, 100]);
  });

  it("answers null for an event with no venue, a session with no hall and a session with no open poll", async () => {
    const { service } = setup([
      eventRow({
        venueName: null,
        venueCity: null,
        sessions: [sessionRow({ hallName: null, openPoll: null })],
      }),
    ]);

    const { items } = await service.listOverview(defaults, admin);

    expect(items[0].venue).toBeNull();
    expect(items[0].sessions[0]).toMatchObject({
      hallName: null,
      openPoll: null,
    });
  });
});
