import {
  createCalendarService,
  type CalendarServiceDeps,
} from "../calendar.service";
import {
  removeEventsResultSchema,
  syncResultSchema,
} from "../../schemas/calendar.schemas";

// Empty factories: the DB client, Redis, env and openid-client (ESM) are never loaded.
jest.mock("../calendar.repository", () => ({}));
jest.mock("../oauth-state.store", () => ({}));
jest.mock("../google-oauth.client", () => ({}));
jest.mock("../google-calendar.client", () => ({}));
jest.mock("../token-crypto", () => ({}));
jest.mock("../sync-lock.store", () => ({}));
jest.mock("../../../agenda/server", () => ({}));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const userId = "11111111-1111-4111-8111-111111111111";
const actor = { id: userId };
const NOW = new Date("2026-12-10T08:00:00.000Z");

const session = (id: string, startHour: number, overrides = {}) => ({
  id,
  title: `Session ${id}`,
  eventTitle: "Tech Summit",
  type: "talk" as const,
  mode: "in_person" as const,
  startsAt: `2026-12-10T${String(startHour).padStart(2, "0")}:00:00.000Z`,
  endsAt: `2026-12-10T${String(startHour + 1).padStart(2, "0")}:00:00.000Z`,
  hall: "Hall A",
  speakers: ["Riya Shah"],
  ...overrides,
});

const synced = (sessionId: string, googleEventId = `g-${sessionId}`) => ({
  userId,
  sessionId,
  googleEventId,
  calendarId: "primary",
  syncedAt: new Date("2026-12-09T08:00:00.000Z"),
  createdAt: new Date("2026-12-09T08:00:00.000Z"),
});

class FakeGone extends Error {}

function setup() {
  const repo = {
    findConnection: jest.fn(async () => ({
      userId,
      status: "connected",
      refreshTokenEncrypted: "enc(1//refresh)",
    })),
    markNeedsReconnect: jest.fn(),
    listSyncedEvents: jest.fn(async () => [] as ReturnType<typeof synced>[]),
    listSyncedEventsOfSessions: jest.fn(
      async () => [] as ReturnType<typeof synced>[],
    ),
    listSyncedEventsOfEvent: jest.fn(
      async () => [] as ReturnType<typeof synced>[],
    ),
    saveSyncedEvent: jest.fn(),
    deleteSyncedEvent: jest.fn(),
    findVenueLines: jest.fn(async () => new Map<string, string>()),
  };
  const calendar = {
    isEventGone: jest.fn((error: unknown) => error instanceof FakeGone),
    insertEvent: jest.fn(async () => "g-new"),
    updateEvent: jest.fn(),
    deleteEvent: jest.fn(),
  };
  const google = {
    refreshAccessToken: jest.fn(async () => "access-token"),
    isInvalidGrant: jest.fn((error: unknown) => error instanceof InvalidGrant),
  };
  const syncLock = {
    acquire: jest.fn(async () => true),
    // Like the real one, it answers a promise.
    release: jest.fn(async () => undefined),
  };
  const agenda = { listFirstChoices: jest.fn(async () => [] as unknown[]) };
  const crypto = {
    decrypt: jest.fn((stored: string) => stored.replace(/^enc\((.*)\)$/, "$1")),
  };
  const service = createCalendarService({
    repository: repo,
    syncLock,
    agenda,
    calendar,
    google,
    crypto,
    now: () => NOW,
  } as unknown as CalendarServiceDeps);
  return { service, repo, calendar, google, syncLock, agenda, crypto };
}

class InvalidGrant extends Error {}

describe("calendarService.syncAgenda: what goes to Google", () => {
  it("creates an event for a new first choice and remembers the id Google gave it", async () => {
    const { service, repo, calendar, agenda, google } = setup();
    agenda.listFirstChoices.mockResolvedValue([session("s1", 10)]);
    repo.findVenueLines.mockResolvedValue(
      new Map([["s1", "Grand Hall, MG Road, Pune"]]),
    );

    const result = await service.syncAgenda(actor);

    expect(syncResultSchema.parse(result)).toEqual({
      created: 1,
      updated: 0,
      removed: 0,
      failed: 0,
    });
    expect(google.refreshAccessToken).toHaveBeenCalledWith("1//refresh");
    expect(calendar.insertEvent).toHaveBeenCalledWith(
      "access-token",
      "primary",
      expect.objectContaining({
        summary: "Session s1",
        location: "Hall A, Grand Hall, MG Road, Pune",
        start: { dateTime: "2026-12-10T10:00:00.000Z" },
        end: { dateTime: "2026-12-10T11:00:00.000Z" },
        extendedProperties: { private: { eventsphereSessionId: "s1" } },
      }),
    );
    expect(repo.saveSyncedEvent).toHaveBeenCalledWith({
      userId,
      sessionId: "s1",
      googleEventId: "g-new",
      calendarId: "primary",
    });
  });

  it("updates a session that is already in Google, using the stored event id", async () => {
    const { service, repo, calendar, agenda } = setup();
    agenda.listFirstChoices.mockResolvedValue([session("s1", 10)]);
    repo.listSyncedEvents.mockResolvedValue([synced("s1", "g-old")]);

    const result = await service.syncAgenda(actor);

    expect(result).toEqual({ created: 0, updated: 1, removed: 0, failed: 0 });
    expect(calendar.updateEvent).toHaveBeenCalledWith(
      "access-token",
      "primary",
      "g-old",
      expect.objectContaining({ summary: "Session s1" }),
    );
    expect(calendar.insertEvent).not.toHaveBeenCalled();
  });

  it("creates the event again when the person deleted it in Google", async () => {
    const { service, repo, calendar, agenda } = setup();
    agenda.listFirstChoices.mockResolvedValue([session("s1", 10)]);
    repo.listSyncedEvents.mockResolvedValue([synced("s1", "g-old")]);
    calendar.updateEvent.mockRejectedValue(new FakeGone());

    const result = await service.syncAgenda(actor);

    expect(result).toEqual({ created: 1, updated: 0, removed: 0, failed: 0 });
    expect(repo.saveSyncedEvent).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "s1", googleEventId: "g-new" }),
    );
  });

  it("deletes the Google event of a session that is no longer a first choice", async () => {
    const { service, repo, calendar, agenda } = setup();
    agenda.listFirstChoices.mockResolvedValue([session("s1", 10)]);
    repo.listSyncedEvents.mockResolvedValue([
      synced("s1"),
      synced("s2", "g-s2"),
    ]);

    const result = await service.syncAgenda(actor);

    expect(result).toEqual({ created: 0, updated: 1, removed: 1, failed: 0 });
    expect(calendar.deleteEvent).toHaveBeenCalledWith(
      "access-token",
      "primary",
      "g-s2",
    );
    expect(repo.deleteSyncedEvent).toHaveBeenCalledWith(userId, "s2");
  });

  it("does not push a session that is already over, and leaves a synced one alone", async () => {
    const { service, repo, calendar, agenda } = setup();
    // NOW is 08:00: s1 (06:00-07:00) is over, s2 (10:00-11:00) is not.
    agenda.listFirstChoices.mockResolvedValue([
      session("s1", 6),
      session("s2", 10),
    ]);
    repo.listSyncedEvents.mockResolvedValue([synced("s1")]);

    const result = await service.syncAgenda(actor);

    expect(result).toEqual({ created: 1, updated: 0, removed: 0, failed: 0 });
    expect(calendar.updateEvent).not.toHaveBeenCalled();
    expect(calendar.deleteEvent).not.toHaveBeenCalled();
  });

  it("counts a session Google refused as failed and still syncs the others", async () => {
    const { service, repo, calendar, agenda } = setup();
    agenda.listFirstChoices.mockResolvedValue([
      session("s1", 10),
      session("s2", 12),
    ]);
    calendar.insertEvent
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("g-second");

    const result = await service.syncAgenda(actor);

    expect(result).toEqual({ created: 1, updated: 0, removed: 0, failed: 1 });
    expect(repo.saveSyncedEvent).toHaveBeenCalledTimes(1);
    expect(repo.saveSyncedEvent).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "s2", googleEventId: "g-second" }),
    );
  });

  it("undoes a created event whose id could not be saved, so no copy is left behind", async () => {
    const { service, repo, calendar, agenda } = setup();
    agenda.listFirstChoices.mockResolvedValue([session("s1", 10)]);
    repo.saveSyncedEvent.mockRejectedValue(new Error("db down"));

    const result = await service.syncAgenda(actor);

    expect(result).toEqual({ created: 0, updated: 0, removed: 0, failed: 1 });
    expect(calendar.deleteEvent).toHaveBeenCalledWith(
      "access-token",
      "primary",
      "g-new",
    );
  });

  it("keeps the row of an event whose Google delete failed, so the next sync retries it", async () => {
    const { service, repo, calendar, agenda } = setup();
    agenda.listFirstChoices.mockResolvedValue([]);
    repo.listSyncedEvents.mockResolvedValue([synced("s1")]);
    calendar.deleteEvent.mockRejectedValue(new Error("boom"));

    const result = await service.syncAgenda(actor);

    expect(result).toEqual({ created: 0, updated: 0, removed: 0, failed: 1 });
    expect(repo.deleteSyncedEvent).not.toHaveBeenCalled();
  });

  it("asks only for the signed-in user's rows", async () => {
    const { service, repo, agenda } = setup();
    await service.syncAgenda(actor);
    expect(agenda.listFirstChoices).toHaveBeenCalledWith(actor);
    expect(repo.findConnection).toHaveBeenCalledWith(userId);
    expect(repo.listSyncedEvents).toHaveBeenCalledWith(userId);
  });
});

describe("calendarService.syncAgenda: the connection", () => {
  it("is a 409 GOOGLE_NOT_CONNECTED when the person never connected", async () => {
    const { service, repo, google } = setup();
    repo.findConnection.mockResolvedValue(undefined as never);

    await expect(service.syncAgenda(actor)).rejects.toMatchObject({
      status: 409,
      code: "GOOGLE_NOT_CONNECTED",
    });
    expect(google.refreshAccessToken).not.toHaveBeenCalled();
  });

  it("is a 409 GOOGLE_RECONNECT_REQUIRED when the connection already needs a reconnect", async () => {
    const { service, repo, google } = setup();
    repo.findConnection.mockResolvedValue({
      userId,
      status: "needs_reconnect",
      refreshTokenEncrypted: "enc(x)",
    });

    await expect(service.syncAgenda(actor)).rejects.toMatchObject({
      status: 409,
      code: "GOOGLE_RECONNECT_REQUIRED",
    });
    expect(google.refreshAccessToken).not.toHaveBeenCalled();
  });

  it("remembers needs_reconnect when Google answers invalid_grant", async () => {
    const { service, repo, google, calendar } = setup();
    google.refreshAccessToken.mockRejectedValue(new InvalidGrant());

    await expect(service.syncAgenda(actor)).rejects.toMatchObject({
      status: 409,
      code: "GOOGLE_RECONNECT_REQUIRED",
    });
    expect(repo.markNeedsReconnect).toHaveBeenCalledWith(userId);
    expect(calendar.insertEvent).not.toHaveBeenCalled();
  });

  it("is a 503 GOOGLE_UNAVAILABLE (and not a reconnect) when Google cannot be reached", async () => {
    const { service, repo, google } = setup();
    google.refreshAccessToken.mockRejectedValue(new Error("network"));

    await expect(service.syncAgenda(actor)).rejects.toMatchObject({
      status: 503,
      code: "GOOGLE_UNAVAILABLE",
    });
    expect(repo.markNeedsReconnect).not.toHaveBeenCalled();
  });
});

describe("calendarService: one sync at a time", () => {
  it("refuses a second sync while one is running (409 SYNC_IN_PROGRESS) and does no work", async () => {
    const { service, syncLock, repo, agenda } = setup();
    syncLock.acquire.mockResolvedValue(false);

    await expect(service.syncAgenda(actor)).rejects.toMatchObject({
      status: 409,
      code: "SYNC_IN_PROGRESS",
    });
    expect(repo.findConnection).not.toHaveBeenCalled();
    expect(agenda.listFirstChoices).not.toHaveBeenCalled();
    // The lock belongs to the other request: this one must not release it.
    expect(syncLock.release).not.toHaveBeenCalled();
  });

  it("releases the lock after a good sync and after a failed one", async () => {
    const good = setup();
    await good.service.syncAgenda(actor);
    expect(good.syncLock.release).toHaveBeenCalledWith(userId);

    const bad = setup();
    bad.google.refreshAccessToken.mockRejectedValue(new Error("network"));
    await expect(bad.service.syncAgenda(actor)).rejects.toBeDefined();
    expect(bad.syncLock.release).toHaveBeenCalledWith(userId);
  });

  it("also guards removing events", async () => {
    const { service, syncLock } = setup();
    syncLock.acquire.mockResolvedValue(false);
    await expect(service.removeSyncedEvents(actor)).rejects.toMatchObject({
      code: "SYNC_IN_PROGRESS",
    });
  });
});

describe("calendarService.removeSyncedEvents", () => {
  it("deletes every synced event from Google and forgets it; the agenda is not read", async () => {
    const { service, repo, calendar, agenda } = setup();
    repo.listSyncedEvents.mockResolvedValue([synced("s1"), synced("s2")]);

    const result = await service.removeSyncedEvents(actor);

    expect(removeEventsResultSchema.parse(result)).toEqual({
      removed: 2,
      failed: 0,
    });
    expect(calendar.deleteEvent).toHaveBeenCalledWith(
      "access-token",
      "primary",
      "g-s1",
    );
    expect(repo.deleteSyncedEvent).toHaveBeenCalledWith(userId, "s1");
    expect(repo.deleteSyncedEvent).toHaveBeenCalledWith(userId, "s2");
    expect(agenda.listFirstChoices).not.toHaveBeenCalled();
  });

  it("keeps the row of an event that could not be deleted, for a retry", async () => {
    const { service, repo, calendar } = setup();
    repo.listSyncedEvents.mockResolvedValue([synced("s1"), synced("s2")]);
    calendar.deleteEvent
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(undefined);

    const result = await service.removeSyncedEvents(actor);

    expect(result).toEqual({ removed: 1, failed: 1 });
    expect(repo.deleteSyncedEvent).toHaveBeenCalledTimes(1);
    expect(repo.deleteSyncedEvent).toHaveBeenCalledWith(userId, "s2");
  });

  it("needs a live connection, like sync", async () => {
    const { service, repo } = setup();
    repo.findConnection.mockResolvedValue(undefined as never);
    await expect(service.removeSyncedEvents(actor)).rejects.toMatchObject({
      code: "GOOGLE_NOT_CONNECTED",
    });
  });
});

describe("calendarService.removeSessionEvents: after a session left the agenda", () => {
  it("deletes that session's Google event, found by the saved pair (user, session), and forgets it", async () => {
    const { service, repo, calendar, google } = setup();
    repo.listSyncedEventsOfSessions.mockResolvedValue([synced("s1")]);

    await service.removeSessionEvents(actor, ["s1"]);

    expect(repo.listSyncedEventsOfSessions).toHaveBeenCalledWith(userId, [
      "s1",
    ]);
    expect(google.refreshAccessToken).toHaveBeenCalledWith("1//refresh");
    expect(calendar.deleteEvent).toHaveBeenCalledWith(
      "access-token",
      "primary",
      "g-s1",
    );
    expect(repo.deleteSyncedEvent).toHaveBeenCalledWith(userId, "s1");
  });

  it("does not touch Google at all when the session was never synced (not connected, or never pressed Sync)", async () => {
    const { service, repo, calendar, google, syncLock } = setup();
    repo.listSyncedEventsOfSessions.mockResolvedValue([]);

    await service.removeSessionEvents(actor, ["s1"]);

    expect(syncLock.acquire).not.toHaveBeenCalled();
    expect(google.refreshAccessToken).not.toHaveBeenCalled();
    expect(calendar.deleteEvent).not.toHaveBeenCalled();
  });

  it("keeps the row when Google refuses, so the next Sync finishes the job; and never throws", async () => {
    const { service, repo, calendar } = setup();
    repo.listSyncedEventsOfSessions.mockResolvedValue([synced("s1")]);
    calendar.deleteEvent.mockRejectedValue(new Error("google down"));

    await expect(
      service.removeSessionEvents(actor, ["s1"]),
    ).resolves.toBeUndefined();
    expect(repo.deleteSyncedEvent).not.toHaveBeenCalled();
  });

  it("goes on with the other sessions when one delete fails", async () => {
    const { service, repo, calendar } = setup();
    repo.listSyncedEventsOfSessions.mockResolvedValue([
      synced("s1"),
      synced("s2"),
    ]);
    calendar.deleteEvent
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(undefined);

    await service.removeSessionEvents(actor, ["s1", "s2"]);

    expect(repo.deleteSyncedEvent).toHaveBeenCalledTimes(1);
    expect(repo.deleteSyncedEvent).toHaveBeenCalledWith(userId, "s2");
  });

  it("does nothing, quietly, while a sync or remove of this person is running", async () => {
    const { service, repo, calendar, syncLock } = setup();
    repo.listSyncedEventsOfSessions.mockResolvedValue([synced("s1")]);
    syncLock.acquire.mockResolvedValue(false);

    await expect(
      service.removeSessionEvents(actor, ["s1"]),
    ).resolves.toBeUndefined();
    expect(calendar.deleteEvent).not.toHaveBeenCalled();
    expect(repo.deleteSyncedEvent).not.toHaveBeenCalled();
    // It never took the lock, so it must not release someone else's.
    expect(syncLock.release).not.toHaveBeenCalled();
  });

  it("never throws when the connection is dead (needs a reconnect), and keeps the rows", async () => {
    const { service, repo, calendar } = setup();
    repo.listSyncedEventsOfSessions.mockResolvedValue([synced("s1")]);
    repo.findConnection.mockResolvedValue({
      userId,
      status: "needs_reconnect",
      refreshTokenEncrypted: "enc(1//refresh)",
    } as never);

    await expect(
      service.removeSessionEvents(actor, ["s1"]),
    ).resolves.toBeUndefined();
    expect(calendar.deleteEvent).not.toHaveBeenCalled();
    expect(repo.deleteSyncedEvent).not.toHaveBeenCalled();
  });

  it("releases the lock whatever happens", async () => {
    const { service, repo, calendar, syncLock } = setup();
    repo.listSyncedEventsOfSessions.mockResolvedValue([synced("s1")]);
    calendar.deleteEvent.mockRejectedValue(new Error("boom"));

    await service.removeSessionEvents(actor, ["s1"]);

    expect(syncLock.release).toHaveBeenCalledWith(userId);
  });

  it("treats an event already deleted in Google as done (the client absorbs 404/410)", async () => {
    const { service, repo, calendar } = setup();
    repo.listSyncedEventsOfSessions.mockResolvedValue([synced("s1")]);
    // deleteEvent resolves for a gone event (see google-calendar.client): the row must go.
    calendar.deleteEvent.mockResolvedValue(undefined);

    await service.removeSessionEvents(actor, ["s1"]);

    expect(repo.deleteSyncedEvent).toHaveBeenCalledWith(userId, "s1");
  });
});

describe("calendarService.removeEventEvents: after a ticket was cancelled", () => {
  it("deletes the Google events of every session of that event for this person", async () => {
    const { service, repo, calendar } = setup();
    repo.listSyncedEventsOfEvent.mockResolvedValue([
      synced("s1"),
      synced("s2"),
    ]);

    await service.removeEventEvents(actor, "event-1");

    expect(repo.listSyncedEventsOfEvent).toHaveBeenCalledWith(
      userId,
      "event-1",
    );
    expect(calendar.deleteEvent).toHaveBeenCalledTimes(2);
    expect(repo.deleteSyncedEvent).toHaveBeenCalledWith(userId, "s1");
    expect(repo.deleteSyncedEvent).toHaveBeenCalledWith(userId, "s2");
  });

  it("does not touch Google when none of the event's sessions were synced", async () => {
    const { service, repo, google } = setup();
    repo.listSyncedEventsOfEvent.mockResolvedValue([]);

    await service.removeEventEvents(actor, "event-1");

    expect(google.refreshAccessToken).not.toHaveBeenCalled();
  });
});
