import { ForbiddenError } from "../../../../core/http/errors";
import type { SessionWithoutPollRow } from "../speaker-dashboard.repository";
import {
  createSpeakerDashboardService,
  type SpeakerDashboardActor,
} from "../speaker-dashboard.service";

// Empty factories: the DB client, the CMS client and env are never loaded.
jest.mock("../speaker-dashboard.repository", () => ({
  speakerDashboardRepository: {},
}));
jest.mock("../../../speakers/server", () => ({ speakerService: {} }));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const NOW = new Date("2026-12-14T10:00:00Z");

const speaker: SpeakerDashboardActor = {
  id: "33333333-3333-4333-8333-333333333333",
  permissions: new Set(["SPEAKER_MANAGE_OWN", "POLL_MANAGE_ASSIGNED"]),
};
const organizer: SpeakerDashboardActor = {
  id: "44444444-4444-4444-8444-444444444444",
  permissions: new Set(["ANALYTICS_VIEW_EVENT", "EVENT_MANAGE_OWN"]),
};
const admin: SpeakerDashboardActor = {
  id: "55555555-5555-4555-8555-555555555555",
  permissions: new Set(["ANALYTICS_VIEW_ALL", "EVENT_MANAGE_ALL"]),
};

const pollRow = (
  over: Partial<SessionWithoutPollRow> = {},
): SessionWithoutPollRow => ({
  id: "22222222-2222-4222-8222-222222222222",
  title: "Scaling Next.js Applications",
  startAt: new Date("2026-12-20T04:30:00Z"),
  timezone: "Asia/Kolkata",
  ...over,
});

const completeProfile = { bio: "Frontend engineer.", photo: { url: "x" } };

function setup() {
  const countSessions = jest.fn().mockResolvedValue({ upcoming: 3, draft: 1 });
  const countRegistrations = jest
    .fn()
    .mockResolvedValue({ total: 642, thisWeek: 58 });
  const countRegistrationsByDay = jest.fn().mockResolvedValue([]);
  const countRegistrationsBefore = jest.fn().mockResolvedValue(0);
  const listUpcomingSessionsWithoutPoll = jest.fn().mockResolvedValue([]);
  const getOwnProfile = jest.fn().mockResolvedValue(completeProfile);
  const service = createSpeakerDashboardService({
    repository: {
      countSessions,
      countRegistrations,
      countRegistrationsByDay,
      countRegistrationsBefore,
      listUpcomingSessionsWithoutPoll,
    },
    speakerProfile: { getOwnProfile },
    now: () => NOW,
  });
  return {
    service,
    countSessions,
    countRegistrations,
    countRegistrationsByDay,
    countRegistrationsBefore,
    listUpcomingSessionsWithoutPoll,
    getOwnProfile,
  };
}

type Service = ReturnType<typeof setup>["service"];

describe("who may read the speaker dashboard", () => {
  it.each([
    ["getKpis", (s: Service, a: SpeakerDashboardActor) => s.getKpis(a)],
    [
      "getRegistrationsChart",
      (s: Service, a: SpeakerDashboardActor) => s.getRegistrationsChart(a),
    ],
    ["getTodos", (s: Service, a: SpeakerDashboardActor) => s.getTodos(a)],
  ])(
    "%s refuses an organizer and an admin (403) and reads nothing",
    async (_n, run) => {
      for (const actor of [organizer, admin]) {
        const ctx = setup();

        await expect(run(ctx.service, actor)).rejects.toThrow(ForbiddenError);
        expect(ctx.countSessions).not.toHaveBeenCalled();
        expect(ctx.countRegistrations).not.toHaveBeenCalled();
        expect(ctx.countRegistrationsByDay).not.toHaveBeenCalled();
        expect(ctx.listUpcomingSessionsWithoutPoll).not.toHaveBeenCalled();
        expect(ctx.getOwnProfile).not.toHaveBeenCalled();
      }
    },
  );

  it("scopes every read to the user id of the login", async () => {
    const ctx = setup();

    await ctx.service.getKpis(speaker);
    await ctx.service.getRegistrationsChart(speaker);
    await ctx.service.getTodos(speaker);

    expect(ctx.countSessions.mock.calls[0][0]).toBe(speaker.id);
    expect(ctx.countRegistrations.mock.calls[0][0]).toBe(speaker.id);
    expect(ctx.countRegistrationsByDay.mock.calls[0][0]).toBe(speaker.id);
    expect(ctx.countRegistrationsBefore.mock.calls[0][0]).toBe(speaker.id);
    expect(ctx.listUpcomingSessionsWithoutPoll.mock.calls[0][0]).toBe(
      speaker.id,
    );
    expect(ctx.getOwnProfile).toHaveBeenCalledWith(speaker.id);
  });
});

describe("speakerDashboardService.getKpis", () => {
  it("answers every card in one response", async () => {
    const ctx = setup();

    await expect(ctx.service.getKpis(speaker)).resolves.toEqual({
      upcomingSessions: 3,
      draftSessions: 1,
      registrations: 642,
      registrationsThisWeek: 58,
    });
  });

  it("asks for the last 7 days as 'this week', by the clock it was given", async () => {
    const ctx = setup();

    await ctx.service.getKpis(speaker);

    expect(ctx.countSessions).toHaveBeenCalledWith(speaker.id, NOW);
    expect(ctx.countRegistrations.mock.calls[0][1]).toEqual(
      new Date("2026-12-07T10:00:00Z"),
    );
  });

  it("answers zeros for a speaker with no sessions", async () => {
    const ctx = setup();
    ctx.countSessions.mockResolvedValue({ upcoming: 0, draft: 0 });
    ctx.countRegistrations.mockResolvedValue({ total: 0, thisWeek: 0 });

    await expect(ctx.service.getKpis(speaker)).resolves.toEqual({
      upcomingSessions: 0,
      draftSessions: 0,
      registrations: 0,
      registrationsThisWeek: 0,
    });
  });

  it("fails as a whole when one count fails (no row of cards with a hole)", async () => {
    const ctx = setup();
    ctx.countRegistrations.mockRejectedValue(new Error("db down"));

    await expect(ctx.service.getKpis(speaker)).rejects.toThrow("db down");
  });
});

describe("speakerDashboardService.getRegistrationsChart", () => {
  it("lists the last 14 days, oldest first, ending today", async () => {
    const ctx = setup();

    const { days } = await ctx.service.getRegistrationsChart(speaker);

    expect(days).toHaveLength(14);
    expect(days[0].date).toBe("2026-12-01");
    expect(days[13].date).toBe("2026-12-14");
  });

  it("starts the running total at what came before the first day, and repeats it on quiet days", async () => {
    const ctx = setup();
    ctx.countRegistrationsBefore.mockResolvedValue(400);
    ctx.countRegistrationsByDay.mockResolvedValue([
      { date: "2026-12-03", total: 10 },
      { date: "2026-12-14", total: 5 },
    ]);

    const { days } = await ctx.service.getRegistrationsChart(speaker);

    expect(days[0]).toEqual({ date: "2026-12-01", total: 400 });
    expect(days[1]).toEqual({ date: "2026-12-02", total: 400 });
    expect(days[2]).toEqual({ date: "2026-12-03", total: 410 });
    expect(days[12]).toEqual({ date: "2026-12-13", total: 410 });
    expect(days[13]).toEqual({ date: "2026-12-14", total: 415 });
  });

  it("reads the window and the opening total from the same first day (midnight IST)", async () => {
    const ctx = setup();

    await ctx.service.getRegistrationsChart(speaker);

    const first = new Date("2026-11-30T18:30:00Z"); // 1 Dec, 00:00 IST
    expect(ctx.countRegistrationsByDay).toHaveBeenCalledWith(speaker.id, first);
    expect(ctx.countRegistrationsBefore).toHaveBeenCalledWith(
      speaker.id,
      first,
    );
  });

  it("is a flat line of zeros for a speaker with no bookings", async () => {
    const ctx = setup();

    const { days } = await ctx.service.getRegistrationsChart(speaker);

    expect(days.every((day) => day.total === 0)).toBe(true);
  });
});

describe("speakerDashboardService.getTodos", () => {
  it("is empty when the profile is complete and every upcoming session has a poll", async () => {
    const ctx = setup();

    await expect(ctx.service.getTodos(speaker)).resolves.toEqual([]);
  });

  it.each([
    ["no bio", { bio: "   ", photo: { url: "x" } }],
    ["no photo", { bio: "Frontend engineer.", photo: null }],
  ])(
    "lists 'complete your profile' when there is %s",
    async (_name, profile) => {
      const ctx = setup();
      ctx.getOwnProfile.mockResolvedValue(profile);

      await expect(ctx.service.getTodos(speaker)).resolves.toEqual([
        { kind: "complete_profile" },
      ]);
    },
  );

  it("lists the profile first, then one poll to-do per session, soonest first, with its own time zone", async () => {
    const ctx = setup();
    ctx.getOwnProfile.mockResolvedValue({ bio: "", photo: null });
    ctx.listUpcomingSessionsWithoutPoll.mockResolvedValue([
      pollRow(),
      pollRow({
        id: "66666666-6666-4666-8666-666666666666",
        title: "Panel: Frontend Tooling",
        startAt: new Date("2026-12-21T06:00:00Z"),
        timezone: "Europe/London",
      }),
    ]);

    const todos = await ctx.service.getTodos(speaker);

    expect(todos).toEqual([
      { kind: "complete_profile" },
      {
        kind: "prepare_poll",
        sessionId: "22222222-2222-4222-8222-222222222222",
        sessionTitle: "Scaling Next.js Applications",
        startAt: "2026-12-20T04:30:00.000Z",
        timezone: "Asia/Kolkata",
      },
      {
        kind: "prepare_poll",
        sessionId: "66666666-6666-4666-8666-666666666666",
        sessionTitle: "Panel: Frontend Tooling",
        startAt: "2026-12-21T06:00:00.000Z",
        timezone: "Europe/London",
      },
    ]);
  });

  it("asks for at most 5 sessions, by the clock it was given", async () => {
    const ctx = setup();

    await ctx.service.getTodos(speaker);

    expect(ctx.listUpcomingSessionsWithoutPoll).toHaveBeenCalledWith(
      speaker.id,
      NOW,
      5,
    );
  });

  it("still lists the poll to-dos when the CMS is down (only the profile item is left out)", async () => {
    const ctx = setup();
    ctx.getOwnProfile.mockRejectedValue(new Error("Strapi unreachable"));
    ctx.listUpcomingSessionsWithoutPoll.mockResolvedValue([pollRow()]);

    const todos = await ctx.service.getTodos(speaker);

    expect(todos.map((todo) => todo.kind)).toEqual(["prepare_poll"]);
  });

  it("fails when the poll query fails (a database error is not hidden)", async () => {
    const ctx = setup();
    ctx.listUpcomingSessionsWithoutPoll.mockRejectedValue(new Error("db down"));

    await expect(ctx.service.getTodos(speaker)).rejects.toThrow("db down");
  });
});
