import { ForbiddenError } from "../../../../core/http/errors";
import {
  createAttendeeDashboardService,
  type AttendeeDashboardActor,
} from "../attendee-dashboard.service";

// An empty factory: the DB client and env are never loaded.
jest.mock("../attendee-dashboard.repository", () => ({
  attendeeDashboardRepository: {},
}));

const NOW = new Date("2026-12-14T10:00:00Z");

const attendee: AttendeeDashboardActor = {
  id: "11111111-1111-4111-8111-111111111111",
  permissions: new Set(["REGISTRATION_VIEW_OWN", "SCHEDULE_MANAGE"]),
};
const organizer: AttendeeDashboardActor = {
  id: "44444444-4444-4444-8444-444444444444",
  permissions: new Set(["ANALYTICS_VIEW_EVENT", "EVENT_MANAGE_OWN"]),
};

function setup() {
  const countUpcomingEvents = jest.fn().mockResolvedValue(2);
  const countUpcomingBookedSessions = jest.fn().mockResolvedValue(5);
  const countPollsVoted = jest.fn().mockResolvedValue(7);
  const service = createAttendeeDashboardService({
    repository: {
      countUpcomingEvents,
      countUpcomingBookedSessions,
      countPollsVoted,
    },
    now: () => NOW,
  });
  return {
    service,
    countUpcomingEvents,
    countUpcomingBookedSessions,
    countPollsVoted,
  };
}

describe("attendeeDashboardService.getKpis", () => {
  it("answers every card in one response", async () => {
    const ctx = setup();

    await expect(ctx.service.getKpis(attendee)).resolves.toEqual({
      upcomingEvents: 2,
      sessionsBooked: 5,
      pollsVoted: 7,
    });
  });

  it("scopes every count to the user id of the login, by the clock it was given", async () => {
    const ctx = setup();

    await ctx.service.getKpis(attendee);

    expect(ctx.countUpcomingEvents).toHaveBeenCalledWith(attendee.id, NOW);
    expect(ctx.countUpcomingBookedSessions).toHaveBeenCalledWith(
      attendee.id,
      NOW,
    );
    // Polls voted is all time, so it needs no clock.
    expect(ctx.countPollsVoted).toHaveBeenCalledWith(attendee.id);
  });

  it("answers zeros for someone with no tickets, seats or votes", async () => {
    const ctx = setup();
    ctx.countUpcomingEvents.mockResolvedValue(0);
    ctx.countUpcomingBookedSessions.mockResolvedValue(0);
    ctx.countPollsVoted.mockResolvedValue(0);

    await expect(ctx.service.getKpis(attendee)).resolves.toEqual({
      upcomingEvents: 0,
      sessionsBooked: 0,
      pollsVoted: 0,
    });
  });

  it("refuses a caller without REGISTRATION_VIEW_OWN (403) and reads nothing", async () => {
    const ctx = setup();

    await expect(ctx.service.getKpis(organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(ctx.countUpcomingEvents).not.toHaveBeenCalled();
    expect(ctx.countUpcomingBookedSessions).not.toHaveBeenCalled();
    expect(ctx.countPollsVoted).not.toHaveBeenCalled();
  });

  it("fails as a whole when one count fails (no row of cards with a hole)", async () => {
    const ctx = setup();
    ctx.countPollsVoted.mockRejectedValue(new Error("db down"));

    await expect(ctx.service.getKpis(attendee)).rejects.toThrow("db down");
  });
});
