import { ForbiddenError } from "../../../../core/http/errors";
import {
  admin,
  attendee,
  emptyPage,
  eventId,
  managedRow,
  NOW,
  organizer,
  organizerId,
  setupEventService,
} from "../../__fixtures__/event-service";
import { publishReadinessResponseSchema } from "../../schemas/event-manage.schemas";

// Empty factories: the DB client, Strapi client and env are never loaded.
jest.mock("../event.repository", () => ({}));
jest.mock("../../../cms/server", () =>
  jest.requireActual("../../../cms/server/image-upload"),
);
jest.mock("../../../organizer/server", () => ({}));
jest.mock("../../../payments/server", () => ({}));

const paragraph = (text: string) => ({
  type: "paragraph",
  children: [{ type: "text", text }],
});

/**
 * A draft that is ready: a venue, an active hall, the description written, and two live sessions
 * that both have their slot. A test breaks exactly one of these.
 */
function setup() {
  const ctx = setupEventService();
  ctx.repo.findNextDraft.mockResolvedValue({
    ...managedRow,
    sessionsTotal: 2,
    sessionsScheduled: 2,
    sessionsCancelled: 0,
  });
  ctx.repo.getOverviewExtras.mockResolvedValue({
    hallNames: ["Main Hall"],
    speakerCount: 1,
    sessionBookings: 0,
    seatedSessions: [],
  });
  ctx.strapi.findEventPageById.mockResolvedValue({
    ...emptyPage,
    about: [paragraph("About the forum")],
  });
  return ctx;
}

let errorSpy: jest.SpyInstance;
beforeEach(() => {
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

describe("eventService.getNextDraftReadiness", () => {
  it("answers a ready draft: every item done and canPublish true", async () => {
    const { service } = setup();

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(readiness).not.toBeNull();
    expect(readiness?.canPublish).toBe(true);
    expect(readiness?.summary).toBeNull();
    expect(readiness?.items.map((item) => [item.key, item.ok])).toEqual([
      ["details", true],
      ["content", true],
      ["halls", true],
      ["sessions", true],
    ]);
    expect(readiness?.event).toEqual({
      id: eventId,
      slug: "fintech-product-forum",
      title: "Fintech Product Forum",
      startAt: "2026-12-12T04:00:00.000Z",
      timezone: "Asia/Kolkata",
    });
  });

  it("answers something the response schema accepts, with no internal field", async () => {
    const { service } = setup();

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(() => publishReadinessResponseSchema.parse(readiness)).not.toThrow();
    expect(JSON.stringify(readiness)).not.toContain("organizerId");
    expect(JSON.stringify(readiness)).not.toContain("cmsEventId");
  });

  it("answers null when the organizer has no draft waiting", async () => {
    const { service, repo, strapi } = setup();
    repo.findNextDraft.mockResolvedValue(null);

    expect(await service.getNextDraftReadiness(organizer)).toBeNull();
    // Nothing else is read for an event that does not exist.
    expect(repo.getOverviewExtras).not.toHaveBeenCalled();
    expect(strapi.findEventPageById).not.toHaveBeenCalled();
  });

  it("looks for the draft of the organizer found from the login, as of now", async () => {
    const { service, repo } = setup();

    await service.getNextDraftReadiness(organizer);

    expect(repo.findNextDraft).toHaveBeenCalledWith(organizerId, NOW);
  });

  it("reads the halls of the draft's venue and its page in the CMS", async () => {
    const { service, repo, strapi } = setup();

    await service.getNextDraftReadiness(organizer);

    expect(repo.getOverviewExtras).toHaveBeenCalledWith(
      eventId,
      managedRow.venueId,
    );
    expect(strapi.findEventPageById).toHaveBeenCalledWith("doc-1");
  });

  it("not ready when the draft has no venue yet, and says where to fix it", async () => {
    const { service, repo } = setup();
    repo.findNextDraft.mockResolvedValue({
      ...managedRow,
      venueId: null,
      sessionsTotal: 2,
      sessionsScheduled: 2,
      sessionsCancelled: 0,
    });

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(readiness?.canPublish).toBe(false);
    const details = readiness?.items.find((item) => item.key === "details");
    expect(details).toMatchObject({ ok: false });
    expect(details?.action?.label).toBe("Choose venue");
    expect(readiness?.summary).toContain("event details");
  });

  it("not ready when the description is not written", async () => {
    const { service, strapi } = setup();
    strapi.findEventPageById.mockResolvedValue({ ...emptyPage, about: [] });

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(readiness?.canPublish).toBe(false);
    const content = readiness?.items.find((item) => item.key === "content");
    expect(content?.ok).toBe(false);
    expect(content?.action?.label).toBe("Write content");
  });

  it("not ready when the venue has no halls", async () => {
    const { service, repo } = setup();
    repo.getOverviewExtras.mockResolvedValue({
      hallNames: [],
      speakerCount: 1,
      sessionBookings: 0,
      seatedSessions: [],
    });

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(readiness?.canPublish).toBe(false);
    const halls = readiness?.items.find((item) => item.key === "halls");
    expect(halls?.ok).toBe(false);
    // Only an administrator can add halls, so there is nothing the organizer can click.
    expect(halls?.action).toBeNull();
  });

  it("not ready when a session is not on the schedule yet", async () => {
    const { service, repo } = setup();
    repo.findNextDraft.mockResolvedValue({
      ...managedRow,
      sessionsTotal: 3,
      sessionsScheduled: 1,
      sessionsCancelled: 0,
    });

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(readiness?.canPublish).toBe(false);
    const sessions = readiness?.items.find((item) => item.key === "sessions");
    expect(sessions?.ok).toBe(false);
    expect(sessions?.description).toContain("2 sessions are not scheduled yet");
  });

  it("not ready when the event has no session at all, or only cancelled ones", async () => {
    const { service, repo } = setup();
    repo.findNextDraft.mockResolvedValue({
      ...managedRow,
      sessionsTotal: 1,
      sessionsScheduled: 0,
      sessionsCancelled: 1,
    });

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(readiness?.canPublish).toBe(false);
    expect(
      readiness?.items.find((item) => item.key === "sessions")?.action?.label,
    ).toBe("Add session");
  });

  it("when the CMS does not answer: still answers, the content could not be checked and it is not ready", async () => {
    const { service, strapi } = setup();
    strapi.findEventPageById.mockRejectedValue(new Error("Strapi is down"));

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(readiness?.canPublish).toBe(false);
    const content = readiness?.items.find((item) => item.key === "content");
    expect(content?.ok).toBe(false);
    expect(content?.description).toContain("could not be checked");
    // Nothing for the organizer to click: it is tried again on its own.
    expect(content?.action).toBeNull();
  });

  it("when the draft has no page in the CMS yet: the content item is not done", async () => {
    const { service, repo, strapi } = setup();
    repo.findNextDraft.mockResolvedValue({
      ...managedRow,
      cmsEventId: null,
      sessionsTotal: 2,
      sessionsScheduled: 2,
      sessionsCancelled: 0,
    });

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(strapi.findEventPageById).not.toHaveBeenCalled();
    expect(readiness?.canPublish).toBe(false);
  });

  it("lists every missing item in the summary", async () => {
    const { service, repo, strapi } = setup();
    strapi.findEventPageById.mockResolvedValue({ ...emptyPage, about: [] });
    repo.findNextDraft.mockResolvedValue({
      ...managedRow,
      sessionsTotal: 3,
      sessionsScheduled: 1,
      sessionsCancelled: 0,
    });

    const readiness = await service.getNextDraftReadiness(organizer);

    expect(readiness?.summary).toMatch(/^Missing: content, 2 unscheduled/);
  });

  it("refuses an admin (403): an admin has no draft of their own", async () => {
    const { service, repo } = setup();

    await expect(service.getNextDraftReadiness(admin)).rejects.toThrow(
      ForbiddenError,
    );
    expect(repo.findNextDraft).not.toHaveBeenCalled();
  });

  it("refuses a caller with no event permission (403) and reads nothing", async () => {
    const { service, repo } = setup();

    await expect(service.getNextDraftReadiness(attendee)).rejects.toThrow(
      ForbiddenError,
    );
    expect(repo.findNextDraft).not.toHaveBeenCalled();
  });

  it("refuses an organizer who is not approved, and reads nothing", async () => {
    const { service, repo, verification } = setup();
    verification.assertVerifiedOrganizer.mockRejectedValue(
      new ForbiddenError(
        "Your organizer account is waiting for admin approval",
        "ORGANIZER_NOT_VERIFIED",
      ),
    );

    await expect(service.getNextDraftReadiness(organizer)).rejects.toThrow(
      ForbiddenError,
    );
    expect(repo.findNextDraft).not.toHaveBeenCalled();
  });
});
