import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../../../core/http/errors";
import { createPollService, type PollActor } from "../poll.service";
import type { PollWithOptions } from "../poll.repository";

// Empty factories: the DB client and env are never loaded.
jest.mock("../poll.repository", () => ({ pollRepository: {} }));
jest.mock("../../../organizer/server", () => ({ organizerService: {} }));
jest.mock("../../../notifications/server", () => ({}));
jest.mock("../poll-change-signal", () => ({ pollChangeSignal: {} }));

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";
const POLL_ID = "33333333-3333-4333-8333-333333333333";
const OPT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OPT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ORGANIZER_PROFILE = "44444444-4444-4444-8444-444444444444";

const ctx = {
  sessionId: SESSION_ID,
  sessionStatus: "scheduled" as const,
  // The session ended an hour before the service's "now" (12:00): polls may close until 13:00.
  sessionEndAt: new Date("2026-12-03T11:00:00Z"),
  eventId: EVENT_ID,
  organizerId: ORGANIZER_PROFILE,
  eventStatus: "published" as const,
};

const actor = (
  role: PollActor["role"],
  permissions: string[],
  id = "99999999-9999-4999-8999-999999999999",
): PollActor => ({ id, role, permissions: new Set(permissions) });

const attendee = actor("user", ["POLL_VIEW", "POLL_VOTE"]);
const speaker = actor("speaker", [
  "POLL_VIEW",
  "POLL_VOTE",
  "POLL_CREATE_ASSIGNED",
  "POLL_MANAGE_ASSIGNED",
]);
const organizer = actor("organizer", [
  "POLL_VIEW",
  "POLL_CREATE_EVENT",
  "POLL_MANAGE_EVENT",
]);
const admin = actor("admin", [
  "POLL_VIEW",
  "POLL_CREATE_ALL",
  "POLL_MANAGE_ALL",
]);

const poll = (over: Partial<PollWithOptions> = {}): PollWithOptions => ({
  id: POLL_ID,
  sessionId: SESSION_ID,
  createdBy: speaker.id,
  question: "Favourite?",
  type: "single_choice",
  status: "open",
  showResults: false,
  openedAt: new Date("2026-12-03T10:00:00Z"),
  closedAt: null,
  createdAt: new Date("2026-12-03T09:00:00Z"),
  updatedAt: new Date("2026-12-03T09:00:00Z"),
  options: [
    { id: OPT_A, pollId: POLL_ID, label: "A", sortOrder: 0 },
    { id: OPT_B, pollId: POLL_ID, label: "B", sortOrder: 1 },
  ],
  ...over,
});

function setup(current: PollWithOptions | null = poll()) {
  const repository = {
    findSessionContext: jest.fn().mockResolvedValue(ctx),
    isSpeakerOfSession: jest.fn().mockResolvedValue(true),
    hasActiveSessionRegistration: jest.fn().mockResolvedValue(true),
    findPollById: jest.fn().mockResolvedValue(current),
    listBySession: jest.fn().mockResolvedValue(current ? [current] : []),
    findSessionDetails: jest.fn().mockResolvedValue({
      event: {
        id: EVENT_ID,
        slug: "summit",
        title: "Summit",
        startAt: new Date("2026-12-03T04:00:00Z"),
        endAt: new Date("2026-12-05T12:00:00Z"),
        timezone: "Asia/Kolkata",
        venueName: "Hall Centre",
        venueCity: "Pune",
      },
      session: {
        id: SESSION_ID,
        title: "Scaling Next.js",
        startAt: new Date("2026-12-03T10:00:00Z"),
        endAt: new Date("2026-12-03T11:00:00Z"),
        hallName: "Main Hall",
        speakers: ["Ananya Rao"],
        roomSize: 40,
      },
    }),
    listMyPollEvents: jest.fn().mockResolvedValue({
      groups: [],
      totalEvents: 0,
      totalSessions: 0,
      totalPolls: 0,
    }),
    createDraft: jest
      .fn()
      .mockResolvedValue(poll({ status: "draft", openedAt: null })),
    updateDraft: jest.fn().mockResolvedValue(poll({ status: "draft" })),
    updateShowResults: jest.fn().mockResolvedValue(true),
    open: jest.fn().mockResolvedValue(true),
    close: jest.fn().mockResolvedValue(true),
    closeDue: jest.fn().mockResolvedValue([]),
    deleteDraft: jest.fn().mockResolvedValue(true),
    castVotes: jest.fn().mockResolvedValue("voted"),
    removeVotes: jest.fn().mockResolvedValue("removed"),
    findVotesOfUser: jest.fn().mockResolvedValue(new Map()),
    // Every asked poll comes back with one vote for option A, like the real method.
    tallyMany: jest.fn(async (pollIds: string[]) =>
      pollIds.length === 0
        ? new Map()
        : new Map(
            pollIds.map((id) => [
              id,
              { perOption: new Map([[OPT_A, 1]]), voters: 1 },
            ]),
          ),
    ),
  };
  const organizerVerification = {
    assertVerifiedOrganizer: jest.fn().mockResolvedValue(ORGANIZER_PROFILE),
  };
  const changeSignal = {
    bumpPoll: jest.fn().mockResolvedValue(undefined),
    bumpSession: jest.fn().mockResolvedValue(undefined),
  };
  // The seat holders' notifications when a poll opens (notifications feature).
  const notifications = {
    notifyMany: jest.fn().mockResolvedValue([]),
    dispatch: jest.fn().mockResolvedValue(undefined),
  };
  const service = createPollService({
    repository: repository as never,
    organizerVerification,
    changeSignal,
    notifications,
    now: () => new Date("2026-12-03T12:00:00Z"),
  });
  return {
    service,
    repository,
    organizerVerification,
    changeSignal,
    notifications,
  };
}

const createBody = {
  question: "Q?",
  type: "single_choice" as const,
  showResults: false,
  options: ["A", "B"],
};

describe("createPoll", () => {
  it("lets the speaker of the session create a draft", async () => {
    const { service, repository } = setup();
    await service.createPoll(SESSION_ID, createBody, speaker);
    expect(repository.isSpeakerOfSession).toHaveBeenCalledWith(
      SESSION_ID,
      speaker.id,
    );
    expect(repository.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({ createdBy: speaker.id, sessionId: SESSION_ID }),
    );
  });

  it("answers 404 for a speaker who does not present the session", async () => {
    const { service, repository } = setup();
    repository.isSpeakerOfSession.mockResolvedValue(false);
    await expect(
      service.createPoll(SESSION_ID, createBody, speaker),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repository.createDraft).not.toHaveBeenCalled();
  });

  it("lets the organizer of the event create, and 404s for another organizer's event", async () => {
    const { service, organizerVerification } = setup();
    await expect(
      service.createPoll(SESSION_ID, createBody, organizer),
    ).resolves.toBeDefined();

    organizerVerification.assertVerifiedOrganizer.mockResolvedValue("other");
    await expect(
      service.createPoll(SESSION_ID, createBody, organizer),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("lets an admin create on any session", async () => {
    const { service } = setup();
    await expect(
      service.createPoll(SESSION_ID, createBody, admin),
    ).resolves.toBeDefined();
  });

  it("refuses a plain attendee (403)", async () => {
    const { service } = setup();
    await expect(
      service.createPoll(SESSION_ID, createBody, attendee),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("refuses a cancelled session (409)", async () => {
    const { service, repository } = setup();
    repository.findSessionContext.mockResolvedValue({
      ...ctx,
      sessionStatus: "cancelled",
    });
    await expect(
      service.createPoll(SESSION_ID, createBody, admin),
    ).rejects.toMatchObject({ code: "SESSION_CANCELLED" });
  });

  it("answers 404 for an unknown session", async () => {
    const { service, repository } = setup();
    repository.findSessionContext.mockResolvedValue(null);
    await expect(
      service.createPoll(SESSION_ID, createBody, admin),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("getPoll: the event and session around the poll", () => {
  it("answers the poll for this caller with its event and session", async () => {
    const { service, repository } = setup();

    const dto = await service.getPoll(POLL_ID, attendee);

    expect(repository.findSessionDetails).toHaveBeenCalledWith(SESSION_ID);
    expect(dto).toMatchObject({
      id: POLL_ID,
      question: "Favourite?",
      myVote: [],
      event: {
        id: EVENT_ID,
        title: "Summit",
        timezone: "Asia/Kolkata",
        startAt: "2026-12-03T04:00:00.000Z",
        venue: { name: "Hall Centre", city: "Pune" },
      },
      session: {
        id: SESSION_ID,
        title: "Scaling Next.js",
        hallName: "Main Hall",
        speakers: ["Ananya Rao"],
        roomSize: 40,
        startAt: "2026-12-03T10:00:00.000Z",
      },
    });
  });

  it("has no venue for an online event, and no hall for an online session", async () => {
    const { service, repository } = setup();
    const details = await repository.findSessionDetails();
    repository.findSessionDetails.mockResolvedValue({
      event: { ...details.event, venueName: null, venueCity: null },
      session: {
        ...details.session,
        hallName: null,
        startAt: null,
        endAt: null,
      },
    });

    const dto = await service.getPoll(POLL_ID, attendee);

    expect(dto.event.venue).toBeNull();
    expect(dto.session).toMatchObject({
      hallName: null,
      startAt: null,
      endAt: null,
    });
  });

  it("answers 404 when the session cannot be read any more, like a vanished poll", async () => {
    const { service, repository } = setup();
    repository.findSessionDetails.mockResolvedValue(null);

    await expect(service.getPoll(POLL_ID, attendee)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("does not read the context for someone with no seat (403 first)", async () => {
    const { service, repository } = setup();
    repository.hasActiveSessionRegistration.mockResolvedValue(false);

    await expect(service.getPoll(POLL_ID, attendee)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repository.findSessionDetails).not.toHaveBeenCalled();
  });

  it("sends the poll's fields and only the context fields of the contract", async () => {
    const { service } = setup();

    const dto = await service.getPoll(POLL_ID, attendee);

    expect(Object.keys(dto.event).sort()).toEqual(
      ["endAt", "id", "slug", "startAt", "timezone", "title", "venue"].sort(),
    );
    expect(Object.keys(dto.session).sort()).toEqual(
      [
        "endAt",
        "hallName",
        "id",
        "roomSize",
        "speakers",
        "startAt",
        "title",
      ].sort(),
    );
  });
});

describe("listPolls / getPoll", () => {
  it("lets a registered attendee see the poll but no results while hidden", async () => {
    const { service } = setup();
    const [dto] = await service.listPolls(SESSION_ID, attendee);
    expect(dto.results).toBeNull();
  });

  it("shows results to an attendee when the poll shows them, and when it is closed", async () => {
    const shown = setup(poll({ showResults: true }));
    expect(
      (await shown.service.getPoll(POLL_ID, attendee)).results?.voters,
    ).toBe(1);

    const closed = setup(poll({ status: "closed", closedAt: new Date() }));
    expect(
      (await closed.service.getPoll(POLL_ID, attendee)).results,
    ).not.toBeNull();
  });

  it("refuses someone with no seat in the session (403 REGISTRATION_REQUIRED)", async () => {
    const { service, repository } = setup();
    repository.hasActiveSessionRegistration.mockResolvedValue(false);
    await expect(service.listPolls(SESSION_ID, attendee)).rejects.toMatchObject(
      {
        code: "REGISTRATION_REQUIRED",
      },
    );
  });

  it("checks the booking of this session, not the event registration", async () => {
    const { service, repository } = setup();
    await service.listPolls(SESSION_ID, attendee);
    expect(repository.hasActiveSessionRegistration).toHaveBeenCalledWith(
      SESSION_ID,
      attendee.id,
    );
  });

  it("hides a draft from an attendee (404) but shows it to the manager", async () => {
    const { service } = setup(poll({ status: "draft", openedAt: null }));
    await expect(service.getPoll(POLL_ID, attendee)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(service.getPoll(POLL_ID, speaker)).resolves.toBeDefined();
  });

  it("counts the votes of all visible polls in ONE call, and skips polls whose results are hidden", async () => {
    const OTHER_ID = "77777777-7777-4777-8777-777777777777";
    const HIDDEN_ID = "88888888-8888-4888-8888-888888888888";
    const closed = poll({
      id: OTHER_ID,
      status: "closed",
      closedAt: new Date(),
    });
    const shown = poll({ showResults: true });
    const hidden = poll({ id: HIDDEN_ID, showResults: false }); // open, results hidden
    const { service, repository } = setup();
    repository.listBySession.mockResolvedValue([shown, closed, hidden]);

    const dtos = await service.listPolls(SESSION_ID, attendee);

    expect(repository.tallyMany).toHaveBeenCalledTimes(1);
    expect(repository.tallyMany).toHaveBeenCalledWith([POLL_ID, OTHER_ID]);
    expect(dtos.map((dto) => dto.results !== null)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("asks the repository for drafts only when the caller manages the session", async () => {
    const { service, repository } = setup();
    await service.listPolls(SESSION_ID, attendee);
    expect(repository.listBySession).toHaveBeenLastCalledWith(
      SESSION_ID,
      false,
    );
    await service.listPolls(SESSION_ID, admin);
    expect(repository.listBySession).toHaveBeenLastCalledWith(SESSION_ID, true);
  });

  it("writes nothing when no open poll is due (this runs for every live stream)", async () => {
    const { service, repository } = setup(
      poll({ closedAt: new Date("2026-12-03T12:30:00Z") }), // planned, still ahead
    );

    await service.listPolls(SESSION_ID, attendee);

    expect(repository.closeDue).not.toHaveBeenCalled();
    expect(repository.listBySession).toHaveBeenCalledTimes(1);
  });

  it("closes the polls whose planned time has come, then lists them as closed", async () => {
    const planned = new Date("2026-12-03T11:50:00Z");
    const { service, repository, changeSignal } = setup(
      poll({ closedAt: planned }),
    );
    repository.listBySession
      .mockResolvedValueOnce([poll({ closedAt: planned })])
      .mockResolvedValue([poll({ status: "closed", closedAt: planned })]);
    repository.closeDue.mockResolvedValue([
      { id: POLL_ID, sessionId: SESSION_ID },
    ]);

    const [listed] = await service.listPolls(SESSION_ID, attendee);

    expect(repository.closeDue).toHaveBeenCalledWith(
      new Date("2026-12-03T12:00:00Z"),
      SESSION_ID,
    );
    expect(listed).toMatchObject({
      status: "closed",
      closedAt: "2026-12-03T11:50:00.000Z",
    });
    expect(changeSignal.bumpPoll).toHaveBeenCalledWith(POLL_ID);
  });

  it("shows an open poll's planned closing time as closedAt", async () => {
    const { service } = setup(
      poll({ closedAt: new Date("2026-12-03T12:30:00Z") }),
    );

    const [listed] = await service.listPolls(SESSION_ID, attendee);

    expect(listed).toMatchObject({
      status: "open",
      closedAt: "2026-12-03T12:30:00.000Z",
    });
  });
});

describe("listMyPolls", () => {
  const SECOND_POLL_ID = "55555555-5555-4555-8555-555555555555";
  const SECOND_SESSION_ID = "66666666-6666-4666-8666-666666666666";
  const query = {
    status: "open" as const,
    order: "newest" as const,
    page: 2,
    pageSize: 5,
  };
  const eventRow = {
    id: EVENT_ID,
    slug: "summit",
    title: "Summit",
    startAt: new Date("2026-12-03T04:00:00Z"),
    endAt: new Date("2026-12-05T12:00:00Z"),
    timezone: "Asia/Kolkata",
    venueName: "Hall Centre",
    venueCity: "Pune",
  };
  const sessionRow = (id: string, polls: PollWithOptions[]) => ({
    id,
    title: `Session ${id.slice(0, 2)}`,
    startAt: new Date("2026-12-03T10:00:00Z"),
    endAt: new Date("2026-12-03T11:00:00Z"),
    hallName: "Main Hall",
    speakers: ["Ananya Rao"],
    roomSize: 40,
    polls,
  });

  it("closes the polls that are due before it filters by status, for every session", async () => {
    const { service, repository } = setup();

    await service.listMyPolls(query, attendee);

    expect(repository.closeDue).toHaveBeenCalledWith(
      new Date("2026-12-03T12:00:00Z"),
      undefined,
    );
    expect(repository.closeDue.mock.invocationCallOrder[0]).toBeLessThan(
      repository.listMyPollEvents.mock.invocationCallOrder[0],
    );
  });

  it("turns the page into limit and offset, and asks for the caller's own polls", async () => {
    const { service, repository } = setup();

    await service.listMyPolls(query, attendee);

    expect(repository.listMyPollEvents).toHaveBeenCalledWith({
      userId: attendee.id,
      status: "open",
      order: "newest",
      limit: 5,
      offset: 5,
    });
  });

  it("answers event → sessions → polls, in the order the repository gave, with the paging meta", async () => {
    const { service, repository } = setup();
    const first = poll({ id: POLL_ID });
    const second = poll({
      id: SECOND_POLL_ID,
      sessionId: SECOND_SESSION_ID,
    });
    repository.listMyPollEvents.mockResolvedValue({
      groups: [
        {
          event: eventRow,
          sessions: [
            sessionRow(SESSION_ID, [first]),
            sessionRow(SECOND_SESSION_ID, [second]),
          ],
        },
      ],
      totalEvents: 11,
      totalSessions: 14,
      totalPolls: 20,
    });

    const { items, meta } = await service.listMyPolls(query, attendee);

    expect(meta).toEqual({
      page: 2,
      pageSize: 5,
      total: 11,
      totalSessions: 14,
      totalPolls: 20,
    });
    expect(items).toHaveLength(1);
    expect(items[0].event).toMatchObject({
      id: EVENT_ID,
      timezone: "Asia/Kolkata",
      venue: { name: "Hall Centre", city: "Pune" },
    });
    expect(items[0].sessions.map((session) => session.id)).toEqual([
      SESSION_ID,
      SECOND_SESSION_ID,
    ]);
    expect(items[0].sessions[0]).toMatchObject({
      hallName: "Main Hall",
      speakers: ["Ananya Rao"],
      roomSize: 40,
    });
    expect(items[0].sessions[1].polls.map((p) => p.id)).toEqual([
      SECOND_POLL_ID,
    ]);
  });

  it("includes the caller's own answer, and hides results while the poll hides them", async () => {
    const { service, repository } = setup();
    repository.listMyPollEvents.mockResolvedValue({
      groups: [
        { event: eventRow, sessions: [sessionRow(SESSION_ID, [poll()])] },
      ],
      totalEvents: 1,
      totalSessions: 1,
      totalPolls: 1,
    });
    repository.findVotesOfUser.mockResolvedValue(new Map([[POLL_ID, [OPT_A]]]));

    const { items } = await service.listMyPolls(query, attendee);

    const [dto] = items[0].sessions[0].polls;
    expect(dto.myVote).toEqual([OPT_A]);
    expect(dto.results).toBeNull();
    expect(repository.findVotesOfUser).toHaveBeenCalledWith(
      [POLL_ID],
      attendee.id,
    );
  });

  it("shows results of a closed poll, and of an open one that shows them", async () => {
    const { service, repository } = setup();
    const closed = poll({ status: "closed", closedAt: new Date() });
    repository.listMyPollEvents.mockResolvedValue({
      groups: [
        { event: eventRow, sessions: [sessionRow(SESSION_ID, [closed])] },
      ],
      totalEvents: 1,
      totalSessions: 1,
      totalPolls: 1,
    });

    const { items } = await service.listMyPolls(
      { ...query, status: "closed" },
      attendee,
    );

    expect(items[0].sessions[0].polls[0].results?.voters).toBe(1);
  });

  it("shapes a manager's list as an attendee's too: it is the list of what they can vote in", async () => {
    const { service, repository } = setup();
    repository.listMyPollEvents.mockResolvedValue({
      groups: [
        { event: eventRow, sessions: [sessionRow(SESSION_ID, [poll()])] },
      ],
      totalEvents: 1,
      totalSessions: 1,
      totalPolls: 1,
    });

    const { items } = await service.listMyPolls(query, speaker);

    expect(items[0].sessions[0].polls[0].results).toBeNull();
  });

  it("answers an empty page for someone with no seats, without counting any votes", async () => {
    const { service, repository } = setup();

    const { items, meta } = await service.listMyPolls(query, attendee);

    expect(items).toEqual([]);
    expect(meta.total).toBe(0);
    // Nothing to show means nothing to count.
    expect(repository.tallyMany).toHaveBeenCalledWith([]);
  });

  it("refuses a caller without POLL_VIEW (403) before touching the database", async () => {
    const { service, repository } = setup();

    await expect(
      service.listMyPolls(query, actor("user", [])),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repository.listMyPollEvents).not.toHaveBeenCalled();
  });
});

describe("updatePoll", () => {
  it("edits a draft", async () => {
    const { service, repository } = setup(
      poll({ status: "draft", openedAt: null }),
    );
    await service.updatePoll(POLL_ID, { question: "New?" }, speaker);
    expect(repository.updateDraft).toHaveBeenCalled();
  });

  it("lets an open poll change only showResults", async () => {
    const { service, repository } = setup();
    await service.updatePoll(POLL_ID, { showResults: true }, speaker);
    expect(repository.updateShowResults).toHaveBeenCalledWith(POLL_ID, true);
    await expect(
      service.updatePoll(POLL_ID, { question: "Changed?" }, speaker),
    ).rejects.toMatchObject({ code: "POLL_NOT_DRAFT" });
  });

  it("refuses a closed poll", async () => {
    const { service } = setup(poll({ status: "closed", closedAt: new Date() }));
    await expect(
      service.updatePoll(POLL_ID, { showResults: true }, speaker),
    ).rejects.toMatchObject({ code: "POLL_NOT_DRAFT" });
  });
});

describe("openPoll / closePoll / deletePoll", () => {
  const draft = () => poll({ status: "draft", openedAt: null });

  it("opens a draft and stamps the time, with no closing time when none is given", async () => {
    const { service, repository } = setup(draft());
    await service.openPoll(POLL_ID, {}, speaker);
    expect(repository.open).toHaveBeenCalledWith(
      POLL_ID,
      new Date("2026-12-03T12:00:00Z"),
      null,
      expect.any(Function),
    );
  });

  describe("the seat holders' notifications", () => {
    const HOLDERS = [
      "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
      "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
    ];
    const tx = { marker: "transaction" };

    /** The repository runs the hook inside its transaction, with the people who hold a seat. */
    function opening(
      repository: ReturnType<typeof setup>["repository"],
      seatHolderUserIds: string[] = HOLDERS,
    ) {
      repository.open.mockImplementation(
        async (
          _id: string,
          _at: Date,
          _closedAt: Date | null,
          onOpened?: (
            tx: unknown,
            result: { seatHolderUserIds: string[] },
          ) => Promise<void>,
        ) => {
          await onOpened?.(tx, { seatHolderUserIds });
          return true;
        },
      );
    }

    it("tells everyone who holds a seat in the session, in the opening's own transaction", async () => {
      const { service, repository, notifications } = setup(draft());
      opening(repository);

      await service.openPoll(POLL_ID, {}, speaker);

      expect(notifications.notifyMany).toHaveBeenCalledTimes(1);
      expect(notifications.notifyMany).toHaveBeenCalledWith(
        {
          userIds: HOLDERS,
          type: "poll_opened",
          title: "A new poll is open.",
          body: "Favourite?",
          eventId: EVENT_ID,
          sessionId: SESSION_ID,
          pollId: POLL_ID,
        },
        tx,
      );
    });

    it("shows only the start of a very long question", async () => {
      const { service, repository, notifications } = setup(
        poll({ status: "draft", openedAt: null, question: "Q".repeat(500) }),
      );
      opening(repository);

      await service.openPoll(POLL_ID, {}, speaker);

      expect(notifications.notifyMany.mock.calls[0][0].body).toHaveLength(200);
    });

    it("queues the jobs only AFTER the poll was opened and committed", async () => {
      const { service, repository, notifications } = setup(draft());
      const notices = [{ id: "n-1", channels: ["in_app", "push"] }];
      notifications.notifyMany.mockResolvedValue(notices);
      opening(repository);

      await service.openPoll(POLL_ID, {}, speaker);

      expect(notifications.dispatch).toHaveBeenCalledWith(notices);
      expect(repository.open.mock.invocationCallOrder[0]).toBeLessThan(
        notifications.dispatch.mock.invocationCallOrder[0],
      );
    });

    it("tells nobody, and queues nothing, when someone else opened it first (the 409)", async () => {
      const { service, repository, notifications } = setup(draft());
      repository.open.mockResolvedValue(false);

      await expect(
        service.openPoll(POLL_ID, {}, speaker),
      ).rejects.toMatchObject({ status: 409 });

      expect(notifications.notifyMany).not.toHaveBeenCalled();
      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("tells nobody about a poll that is not a draft", async () => {
      const { service, notifications } = setup(
        poll({ status: "open", openedAt: new Date("2026-12-03T11:00:00Z") }),
      );

      await expect(
        service.openPoll(POLL_ID, {}, speaker),
      ).rejects.toMatchObject({ status: 409 });

      expect(notifications.notifyMany).not.toHaveBeenCalled();
    });

    it("tells nobody when the opening is refused (a closing time in the past)", async () => {
      const { service, notifications } = setup(draft());

      await expect(
        service.openPoll(
          POLL_ID,
          { closedAt: "2026-12-03T11:00:00.000Z" },
          speaker,
        ),
      ).rejects.toMatchObject({ status: 400 });

      expect(notifications.notifyMany).not.toHaveBeenCalled();
      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("lets a failed notification roll the opening back, so a poll is never open without its messages", async () => {
      const { service, repository, notifications } = setup(draft());
      notifications.notifyMany.mockRejectedValue(new Error("database down"));
      repository.open.mockImplementation(
        async (
          _id: string,
          _at: Date,
          _closedAt: Date | null,
          onOpened?: (
            tx: unknown,
            result: { seatHolderUserIds: string[] },
          ) => Promise<void>,
        ) => {
          await onOpened?.(tx, { seatHolderUserIds: HOLDERS });
          return true;
        },
      );

      await expect(service.openPoll(POLL_ID, {}, speaker)).rejects.toThrow(
        "database down",
      );
      expect(notifications.dispatch).not.toHaveBeenCalled();
    });
  });

  it("opens a draft with a closing time after now", async () => {
    const { service, repository } = setup(draft());
    await service.openPoll(
      POLL_ID,
      { closedAt: "2026-12-03T12:10:00.000Z" },
      speaker,
    );
    expect(repository.open).toHaveBeenCalledWith(
      POLL_ID,
      new Date("2026-12-03T12:00:00Z"),
      new Date("2026-12-03T12:10:00.000Z"),
      expect.any(Function),
    );
  });

  it("counts 'closes in N minutes' from the server clock when it opens the poll", async () => {
    const { service, repository } = setup(draft());
    await service.openPoll(POLL_ID, { closesInMinutes: 5 }, speaker);
    expect(repository.open).toHaveBeenCalledWith(
      POLL_ID,
      new Date("2026-12-03T12:00:00Z"),
      new Date("2026-12-03T12:05:00Z"),
      expect.any(Function),
    );
  });

  it("accepts a closing time up to exactly 2 hours after the session ends", async () => {
    const { service, repository } = setup(draft());
    await service.openPoll(
      POLL_ID,
      { closedAt: "2026-12-03T13:00:00.000Z" },
      speaker,
    );
    expect(repository.open).toHaveBeenLastCalledWith(
      POLL_ID,
      new Date("2026-12-03T12:00:00Z"),
      new Date("2026-12-03T13:00:00Z"),
      expect.any(Function),
    );

    const preset = setup(draft());
    await preset.service.openPoll(POLL_ID, { closesInMinutes: 60 }, speaker);
    expect(preset.repository.open).toHaveBeenCalledTimes(1);
  });

  it("refuses a closing time later than 2 hours after the session ends (400) and opens nothing", async () => {
    for (const body of [
      { closedAt: "2026-12-03T13:00:01.000Z" }, // one second over
      { closedAt: "2099-01-01T00:00:00.000Z" }, // far away
      { closesInMinutes: 61 }, // a length that lands one minute over
    ]) {
      const { service, repository, changeSignal } = setup(draft());

      await expect(
        service.openPoll(POLL_ID, body, speaker),
      ).rejects.toBeInstanceOf(ValidationError);

      expect(repository.open).not.toHaveBeenCalled();
      expect(changeSignal.bumpPoll).not.toHaveBeenCalled();
    }
  });

  it("refuses a closing time that is now or in the past (400) and opens nothing", async () => {
    for (const closedAt of [
      "2026-12-03T12:00:00.000Z", // equal to now
      "2026-12-03T11:59:59.000Z", // a second ago
      "2026-12-01T09:00:00.000Z", // days ago
    ]) {
      const { service, repository, changeSignal } = setup(draft());

      await expect(
        service.openPoll(POLL_ID, { closedAt }, speaker),
      ).rejects.toBeInstanceOf(ValidationError);

      expect(repository.open).not.toHaveBeenCalled();
      expect(changeSignal.bumpPoll).not.toHaveBeenCalled();
    }
  });

  it("checks who may manage the poll before it looks at the closing time", async () => {
    const { service, repository } = setup(draft());
    repository.isSpeakerOfSession.mockResolvedValue(false);

    await expect(
      service.openPoll(
        POLL_ID,
        { closedAt: "2020-01-01T00:00:00.000Z" },
        speaker,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses to open a poll while the event is not published (409 EVENT_NOT_PUBLISHED)", async () => {
    const { service, repository } = setup(draft());
    repository.findSessionContext.mockResolvedValue({
      ...ctx,
      eventStatus: "draft",
    });

    await expect(service.openPoll(POLL_ID, {}, speaker)).rejects.toMatchObject({
      code: "EVENT_NOT_PUBLISHED",
    });
    expect(repository.open).not.toHaveBeenCalled();
  });

  it("refuses to open a poll while the session is not scheduled (409 SESSION_NOT_SCHEDULED)", async () => {
    const { service, repository } = setup(draft());
    repository.findSessionContext.mockResolvedValue({
      ...ctx,
      sessionStatus: "draft",
    });

    await expect(service.openPoll(POLL_ID, {}, speaker)).rejects.toMatchObject({
      code: "SESSION_NOT_SCHEDULED",
    });
    expect(repository.open).not.toHaveBeenCalled();
  });

  it("keeps its own answer for a cancelled session or event (SESSION_CANCELLED)", async () => {
    const session = setup(draft());
    session.repository.findSessionContext.mockResolvedValue({
      ...ctx,
      sessionStatus: "cancelled",
    });
    await expect(
      session.service.openPoll(POLL_ID, {}, speaker),
    ).rejects.toMatchObject({ code: "SESSION_CANCELLED" });

    const event = setup(draft());
    event.repository.findSessionContext.mockResolvedValue({
      ...ctx,
      eventStatus: "cancelled",
    });
    await expect(
      event.service.openPoll(POLL_ID, {}, speaker),
    ).rejects.toMatchObject({ code: "SESSION_CANCELLED" });
  });

  it("refuses to edit or delete a poll of a cancelled session or event (SESSION_CANCELLED)", async () => {
    for (const cancelled of [
      { sessionStatus: "cancelled" as const },
      { eventStatus: "cancelled" as const },
    ]) {
      const { service, repository } = setup(draft());
      repository.findSessionContext.mockResolvedValue({ ...ctx, ...cancelled });

      await expect(
        service.updatePoll(POLL_ID, { question: "New?" }, speaker),
      ).rejects.toMatchObject({ code: "SESSION_CANCELLED" });
      await expect(service.deletePoll(POLL_ID, speaker)).rejects.toMatchObject({
        code: "SESSION_CANCELLED",
      });
      expect(repository.updateDraft).not.toHaveBeenCalled();
      expect(repository.deleteDraft).not.toHaveBeenCalled();
    }
  });

  it("still lets a manager close an open poll of a cancelled session", async () => {
    const { service, repository } = setup();
    repository.findSessionContext.mockResolvedValue({
      ...ctx,
      sessionStatus: "cancelled",
    });
    await service.closePoll(POLL_ID, speaker);
    expect(repository.close).toHaveBeenCalled();
  });

  it("does not reveal a cancelled session to someone who does not manage it (404 first)", async () => {
    const { service, repository } = setup(draft());
    repository.findSessionContext.mockResolvedValue({
      ...ctx,
      sessionStatus: "cancelled",
    });
    repository.isSpeakerOfSession.mockResolvedValue(false);
    await expect(service.deletePoll(POLL_ID, speaker)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("still lets a draft poll be created and edited before the event is published", async () => {
    const { service, repository } = setup(draft());
    repository.findSessionContext.mockResolvedValue({
      ...ctx,
      eventStatus: "draft",
      sessionStatus: "draft",
    });

    await service.createPoll(SESSION_ID, createBody, speaker);

    expect(repository.createDraft).toHaveBeenCalled();
  });

  it("lets a session have several open polls: opening never looks at the others", async () => {
    const { service, repository } = setup(draft());

    await expect(service.openPoll(POLL_ID, {}, speaker)).resolves.toBeDefined();

    expect(repository.open).toHaveBeenCalledTimes(1);
    expect(repository.listBySession).not.toHaveBeenCalled();
  });

  it("does not open a poll twice", async () => {
    const { service } = setup();
    await expect(service.openPoll(POLL_ID, {}, speaker)).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it("closes an open poll, and refuses closing a draft", async () => {
    const open = setup();
    await open.service.closePoll(POLL_ID, speaker);
    expect(open.repository.close).toHaveBeenCalled();

    const notOpen = setup(draft());
    await expect(
      notOpen.service.closePoll(POLL_ID, speaker),
    ).rejects.toMatchObject({ code: "POLL_NOT_OPEN" });
  });

  it("closes by hand with the time of now, replacing a planned closing time that has not come", async () => {
    const planned = new Date("2026-12-03T12:30:00Z"); // after the service's "now"
    const { service, repository } = setup(poll({ closedAt: planned }));

    await service.closePoll(POLL_ID, speaker);

    expect(repository.closeDue).not.toHaveBeenCalled();
    expect(repository.close).toHaveBeenCalledWith(
      POLL_ID,
      new Date("2026-12-03T12:00:00Z"),
    );
  });

  it("answers 409 POLL_NOT_OPEN for a poll that is already closed, and writes nothing", async () => {
    const { service, repository, changeSignal } = setup(
      poll({ status: "closed", closedAt: new Date("2026-12-03T11:00:00Z") }),
    );

    await expect(service.closePoll(POLL_ID, speaker)).rejects.toMatchObject({
      code: "POLL_NOT_OPEN",
    });

    expect(repository.close).not.toHaveBeenCalled();
    expect(changeSignal.bumpPoll).not.toHaveBeenCalled();
  });

  it("closes a poll whose planned time has passed with that time, and a hand-close then answers 409", async () => {
    const planned = new Date("2026-12-03T11:45:00Z"); // before the service's "now"
    const overdue = poll({ closedAt: planned });
    const settled = poll({ status: "closed", closedAt: planned });
    const { service, repository, changeSignal } = setup(overdue);
    repository.findPollById
      .mockResolvedValueOnce(overdue) // first read: still "open" in the row
      .mockResolvedValue(settled); // after closeDue
    repository.closeDue.mockResolvedValue([
      { id: POLL_ID, sessionId: SESSION_ID },
    ]);

    await expect(service.closePoll(POLL_ID, speaker)).rejects.toMatchObject({
      code: "POLL_NOT_OPEN",
    });

    expect(repository.closeDue).toHaveBeenCalledWith(
      new Date("2026-12-03T12:00:00Z"),
      SESSION_ID,
    );
    // The planned time was kept, never overwritten with "now".
    expect(repository.close).not.toHaveBeenCalled();
    // The live stream is told the poll closed.
    expect(changeSignal.bumpPoll).toHaveBeenCalledWith(POLL_ID);
  });

  it("deletes only a draft", async () => {
    const d = setup(draft());
    await d.service.deletePoll(POLL_ID, speaker);
    expect(d.repository.deleteDraft).toHaveBeenCalledWith(POLL_ID);

    const o = setup();
    await expect(o.service.deletePoll(POLL_ID, speaker)).rejects.toMatchObject({
      code: "POLL_NOT_DRAFT",
    });
    expect(o.repository.deleteDraft).not.toHaveBeenCalled();
  });

  it("404s for an organizer of another event", async () => {
    const { service, organizerVerification } = setup(draft());
    organizerVerification.assertVerifiedOrganizer.mockResolvedValue("other");
    await expect(service.deletePoll(POLL_ID, organizer)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("castVote", () => {
  it("records a vote of a registered attendee", async () => {
    const { service, repository } = setup();
    await service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee);
    expect(repository.castVotes).toHaveBeenCalledWith({
      pollId: POLL_ID,
      userId: attendee.id,
      optionIds: [OPT_A],
      // The moment of the vote: the repository refuses it for a poll whose planned time has come.
      now: new Date("2026-12-03T12:00:00Z"),
    });
  });

  it("refuses a vote once the planned closing time has passed (409), and closes the poll", async () => {
    const planned = new Date("2026-12-03T11:59:00Z"); // a minute before the service's "now"
    const overdue = poll({ closedAt: planned });
    const { service, repository, changeSignal } = setup(overdue);
    repository.findPollById
      .mockResolvedValueOnce(overdue)
      .mockResolvedValue(poll({ status: "closed", closedAt: planned }));
    repository.closeDue.mockResolvedValue([
      { id: POLL_ID, sessionId: SESSION_ID },
    ]);

    await expect(
      service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee),
    ).rejects.toMatchObject({ code: "POLL_NOT_OPEN" });

    expect(repository.castVotes).not.toHaveBeenCalled();
    expect(changeSignal.bumpPoll).toHaveBeenCalledWith(POLL_ID);
  });

  it("closes nothing for a caller who may not see the poll (a due poll is settled only after the access check)", async () => {
    const due = poll({ closedAt: new Date("2026-12-03T11:59:00Z") });

    // No seat in the session: reading, voting and taking a vote back are all refused.
    const noSeat = setup(due);
    noSeat.repository.hasActiveSessionRegistration.mockResolvedValue(false);
    await expect(
      noSeat.service.getPoll(POLL_ID, attendee),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      noSeat.service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      noSeat.service.removeVote(POLL_ID, attendee),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(noSeat.repository.closeDue).not.toHaveBeenCalled();

    // Not a speaker of this session: managing it is refused.
    const notSpeaker = setup(due);
    notSpeaker.repository.isSpeakerOfSession.mockResolvedValue(false);
    await expect(
      notSpeaker.service.closePoll(POLL_ID, speaker),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(notSpeaker.repository.closeDue).not.toHaveBeenCalled();
    expect(notSpeaker.changeSignal.bumpPoll).not.toHaveBeenCalled();
  });

  it("closes a due poll for a caller who may see it", async () => {
    const planned = new Date("2026-12-03T11:59:00Z");
    const due = poll({ closedAt: planned });
    const { service, repository } = setup(due);
    repository.findPollById
      .mockResolvedValueOnce(due)
      .mockResolvedValue(poll({ status: "closed", closedAt: planned }));
    repository.closeDue.mockResolvedValue([
      { id: POLL_ID, sessionId: SESSION_ID },
    ]);

    const detail = await service.getPoll(POLL_ID, attendee);

    expect(repository.closeDue).toHaveBeenCalledTimes(1);
    expect(detail).toMatchObject({ status: "closed" });
  });

  it("answers 409 when the deadline passes between the check and the vote", async () => {
    // The row looked open to the service; the repository, under its lock, sees the time has come.
    const { service, repository } = setup(
      poll({ closedAt: new Date("2026-12-03T12:00:05Z") }),
    );
    repository.castVotes.mockResolvedValue("not_open");

    await expect(
      service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee),
    ).rejects.toMatchObject({ code: "POLL_NOT_OPEN" });
  });

  it("refuses a user with no seat in the session (403)", async () => {
    const { service, repository } = setup();
    repository.hasActiveSessionRegistration.mockResolvedValue(false);
    await expect(
      service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee),
    ).rejects.toMatchObject({ code: "REGISTRATION_REQUIRED" });
    expect(repository.castVotes).not.toHaveBeenCalled();
  });

  it("refuses without POLL_VOTE", async () => {
    const { service } = setup();
    await expect(
      service.castVote(POLL_ID, { optionIds: [OPT_A] }, organizer),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("refuses a closed poll (409) and hides a draft (404)", async () => {
    const closed = setup(poll({ status: "closed", closedAt: new Date() }));
    await expect(
      closed.service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee),
    ).rejects.toMatchObject({ code: "POLL_NOT_OPEN" });

    const draft = setup(poll({ status: "draft", openedAt: null }));
    await expect(
      draft.service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses an option of another poll and, for single choice, two options (400)", async () => {
    const { service } = setup();
    await expect(
      service.castVote(
        POLL_ID,
        { optionIds: ["cccccccc-cccc-4ccc-8ccc-cccccccccccc"] },
        attendee,
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.castVote(POLL_ID, { optionIds: [OPT_A, OPT_B] }, attendee),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("accepts several options in a multiple-choice poll", async () => {
    const { service, repository } = setup(poll({ type: "multiple_choice" }));
    await service.castVote(POLL_ID, { optionIds: [OPT_A, OPT_B] }, attendee);
    expect(repository.castVotes).toHaveBeenCalled();
  });

  it("answers 409 ALREADY_VOTED, from the repository or from the database constraint", async () => {
    const first = setup();
    first.repository.castVotes.mockResolvedValue("already_voted");
    await expect(
      first.service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee),
    ).rejects.toMatchObject({ code: "ALREADY_VOTED" });

    const race = setup();
    race.repository.castVotes.mockRejectedValue({
      code: "23505",
      constraint: "poll_votes_single_choice_unique",
    });
    await expect(
      race.service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee),
    ).rejects.toMatchObject({ code: "ALREADY_VOTED" });
  });
});

describe("removeVote", () => {
  it("takes the vote back while the poll is open", async () => {
    const { service, repository } = setup();
    await service.removeVote(POLL_ID, attendee);
    expect(repository.removeVotes).toHaveBeenCalledWith({
      pollId: POLL_ID,
      userId: attendee.id,
      now: new Date("2026-12-03T12:00:00Z"),
    });
  });

  it("answers 409 when the poll is closed or there is no vote", async () => {
    const closed = setup();
    closed.repository.removeVotes.mockResolvedValue("not_open");
    await expect(
      closed.service.removeVote(POLL_ID, attendee),
    ).rejects.toMatchObject({
      code: "POLL_NOT_OPEN",
    });

    const none = setup();
    none.repository.removeVotes.mockResolvedValue("no_vote");
    await expect(
      none.service.removeVote(POLL_ID, attendee),
    ).rejects.toMatchObject({
      code: "NO_VOTE",
    });
  });

  it("refuses a user with no seat in the session (403)", async () => {
    const { service, repository } = setup();
    repository.hasActiveSessionRegistration.mockResolvedValue(false);
    await expect(service.removeVote(POLL_ID, attendee)).rejects.toMatchObject({
      code: "REGISTRATION_REQUIRED",
    });
    expect(repository.removeVotes).not.toHaveBeenCalled();
  });
});

describe("change signal for the live stream", () => {
  const draft = () => poll({ status: "draft", openedAt: null });

  it("bumps the session counter when a poll is created", async () => {
    const { service, changeSignal } = setup();
    await service.createPoll(SESSION_ID, createBody, speaker);
    expect(changeSignal.bumpSession).toHaveBeenCalledWith(SESSION_ID);
  });

  it("bumps the poll counter when a draft is edited", async () => {
    const { service, changeSignal } = setup(draft());
    await service.updatePoll(POLL_ID, { question: "New?" }, speaker);
    expect(changeSignal.bumpPoll).toHaveBeenCalledWith(POLL_ID);
  });

  it("bumps both counters when a poll opens: it appears for attendees and its state changes", async () => {
    const { service, changeSignal } = setup(draft());
    await service.openPoll(POLL_ID, {}, speaker);
    expect(changeSignal.bumpSession).toHaveBeenCalledWith(SESSION_ID);
    expect(changeSignal.bumpPoll).toHaveBeenCalledWith(POLL_ID);
  });

  it("bumps the poll counter when a poll closes", async () => {
    const { service, changeSignal } = setup();
    await service.closePoll(POLL_ID, speaker);
    expect(changeSignal.bumpPoll).toHaveBeenCalledWith(POLL_ID);
  });

  it("bumps the session counter when a draft is deleted", async () => {
    const { service, changeSignal } = setup(draft());
    await service.deletePoll(POLL_ID, speaker);
    expect(changeSignal.bumpSession).toHaveBeenCalledWith(SESSION_ID);
  });

  it("bumps the poll counter when a vote is cast or taken back", async () => {
    const cast = setup();
    await cast.service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee);
    expect(cast.changeSignal.bumpPoll).toHaveBeenCalledWith(POLL_ID);

    const removed = setup();
    await removed.service.removeVote(POLL_ID, attendee);
    expect(removed.changeSignal.bumpPoll).toHaveBeenCalledWith(POLL_ID);
  });

  it("bumps nothing when the write did not happen", async () => {
    const already = setup();
    already.repository.castVotes.mockResolvedValue("already_voted");
    await expect(
      already.service.castVote(POLL_ID, { optionIds: [OPT_A] }, attendee),
    ).rejects.toMatchObject({ code: "ALREADY_VOTED" });

    const notOpen = setup(draft());
    notOpen.repository.open.mockResolvedValue(false);
    await expect(
      notOpen.service.openPoll(POLL_ID, {}, speaker),
    ).rejects.toMatchObject({ code: "POLL_NOT_DRAFT" });

    for (const { changeSignal } of [already, notOpen]) {
      expect(changeSignal.bumpPoll).not.toHaveBeenCalled();
      expect(changeSignal.bumpSession).not.toHaveBeenCalled();
    }
  });
});
