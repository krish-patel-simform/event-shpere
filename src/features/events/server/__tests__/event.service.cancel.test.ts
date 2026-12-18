import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../../../core/http/errors";
import {
  admin,
  eventId,
  eventRecord,
  NOW,
  organizer,
  otherOrganizer,
  setupEventService,
} from "../../__fixtures__/event-service";
import { eventResponseSchema } from "../../schemas/events.schemas";

// Empty factories: the DB client, Strapi client and env are never loaded.
jest.mock("../event.repository", () => ({}));
// The Strapi clients are never loaded; the image helpers are pure, so the real ones are kept.
jest.mock("../../../cms/server", () =>
  jest.requireActual("../../../cms/server/image-upload"),
);
jest.mock("../../../organizer/server", () => ({}));
jest.mock("../../../payments/server", () => ({}));

/** A published event that has not started: the one an organizer may cancel. */
const published = {
  ...eventRecord,
  status: "published" as const,
  publishedAt: NOW,
};

function setup() {
  const ctx = setupEventService();
  // The access check returns the WHOLE event (a draft by default); this one is published. The
  // service reads its status and dates from it, so a test sets the event's state here.
  ctx.repo.findEventById.mockResolvedValue(published);
  return ctx;
}

describe("eventService.cancelEvent", () => {
  it("cancels the event at the current time and answers it as cancelled", async () => {
    const { service, repo } = setup();

    const dto = await service.cancelEvent(eventId, organizer);

    // The third argument is the hook that owes the refunds inside the cancel's transaction.
    expect(repo.cancelEvent).toHaveBeenCalledWith(
      eventId,
      NOW,
      expect.any(Function),
    );
    expect(() => eventResponseSchema.parse(dto)).not.toThrow();
    expect(dto.status).toBe("cancelled");
    expect(dto).not.toHaveProperty("organizerId");
    expect(dto).not.toHaveProperty("cancelledAt");
  });

  describe("the attendees' notifications", () => {
    const ATTENDEES = [
      "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
      "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
    ];
    const tx = { marker: "transaction" };

    /** The repository runs the hook inside its transaction, with the people it cancelled. */
    function cancelling(
      repo: ReturnType<typeof setup>["repo"],
      attendeeUserIds: string[],
    ) {
      repo.cancelEvent.mockImplementation(
        async (
          _id: string,
          _at: Date,
          onCancelled?: (
            tx: unknown,
            result: { attendeeUserIds: string[] },
          ) => Promise<void>,
        ) => {
          await onCancelled?.(tx, { attendeeUserIds });
          return { ...published, status: "cancelled" };
        },
      );
    }

    it("tells everyone who held a ticket, in the cancel's own transaction", async () => {
      const { service, repo, notifications } = setup();
      cancelling(repo, ATTENDEES);

      await service.cancelEvent(eventId, organizer);

      expect(notifications.notifyMany).toHaveBeenCalledTimes(1);
      expect(notifications.notifyMany).toHaveBeenCalledWith(
        {
          userIds: ATTENDEES,
          type: "event_cancelled",
          title: `${published.title} was cancelled.`,
          body: "The organizer cancelled this event. If you paid, your refund is on its way.",
          eventId,
        },
        tx,
      );
    });

    it("writes the refunds and the messages in the same transaction, refunds first", async () => {
      const { service, repo, refunds, notifications } = setup();
      cancelling(repo, ATTENDEES);

      await service.cancelEvent(eventId, organizer);

      expect(
        refunds.queueOrganizerCancelForEvent.mock.invocationCallOrder[0],
      ).toBeLessThan(notifications.notifyMany.mock.invocationCallOrder[0]);
    });

    it("queues the messages' jobs only AFTER the cancel committed, and before the refunds go out", async () => {
      const { service, repo, refunds, notifications } = setup();
      const notices = [{ id: "n-1", channels: ["in_app", "push", "email"] }];
      notifications.notifyMany.mockResolvedValue(notices);
      cancelling(repo, ATTENDEES);

      await service.cancelEvent(eventId, organizer);

      expect(notifications.dispatch).toHaveBeenCalledWith(notices);
      expect(repo.cancelEvent.mock.invocationCallOrder[0]).toBeLessThan(
        notifications.dispatch.mock.invocationCallOrder[0],
      );
      expect(notifications.dispatch.mock.invocationCallOrder[0]).toBeLessThan(
        refunds.sendSomeNow.mock.invocationCallOrder[0],
      );
    });

    it("tells nobody when nobody held a ticket", async () => {
      const { service, repo, notifications } = setup();
      cancelling(repo, []);

      await service.cancelEvent(eventId, organizer);

      expect(notifications.notifyMany).toHaveBeenCalledWith(
        expect.objectContaining({ userIds: [] }),
        tx,
      );
      expect(notifications.dispatch).toHaveBeenCalledWith([]);
    });

    it("tells nobody, and queues nothing, when nothing was cancelled (someone else cancelled it first)", async () => {
      const { service, repo, notifications } = setup();
      repo.cancelEvent.mockResolvedValue(null);
      repo.findEventRecord.mockResolvedValue({
        ...published,
        status: "cancelled",
      });

      await service.cancelEvent(eventId, organizer);

      expect(notifications.notifyMany).not.toHaveBeenCalled();
      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("tells nobody when the event is already cancelled (cancelling twice is harmless)", async () => {
      const { service, repo, notifications } = setup();
      repo.findEventById.mockResolvedValue({
        ...published,
        status: "cancelled",
      });

      await service.cancelEvent(eventId, organizer);

      expect(repo.cancelEvent).not.toHaveBeenCalled();
      expect(notifications.notifyMany).not.toHaveBeenCalled();
    });

    it("tells nobody when the cancel is refused", async () => {
      const { service, repo, notifications } = setup();
      repo.findEventById.mockResolvedValue({
        ...published,
        startAt: new Date(NOW.getTime() - 1000),
      });

      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toBeInstanceOf(ConflictError);

      expect(notifications.notifyMany).not.toHaveBeenCalled();
      expect(notifications.dispatch).not.toHaveBeenCalled();
    });
  });

  describe("the money going back", () => {
    it("owes every paid ticket and seat of the event inside the cancel's transaction", async () => {
      const { service, repo, refunds } = setup();
      const tx = { marker: "transaction" };
      repo.cancelEvent.mockImplementation(
        async (
          _id: string,
          _at: Date,
          onCancelled?: (
            tx: unknown,
            result: { attendeeUserIds: string[] },
          ) => Promise<void>,
        ) => {
          await onCancelled?.(tx, { attendeeUserIds: [] });
          return { ...published, status: "cancelled" };
        },
      );

      await service.cancelEvent(eventId, organizer);

      expect(refunds.queueOrganizerCancelForEvent).toHaveBeenCalledWith(
        tx,
        eventId,
      );
    });

    it("sends the first few refunds only AFTER the cancel committed", async () => {
      const { service, repo, refunds } = setup();

      await service.cancelEvent(eventId, organizer);

      expect(refunds.sendSomeNow).toHaveBeenCalledTimes(1);
      expect(repo.cancelEvent.mock.invocationCallOrder[0]).toBeLessThan(
        refunds.sendSomeNow.mock.invocationCallOrder[0],
      );
    });

    it("sends nothing when nothing was cancelled (someone else cancelled it first)", async () => {
      const { service, repo, refunds } = setup();
      repo.cancelEvent.mockResolvedValue(null);
      repo.findEventRecord.mockResolvedValue({
        ...published,
        status: "cancelled",
      });

      await service.cancelEvent(eventId, organizer);

      expect(refunds.sendSomeNow).not.toHaveBeenCalled();
    });

    it("does nothing about money when the event was already cancelled", async () => {
      const { service, repo, refunds } = setup();
      repo.findEventById.mockResolvedValue({
        ...published,
        status: "cancelled",
      });

      await service.cancelEvent(eventId, organizer);

      expect(repo.cancelEvent).not.toHaveBeenCalled();
      expect(refunds.queueOrganizerCancelForEvent).not.toHaveBeenCalled();
      expect(refunds.sendSomeNow).not.toHaveBeenCalled();
    });
  });

  it("leaves the Strapi page alone", async () => {
    const { service, strapi, media } = setup();

    await service.cancelEvent(eventId, organizer);

    expect(strapi.updateEventPage).not.toHaveBeenCalled();
    expect(strapi.deleteEventPage).not.toHaveBeenCalled();
    expect(media.deleteFile).not.toHaveBeenCalled();
  });

  describe("who may cancel", () => {
    it("refuses an admin (403) before touching anything: only an organizer cancels", async () => {
      const { service, repo } = setup();

      await expect(service.cancelEvent(eventId, admin)).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      expect(repo.findEventById).not.toHaveBeenCalled();
      expect(repo.cancelEvent).not.toHaveBeenCalled();
    });

    it("answers 404 for another organizer's event and cancels nothing", async () => {
      const { service, repo } = setup();

      await expect(
        service.cancelEvent(eventId, otherOrganizer),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(repo.cancelEvent).not.toHaveBeenCalled();
    });

    it("answers 403 for an organizer an admin has not approved", async () => {
      const { service, verification, repo } = setup();
      verification.assertVerifiedOrganizer.mockRejectedValue(
        new ForbiddenError(
          "Your organizer account is waiting for admin approval",
          "ORGANIZER_NOT_VERIFIED",
        ),
      );

      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toMatchObject({ code: "ORGANIZER_NOT_VERIFIED" });
      expect(repo.cancelEvent).not.toHaveBeenCalled();
    });

    it("answers 404 for an event that does not exist", async () => {
      const { service, repo } = setup();
      repo.findEventById.mockResolvedValue(null);

      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("which events can be cancelled", () => {
    it("answers 409 EVENT_NOT_PUBLISHED for a draft: a draft is deleted, not cancelled", async () => {
      const { service, repo } = setup();
      repo.findEventById.mockResolvedValue({ ...published, status: "draft" });

      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toMatchObject({
        code: "EVENT_NOT_PUBLISHED",
      });
      expect(repo.cancelEvent).not.toHaveBeenCalled();
    });

    it("answers 409 EVENT_ENDED for a completed event (read-only)", async () => {
      const { service, repo } = setup();
      repo.findEventById.mockResolvedValue({
        ...published,
        startAt: new Date("2026-10-30T04:00:00.000Z"),
        endAt: new Date("2026-10-31T12:00:00.000Z"), // before NOW
      });

      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toBeInstanceOf(ConflictError);
      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toMatchObject({
        code: "EVENT_ENDED",
      });
      expect(repo.cancelEvent).not.toHaveBeenCalled();
    });

    it("answers 409 EVENT_STARTED for an event that is running right now", async () => {
      const { service, repo } = setup();
      repo.findEventById.mockResolvedValue({
        ...published,
        startAt: new Date("2026-11-02T04:00:00.000Z"), // before NOW (10:00)
        endAt: new Date("2026-11-02T18:00:00.000Z"), // after NOW: not ended
      });

      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toMatchObject({ code: "EVENT_STARTED" });
      expect(repo.cancelEvent).not.toHaveBeenCalled();
    });

    it("answers 409 EVENT_STARTED at the very moment the event starts", async () => {
      const { service, repo } = setup();
      repo.findEventById.mockResolvedValue({ ...published, startAt: NOW });

      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toMatchObject({ code: "EVENT_STARTED" });
      expect(repo.cancelEvent).not.toHaveBeenCalled();
    });

    it("answers 409 CANCELLATION_CLOSED once registration has closed, even before the start", async () => {
      const { service, repo } = setup();
      repo.findEventById.mockResolvedValue({
        ...published,
        registrationClosesAt: new Date("2026-11-02T09:00:00.000Z"), // before NOW
      });

      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toMatchObject({ code: "CANCELLATION_CLOSED" });
      expect(repo.cancelEvent).not.toHaveBeenCalled();
    });

    it("can cancel while registration is still open, with a closing time set", async () => {
      const { service, repo } = setup();
      repo.findEventById.mockResolvedValue({
        ...published,
        registrationClosesAt: new Date("2026-11-03T09:00:00.000Z"), // after NOW
      });

      await expect(
        service.cancelEvent(eventId, organizer),
      ).resolves.toBeDefined();
      expect(repo.cancelEvent).toHaveBeenCalled();
    });

    it("answers an event that is already cancelled as it is, without writing again", async () => {
      const { service, repo } = setup();
      repo.findEventById.mockResolvedValue({
        ...published,
        status: "cancelled",
        cancelledAt: new Date("2026-11-01T10:00:00.000Z"),
      });

      const dto = await service.cancelEvent(eventId, organizer);

      expect(dto.status).toBe("cancelled");
      expect(repo.cancelEvent).not.toHaveBeenCalled();
      // The whole event came with the access check: nothing was read a second time.
      expect(repo.findEventRecord).not.toHaveBeenCalled();
    });
  });

  describe("two cancels at the same moment", () => {
    it("answers the cancelled event too when someone else cancelled it a moment earlier", async () => {
      const { service, repo } = setup();
      // The access check saw it published; the write finds it cancelled, so it is read again.
      repo.cancelEvent.mockResolvedValue(null);
      repo.findEventRecord.mockResolvedValue({
        ...published,
        status: "cancelled",
        cancelledAt: new Date("2026-11-02T09:59:59.000Z"),
      });

      const dto = await service.cancelEvent(eventId, organizer);

      expect(dto.status).toBe("cancelled");
    });

    it("answers 404 if the event vanished between the read and the write", async () => {
      const { service, repo } = setup();
      repo.cancelEvent.mockResolvedValue(null);
      repo.findEventRecord.mockResolvedValue(null);

      await expect(
        service.cancelEvent(eventId, organizer),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});
