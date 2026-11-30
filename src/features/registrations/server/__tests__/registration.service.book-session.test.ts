import { ConflictError, NotFoundError } from "../../../../core/http/errors";
import {
  actor,
  bookableSession,
  cancelledRegistration,
  eventId,
  heldBooking,
  heldPayment,
  heldRegistration,
  NOW,
  pendingBooking,
  publishedEvent,
  sessionId,
  setupRegistrationService,
  userId,
} from "../../__fixtures__/registration-service";
import {
  sessionBookingParam,
  sessionBookingResponseSchema,
} from "../../schemas/registrations.schemas";

// Empty factory: the DB client and env are never loaded.
jest.mock("../registration.repository", () => ({}));

const HOUR = 60 * 60 * 1000;

/** The service of a user who holds a live event registration, the normal way to book. */
function setupRegistered(now: Date = NOW) {
  const setup = setupRegistrationService(now);
  setup.repo.findRegistration.mockResolvedValue(heldRegistration);
  return setup;
}

/** The booking was refused: a 409 with this code, and nothing was written. */
async function expectRefused(
  attempt: Promise<unknown>,
  code: string,
  upsert: jest.Mock,
) {
  const failure = await attempt.catch((e) => e);
  expect(failure).toBeInstanceOf(ConflictError);
  expect(failure).toMatchObject({ status: 409, code });
  expect(upsert).not.toHaveBeenCalled();
}

describe("registrationService.bookSession", () => {
  describe("a new booking", () => {
    it("saves it for the signed-in user and answers the booking", async () => {
      const { service, repo, tx } = setupRegistered();

      const booking = await service.bookSession(eventId, sessionId, actor);

      expect(repo.upsertSessionBooking).toHaveBeenCalledWith(tx, {
        sessionId,
        userId,
        at: NOW,
      });
      expect(booking).toEqual({
        id: heldBooking.id,
        sessionId,
        status: "registered",
        registeredAt: NOW.toISOString(),
        payment: null,
        refund: null,
      });
    });

    it("looks the session up in THIS event, under the event lock", async () => {
      const { service, repo, tx } = setupRegistered();

      await service.bookSession(eventId, sessionId, actor);

      expect(repo.lockEvent).toHaveBeenCalledWith(tx, eventId);
      expect(repo.findSessionForBooking).toHaveBeenCalledWith(
        tx,
        eventId,
        sessionId,
      );
    });

    it("matches the response schema and carries no user id", async () => {
      const { service } = setupRegistered();

      const booking = await service.bookSession(eventId, sessionId, actor);

      expect(() => sessionBookingResponseSchema.parse(booking)).not.toThrow();
      expect(Object.keys(booking).sort()).toEqual([
        "id",
        "payment",
        "refund",
        "registeredAt",
        "sessionId",
        "status",
      ]);
    });

    it("books again after a cancellation: the repository revives the row", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionBooking.mockResolvedValue({
        ...heldBooking,
        status: "cancelled",
        cancelledAt: new Date(NOW.getTime() - HOUR),
      });

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).resolves.toMatchObject({ status: "registered" });
      expect(repo.upsertSessionBooking).toHaveBeenCalledTimes(1);
    });

    it("lets a speaker of ANOTHER session book this one", async () => {
      const { service, repo } = setupRegistered();
      // The check is per session: speaking elsewhere in the event is not asked here.
      repo.isSpeakerOfSession.mockResolvedValue(false);

      await service.bookSession(eventId, sessionId, actor);

      expect(repo.isSpeakerOfSession).toHaveBeenCalledWith(
        expect.anything(),
        userId,
        sessionId,
      );
      expect(repo.isSpeakerOfEvent).not.toHaveBeenCalled();
    });
  });

  describe("the event registration", () => {
    it("answers 409 EVENT_REGISTRATION_REQUIRED to a person who never registered", async () => {
      const { service, repo } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(null);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "EVENT_REGISTRATION_REQUIRED",
        repo.upsertSessionBooking,
      );
      expect(repo.countSessionSeatsTaken).not.toHaveBeenCalled();
    });

    it("answers 409 EVENT_REGISTRATION_REQUIRED to a person who cancelled theirs", async () => {
      const { service, repo } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(cancelledRegistration);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "EVENT_REGISTRATION_REQUIRED",
        repo.upsertSessionBooking,
      );
      expect(repo.countSessionSeatsTaken).not.toHaveBeenCalled();
    });

    it("looks for the registration of this event and this user", async () => {
      const { service, repo, tx } = setupRegistered();

      await service.bookSession(eventId, sessionId, actor);

      expect(repo.findRegistration).toHaveBeenCalledWith(tx, eventId, userId);
    });
  });

  describe("when booking is open", () => {
    it("is refused once the session has started, even for a registered person", async () => {
      // Registered long ago, books after the session started (or ended): too late.
      const { service, repo } = setupRegistered(
        new Date(bookableSession.startAt!.getTime() + HOUR),
      );

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SESSION_STARTED",
        repo.upsertSessionBooking,
      );
    });

    it("is refused at the very moment the session starts", async () => {
      const { service, repo } = setupRegistered(bookableSession.startAt!);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SESSION_STARTED",
        repo.upsertSessionBooking,
      );
    });

    it("is open until the session starts, when the registration window lasts that long", async () => {
      const { service, repo } = setupRegistered(
        new Date(bookableSession.startAt!.getTime() - 1000),
      );
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationClosesAt: bookableSession.startAt,
      });

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).resolves.toMatchObject({ status: "registered" });
    });

    it("is refused for a cancelled session", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionForBooking.mockResolvedValue({
        ...bookableSession,
        status: "cancelled",
      });

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SESSION_CANCELLED",
        repo.upsertSessionBooking,
      );
    });

    it("is refused for a session that needs no booking", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionForBooking.mockResolvedValue({
        ...bookableSession,
        requiresRegistration: false,
      });

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SESSION_NOT_BOOKABLE",
        repo.upsertSessionBooking,
      );
    });

    it("is refused for an in-person session whose hall is not chosen yet", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionForBooking.mockResolvedValue({
        ...bookableSession,
        hallCapacity: null,
      });

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SESSION_NOT_BOOKABLE",
        repo.upsertSessionBooking,
      );
    });

    it("is refused for a cancelled event", async () => {
      const { service, repo } = setupRegistered();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        status: "cancelled",
      });

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "EVENT_CANCELLED",
        repo.upsertSessionBooking,
      );
    });
  });

  describe("the event's registration window (the same one cancelling a seat uses)", () => {
    const closesAt = new Date("2026-12-10T12:00:00.000Z");
    const eventClosingAt = {
      ...publishedEvent,
      registrationClosesAt: closesAt,
    };

    it("is open until the closing moment", async () => {
      const { service, repo } = setupRegistered(
        new Date(closesAt.getTime() - 1000),
      );
      repo.lockEvent.mockResolvedValue(eventClosingAt);

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).resolves.toMatchObject({ status: "registered" });
    });

    it("answers 409 REGISTRATION_CLOSED at the closing moment, even though the session has not started", async () => {
      const { service, repo } = setupRegistered(closesAt);
      repo.lockEvent.mockResolvedValue(eventClosingAt);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "REGISTRATION_CLOSED",
        repo.upsertSessionBooking,
      );
    });

    it("closes at the event start when no closing time is set", async () => {
      const { service, repo } = setupRegistered(publishedEvent.startAt);
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationClosesAt: null,
      });

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "REGISTRATION_CLOSED",
        repo.upsertSessionBooking,
      );
    });

    it("refuses a paid seat too, and holds nothing", async () => {
      const { service, repo, paymentHolds } = setupRegistered(closesAt);
      repo.lockEvent.mockResolvedValue(eventClosingAt);
      repo.findSessionForBooking.mockResolvedValue({
        ...bookableSession,
        price: 49_900,
      });

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "REGISTRATION_CLOSED",
        repo.upsertSessionBooking,
      );
      expect(paymentHolds.holdSessionSeat).not.toHaveBeenCalled();
    });

    it("refuses a speaker of the event too: the window is the same for everyone", async () => {
      const { service, repo } = setupRegistered(closesAt);
      repo.lockEvent.mockResolvedValue(eventClosingAt);
      repo.isSpeakerOfEvent.mockResolvedValue(true);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "REGISTRATION_CLOSED",
        repo.upsertSessionBooking,
      );
    });

    it("still tells a person who already booked that they did (ALREADY_BOOKED), not that it closed", async () => {
      const { service, repo } = setupRegistered(closesAt);
      repo.lockEvent.mockResolvedValue(eventClosingAt);
      repo.findSessionBooking.mockResolvedValue(heldBooking);

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).rejects.toMatchObject({ code: "ALREADY_BOOKED" });
    });

    it("keeps a seat the person is already paying for, even if the window closed during the hold", async () => {
      const { service, repo, paymentHolds } = setupRegistered(closesAt);
      repo.lockEvent.mockResolvedValue(eventClosingAt);
      repo.findSessionBooking.mockResolvedValue(pendingBooking);
      paymentHolds.findLiveSessionHold.mockResolvedValue(heldPayment);

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).resolves.toMatchObject({
        status: "pending_payment",
        payment: { id: heldPayment.id },
      });
    });

    it("does not start a new hold once the window closed, when the earlier hold has ended", async () => {
      const { service, repo, paymentHolds } = setupRegistered(closesAt);
      repo.lockEvent.mockResolvedValue(eventClosingAt);
      repo.findSessionBooking.mockResolvedValue(pendingBooking);
      paymentHolds.findLiveSessionHold.mockResolvedValue(null);
      repo.findSessionForBooking.mockResolvedValue({
        ...bookableSession,
        price: 49_900,
      });

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "REGISTRATION_CLOSED",
        repo.upsertSessionBooking,
      );
      expect(paymentHolds.holdSessionSeat).not.toHaveBeenCalled();
    });
  });

  describe("not found", () => {
    it("answers 404 for an event that does not exist", async () => {
      const { service, repo } = setupRegistered();
      repo.lockEvent.mockResolvedValue(null);

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(repo.findSessionForBooking).not.toHaveBeenCalled();
    });

    it("answers 404 for a draft event, as if it did not exist", async () => {
      const { service, repo } = setupRegistered();
      repo.lockEvent.mockResolvedValue({ ...publishedEvent, status: "draft" });

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(repo.findSessionForBooking).not.toHaveBeenCalled();
    });

    it("answers 404 for a session that is not in this event", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionForBooking.mockResolvedValue(null);

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(repo.upsertSessionBooking).not.toHaveBeenCalled();
    });

    it("answers 404 for a draft session, as if it did not exist", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionForBooking.mockResolvedValue({
        ...bookableSession,
        status: "draft",
      });

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("booking twice", () => {
    it("answers 409 ALREADY_BOOKED with a message that says so, and books nothing", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionBooking.mockResolvedValue(heldBooking);

      const failure = await service
        .bookSession(eventId, sessionId, actor)
        .catch((e) => e);

      expect(failure).toBeInstanceOf(ConflictError);
      expect(failure).toMatchObject({
        status: 409,
        code: "ALREADY_BOOKED",
        message: "You have already booked a seat here",
      });
      expect(repo.upsertSessionBooking).not.toHaveBeenCalled();
    });

    it("says ALREADY_BOOKED even when the session is now full", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionBooking.mockResolvedValue(heldBooking);
      repo.countSessionSeatsTaken.mockResolvedValue(30);

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).rejects.toMatchObject({ code: "ALREADY_BOOKED" });
    });

    it("answers ALREADY_BOOKED when the write finds the row already registered", async () => {
      const { service, repo } = setupRegistered();
      repo.upsertSessionBooking.mockResolvedValue(null);

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).rejects.toMatchObject({ code: "ALREADY_BOOKED" });
    });
  });

  describe("speakers", () => {
    it("refuses a speaker of this session", async () => {
      const { service, repo } = setupRegistered();
      repo.isSpeakerOfSession.mockResolvedValue(true);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SPEAKER_CANNOT_BOOK",
        repo.upsertSessionBooking,
      );
    });
  });

  describe("a paid session", () => {
    const paidSession = { ...bookableSession, price: 49_900 };

    /** A registered person, a paid session, and the booking row a held seat writes. */
    function setupPaid(now: Date = NOW) {
      const setup = setupRegistered(now);
      setup.repo.findSessionForBooking.mockResolvedValue(paidSession);
      setup.repo.upsertSessionBooking.mockResolvedValue(pendingBooking);
      return setup;
    }

    it("holds the seat instead of booking it: pending_payment and the payment to finish", async () => {
      const { service, repo, paymentHolds, tx } = setupPaid();

      const booking = await service.bookSession(eventId, sessionId, actor);

      expect(repo.upsertSessionBooking).toHaveBeenCalledWith(tx, {
        sessionId,
        userId,
        at: NOW,
        status: "pending_payment",
      });
      expect(booking).toMatchObject({
        id: pendingBooking.id,
        status: "pending_payment",
        payment: {
          id: heldPayment.id,
          itemAmount: heldPayment.itemAmount,
          platformFeeAmount: heldPayment.platformFeeAmount,
          totalAmount: heldPayment.totalAmount,
          expiresAt: heldPayment.expiresAt.toISOString(),
        },
      });
      expect(() => sessionBookingResponseSchema.parse(booking)).not.toThrow();
      expect(paymentHolds.holdSessionSeat).toHaveBeenCalledTimes(1);
      expect(paymentHolds.holdSeat).not.toHaveBeenCalled();
    });

    it("sends the price from the SESSION row, the event's organizer and currency, never anything from the client", async () => {
      const { service, paymentHolds, tx } = setupPaid();

      await service.bookSession(eventId, sessionId, actor);

      expect(paymentHolds.holdSessionSeat).toHaveBeenCalledWith(tx, {
        userId,
        organizerId: publishedEvent.organizerId,
        sessionRegistrationId: pendingBooking.id,
        itemAmount: 49_900,
        currency: publishedEvent.currency,
        at: NOW,
      });
    });

    it("hands back the same hold when the person asks again while it is open", async () => {
      const { service, repo, paymentHolds } = setupPaid();
      repo.findSessionBooking.mockResolvedValue(pendingBooking);
      paymentHolds.findLiveSessionHold.mockResolvedValue(heldPayment);

      const booking = await service.bookSession(eventId, sessionId, actor);

      expect(booking).toMatchObject({
        id: pendingBooking.id,
        status: "pending_payment",
        payment: { id: heldPayment.id },
      });
      expect(repo.upsertSessionBooking).not.toHaveBeenCalled();
      expect(paymentHolds.holdSessionSeat).not.toHaveBeenCalled();
    });

    it("holds the seat again on the same row when the earlier hold ran out", async () => {
      const { service, repo, paymentHolds } = setupPaid();
      repo.findSessionBooking.mockResolvedValue(pendingBooking);
      paymentHolds.findLiveSessionHold.mockResolvedValue(null);

      const booking = await service.bookSession(eventId, sessionId, actor);

      expect(booking).toMatchObject({ id: pendingBooking.id });
      expect(repo.upsertSessionBooking).not.toHaveBeenCalled();
      expect(paymentHolds.holdSessionSeat).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ sessionRegistrationId: pendingBooking.id }),
      );
    });

    it("counts held seats against the hall: a full session refuses a paid booking too", async () => {
      const { service, repo, paymentHolds } = setupPaid();
      repo.countSessionSeatsTaken.mockResolvedValue(30);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SESSION_FULL",
        repo.upsertSessionBooking,
      );
      expect(paymentHolds.holdSessionSeat).not.toHaveBeenCalled();
    });

    it("books a speaker of the EVENT for nothing: no hold, no payment", async () => {
      const { service, repo, paymentHolds } = setupPaid();
      repo.isSpeakerOfEvent.mockResolvedValue(true);
      repo.upsertSessionBooking.mockResolvedValue(heldBooking);

      const booking = await service.bookSession(eventId, sessionId, actor);

      expect(booking).toMatchObject({ status: "registered", payment: null });
      expect(repo.upsertSessionBooking).toHaveBeenCalledWith(
        expect.anything(),
        { sessionId, userId, at: NOW },
      );
      expect(paymentHolds.holdSessionSeat).not.toHaveBeenCalled();
    });

    it("lets go of an old hold when the person no longer has to pay, then books free", async () => {
      const { service, repo, paymentHolds } = setupPaid();
      repo.isSpeakerOfEvent.mockResolvedValue(true);
      repo.findSessionBooking.mockResolvedValue(pendingBooking);
      repo.upsertSessionBooking.mockResolvedValue(heldBooking);

      await service.bookSession(eventId, sessionId, actor);

      expect(repo.cancelPendingSessionBooking).toHaveBeenCalledWith(
        expect.anything(),
        pendingBooking.id,
        NOW,
      );
      expect(paymentHolds.releaseSessionHold).toHaveBeenCalledWith(
        expect.anything(),
        pendingBooking.id,
      );
    });

    it("still refuses a speaker of THIS session, paid or not", async () => {
      const { service, repo } = setupPaid();
      repo.isSpeakerOfSession.mockResolvedValue(true);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SPEAKER_CANNOT_BOOK",
        repo.upsertSessionBooking,
      );
    });

    it("answers what the hold says when the seat cannot be held (no fee, organizer cannot be paid)", async () => {
      const { service, paymentHolds } = setupPaid();
      paymentHolds.holdSessionSeat.mockRejectedValue(
        new ConflictError(
          "ORGANIZER_PAYOUT_UNAVAILABLE",
          "This organizer cannot take payments right now",
        ),
      );

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).rejects.toMatchObject({ code: "ORGANIZER_PAYOUT_UNAVAILABLE" });
    });

    it("is refused once the session has started, even with a hold", async () => {
      const { service, repo, paymentHolds } = setupPaid(
        bookableSession.startAt!,
      );
      repo.findSessionBooking.mockResolvedValue(pendingBooking);
      paymentHolds.findLiveSessionHold.mockResolvedValue(heldPayment);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SESSION_STARTED",
        repo.upsertSessionBooking,
      );
    });
  });

  describe("seats", () => {
    it("books the last seat", async () => {
      const { service, repo } = setupRegistered();
      repo.countSessionSeatsTaken.mockResolvedValue(29);

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).resolves.toMatchObject({ status: "registered" });
    });

    it("answers 409 SESSION_FULL when every seat of the hall is taken", async () => {
      const { service, repo } = setupRegistered();
      repo.countSessionSeatsTaken.mockResolvedValue(30);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SESSION_FULL",
        repo.upsertSessionBooking,
      );
    });

    it("counts the seats of this session only", async () => {
      const { service, repo, tx } = setupRegistered();

      await service.bookSession(eventId, sessionId, actor);

      // Held seats count too, so the clock is part of the question.
      expect(repo.countSessionSeatsTaken).toHaveBeenCalledWith(
        tx,
        sessionId,
        NOW,
      );
    });

    it("books an online session, which has no hall and no seat limit", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionForBooking.mockResolvedValue({
        ...bookableSession,
        mode: "online",
        hallCapacity: null,
      });

      await expect(
        service.bookSession(eventId, sessionId, actor),
      ).resolves.toMatchObject({ status: "registered" });
      expect(repo.countSessionSeatsTaken).not.toHaveBeenCalled();
    });

    it("still needs the event registration for an online session", async () => {
      const { service, repo } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(null);
      repo.findSessionForBooking.mockResolvedValue({
        ...bookableSession,
        mode: "online",
        hallCapacity: null,
      });

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "EVENT_REGISTRATION_REQUIRED",
        repo.upsertSessionBooking,
      );
    });

    it("checks a hybrid session against its hall like an in-person one", async () => {
      const { service, repo } = setupRegistered();
      repo.findSessionForBooking.mockResolvedValue({
        ...bookableSession,
        mode: "hybrid",
      });
      repo.countSessionSeatsTaken.mockResolvedValue(30);

      await expectRefused(
        service.bookSession(eventId, sessionId, actor),
        "SESSION_FULL",
        repo.upsertSessionBooking,
      );
    });
  });
});

describe("sessionBookingParam", () => {
  const valid = { eventId, sessionId };

  it("accepts two uuids", () => {
    expect(sessionBookingParam.safeParse(valid).success).toBe(true);
  });

  it.each([
    ["a bad event id", { ...valid, eventId: "nope" }],
    ["a bad session id", { ...valid, sessionId: "nope" }],
    ["a missing session id", { eventId }],
  ])("rejects %s", (_name, params) => {
    expect(sessionBookingParam.safeParse(params).success).toBe(false);
  });
});

describe("sessionBookingResponseSchema", () => {
  const valid = {
    id: heldBooking.id,
    sessionId,
    status: "registered",
    registeredAt: "2026-11-02T10:00:00.000Z",
  };

  it("accepts a booking", () => {
    expect(sessionBookingResponseSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects a bad id, an unknown status and a date that is not ISO", () => {
    expect(
      sessionBookingResponseSchema.safeParse({ ...valid, id: "nope" }).success,
    ).toBe(false);
    expect(
      sessionBookingResponseSchema.safeParse({ ...valid, status: "pending" })
        .success,
    ).toBe(false);
    expect(
      sessionBookingResponseSchema.safeParse({
        ...valid,
        registeredAt: "yesterday",
      }).success,
    ).toBe(false);
  });
});
