import { ConflictError, NotFoundError } from "../../../../core/http/errors";
import {
  actor,
  cancelledRegistration,
  eventId,
  heldPayment,
  heldRegistration,
  NOW,
  paidEvent,
  pendingRegistration,
  publishedEvent,
  registrationId,
  setupRegistrationService,
  userId,
} from "../../__fixtures__/registration-service";
import { registrationResponseSchema } from "../../schemas/registrations.schemas";

// Empty factory: the DB client and env are never loaded.
jest.mock("../registration.repository", () => ({}));

const HOUR = 60 * 60 * 1000;

describe("registrationService.register", () => {
  describe("a new registration", () => {
    it("saves it for the signed-in user and answers the ticket", async () => {
      const { service, repo, tx } = setupRegistrationService();

      const registration = await service.register(eventId, actor);

      expect(repo.upsertRegistration).toHaveBeenCalledWith(tx, {
        eventId,
        userId,
        ticketCode: "ES7K3Q9PX2",
        at: NOW,
        status: "registered",
        // An ordinary guest: the ticket takes a seat.
        ticketKind: "standard",
      });
      expect(registration).toMatchObject({
        eventId,
        status: "registered",
        ticketCode: "ESEVT7K3Q9P",
        amount: 0,
        currency: "INR",
        reason: "free",
      });
    });

    it("answers a DTO that matches the response schema and hides the user and internal dates", async () => {
      const { service } = setupRegistrationService();

      const registration = await service.register(eventId, actor);

      expect(() =>
        registrationResponseSchema.parse(registration),
      ).not.toThrow();
      expect(registration).not.toHaveProperty("userId");
      expect(registration).not.toHaveProperty("cancelledAt");
      expect(registration).not.toHaveProperty("updatedAt");
    });

    it("tells the person they are registered, in the same transaction", async () => {
      const { service, tx, notifications } = setupRegistrationService();

      await service.register(eventId, actor);

      expect(notifications.notify).toHaveBeenCalledTimes(1);
      expect(notifications.notify).toHaveBeenCalledWith(
        {
          userId,
          type: "registration_confirmed",
          title: `You're registered for ${publishedEvent.title}.`,
          body: "Your ticket is ready in My tickets.",
          eventId,
          registrationId,
        },
        tx,
      );
    });

    it("queues the notification's jobs only AFTER the transaction committed", async () => {
      const { service, repo, notifications } = setupRegistrationService();
      const result = { id: "notification-1", channels: ["in_app", "push"] };
      notifications.notify.mockResolvedValue(result);

      await service.register(eventId, actor);

      expect(notifications.dispatch).toHaveBeenCalledTimes(1);
      expect(notifications.dispatch).toHaveBeenCalledWith([result]);
      // The transaction callback has finished (and so committed) before the jobs are added.
      const transactionDone = repo.transaction.mock.results[0]
        .value as Promise<unknown>;
      await transactionDone;
      expect(notifications.notify.mock.invocationCallOrder[0]).toBeLessThan(
        notifications.dispatch.mock.invocationCallOrder[0],
      );
    });

    it("does not queue anything when the transaction fails (the registration was rolled back)", async () => {
      const { service, repo, notifications } = setupRegistrationService();
      repo.upsertRegistration.mockRejectedValue(new Error("database down"));

      await expect(service.register(eventId, actor)).rejects.toThrow(
        "database down",
      );

      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("does not tell a paying guest they are registered yet (the payment webhook does)", async () => {
      const { service, repo, notifications } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue(paidEvent);

      await service.register(eventId, actor);

      expect(notifications.notify).not.toHaveBeenCalled();
      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("answers a conflict, and writes no notification, when the person is already registered", async () => {
      const { service, repo, notifications } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue({
        id: registrationId,
        status: "registered",
      });

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "ALREADY_REGISTERED",
      });
      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it("locks the event before it counts the seats, inside one transaction", async () => {
      const { service, repo, tx } = setupRegistrationService();

      await service.register(eventId, actor);

      expect(repo.transaction).toHaveBeenCalledTimes(1);
      expect(repo.lockEvent).toHaveBeenCalledWith(tx, eventId);
      expect(repo.lockEvent.mock.invocationCallOrder[0]).toBeLessThan(
        repo.countSeatsTaken.mock.invocationCallOrder[0],
      );
      expect(repo.countSeatsTaken.mock.invocationCallOrder[0]).toBeLessThan(
        repo.upsertRegistration.mock.invocationCallOrder[0],
      );
    });

    it("does not count seats when the event has no capacity limit", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({ ...publishedEvent, capacity: null });
      repo.countSeatsTaken.mockResolvedValue(10_000);

      await expect(service.register(eventId, actor)).resolves.toMatchObject({
        status: "registered",
      });
      expect(repo.countSeatsTaken).not.toHaveBeenCalled();
    });

    it("takes the last seat, and refuses the next person with EVENT_FULL", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({ ...publishedEvent, capacity: 100 });
      repo.countSeatsTaken.mockResolvedValue(99);
      await expect(service.register(eventId, actor)).resolves.toMatchObject({
        status: "registered",
      });

      repo.countSeatsTaken.mockResolvedValue(100);
      repo.upsertRegistration.mockClear();

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        status: 409,
        code: "EVENT_FULL",
      });
      expect(repo.upsertRegistration).not.toHaveBeenCalled();
    });

    it("asks whether the person is a speaker on a free event too, because speakers take no seat there either", async () => {
      const { service, repo } = setupRegistrationService();

      await service.register(eventId, actor);

      expect(repo.isSpeakerOfEvent).toHaveBeenCalledWith(
        expect.anything(),
        userId,
        eventId,
      );
    });
  });

  describe("speakers take no seat (ticket kind complimentary)", () => {
    it("lets a speaker into a FULL paid event: no seat count, saved as complimentary", async () => {
      const { service, repo, tx } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({ ...paidEvent, capacity: 5 });
      repo.isSpeakerOfEvent.mockResolvedValue(true);
      repo.countSeatsTaken.mockResolvedValue(5);

      const registration = await service.register(eventId, actor);

      expect(registration).toMatchObject({
        status: "registered",
        reason: "complimentary_speaker",
        amount: 0,
      });
      expect(repo.countSeatsTaken).not.toHaveBeenCalled();
      expect(repo.upsertRegistration).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          status: "registered",
          ticketKind: "complimentary",
        }),
      );
    });

    it("lets a speaker into a FULL free event too", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({ ...publishedEvent, capacity: 5 });
      repo.isSpeakerOfEvent.mockResolvedValue(true);
      repo.countSeatsTaken.mockResolvedValue(5);

      await expect(service.register(eventId, actor)).resolves.toMatchObject({
        status: "registered",
      });
      expect(repo.countSeatsTaken).not.toHaveBeenCalled();
      expect(repo.upsertRegistration).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ ticketKind: "complimentary" }),
      );
    });

    it("still turns an ordinary guest away from a full event (409 EVENT_FULL), whoever is speaking", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({ ...publishedEvent, capacity: 5 });
      repo.isSpeakerOfEvent.mockResolvedValue(false);
      repo.countSeatsTaken.mockResolvedValue(5);

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "EVENT_FULL",
      });
      expect(repo.upsertRegistration).not.toHaveBeenCalled();
    });

    it("saves a paid guest's ticket as standard, so it takes a seat", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue(paidEvent);
      repo.isSpeakerOfEvent.mockResolvedValue(false);
      repo.upsertRegistration.mockResolvedValue({
        kind: "saved",
        registration: pendingRegistration,
      });

      await service.register(eventId, actor);

      expect(repo.upsertRegistration).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          status: "pending_payment",
          ticketKind: "standard",
        }),
      );
    });
  });

  describe("registering again", () => {
    it("answers 409 ALREADY_REGISTERED with a message that says so, and creates nothing", async () => {
      const { service, repo } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(heldRegistration);

      const failure = await service.register(eventId, actor).catch((e) => e);

      expect(failure).toBeInstanceOf(ConflictError);
      expect(failure).toMatchObject({
        status: 409,
        code: "ALREADY_REGISTERED",
        message: "You are already registered for this event",
      });
      expect(repo.upsertRegistration).not.toHaveBeenCalled();
    });

    it("says ALREADY_REGISTERED even when the event is now full", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({ ...publishedEvent, capacity: 1 });
      repo.findRegistration.mockResolvedValue(heldRegistration);
      repo.countSeatsTaken.mockResolvedValue(1);

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "ALREADY_REGISTERED",
      });
      expect(repo.countSeatsTaken).not.toHaveBeenCalled();
    });

    it("says ALREADY_REGISTERED even after registration has closed, not REGISTRATION_CLOSED", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationClosesAt: new Date(NOW.getTime() - HOUR),
      });
      repo.findRegistration.mockResolvedValue(heldRegistration);

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "ALREADY_REGISTERED",
      });
    });

    it("registers again after a cancellation, with the normal seat check", async () => {
      const { service, repo } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(cancelledRegistration);
      repo.lockEvent.mockResolvedValue({ ...publishedEvent, capacity: 1 });
      repo.countSeatsTaken.mockResolvedValue(1);

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "EVENT_FULL",
      });

      repo.countSeatsTaken.mockResolvedValue(0);
      await expect(service.register(eventId, actor)).resolves.toMatchObject({
        status: "registered",
      });
      expect(repo.upsertRegistration).toHaveBeenCalledTimes(1);
    });

    it("issues a new ticket code when registering again after a cancellation", async () => {
      const { service, repo, newTicketCode } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(cancelledRegistration);
      newTicketCode.mockReset().mockReturnValue("ESNEWCODE2");

      await service.register(eventId, actor);

      expect(repo.upsertRegistration.mock.calls[0][1].ticketCode).toBe(
        "ESNEWCODE2",
      );
      expect("ESNEWCODE2").not.toBe(cancelledRegistration.ticketCode);
    });

    it("answers ALREADY_REGISTERED when the insert finds the row already registered", async () => {
      const { service, repo } = setupRegistrationService();
      repo.upsertRegistration.mockResolvedValue({ kind: "already_registered" });

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        status: 409,
        code: "ALREADY_REGISTERED",
      });
    });
  });

  describe("the ticket code", () => {
    it("draws one code and saves it with a single insert", async () => {
      const { service, repo, newTicketCode } = setupRegistrationService();
      newTicketCode.mockReset().mockReturnValue("ESAAAAAAAA");
      repo.upsertRegistration.mockResolvedValue({
        kind: "saved",
        registration: { ...heldRegistration, ticketCode: "ESAAAAAAAA" },
      });

      const registration = await service.register(eventId, actor);

      expect(registration.ticketCode).toBe("ESAAAAAAAA");
      expect(newTicketCode).toHaveBeenCalledTimes(1);
      expect(repo.upsertRegistration).toHaveBeenCalledTimes(1);
    });

    it("answers TICKET_CODE_TAKEN (a 409) without retrying when the code is already taken", async () => {
      const { service, repo } = setupRegistrationService();
      repo.upsertRegistration.mockResolvedValue({ kind: "ticket_code_taken" });

      const failure = service.register(eventId, actor);

      await expect(failure).rejects.toBeInstanceOf(ConflictError);
      await expect(failure).rejects.toMatchObject({
        status: 409,
        code: "TICKET_CODE_TAKEN",
      });
      expect(repo.upsertRegistration).toHaveBeenCalledTimes(1);
    });
  });

  describe("which events can be registered for", () => {
    it("answers 404 for an event that does not exist", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue(null);

      await expect(service.register(eventId, actor)).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect(repo.upsertRegistration).not.toHaveBeenCalled();
    });

    it("answers 404 for a draft, so its existence is not revealed", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({ ...publishedEvent, status: "draft" });

      await expect(service.register(eventId, actor)).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect(repo.upsertRegistration).not.toHaveBeenCalled();
    });

    it("refuses a cancelled event with EVENT_CANCELLED", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        status: "cancelled",
        cancelledAt: NOW,
      });

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        status: 409,
        code: "EVENT_CANCELLED",
      });
    });

    it("refuses an event that has ended with EVENT_ENDED", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        startAt: new Date(NOW.getTime() - 5 * HOUR),
        endAt: new Date(NOW.getTime() - HOUR),
      });

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "EVENT_ENDED",
      });
    });

    it("refuses before registration opens with REGISTRATION_NOT_OPEN", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationOpensAt: new Date(NOW.getTime() + HOUR),
      });

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "REGISTRATION_NOT_OPEN",
      });
    });

    it("accepts a registration once the opening time has passed", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationOpensAt: new Date(NOW.getTime() - HOUR),
      });

      await expect(service.register(eventId, actor)).resolves.toMatchObject({
        status: "registered",
      });
    });

    it("refuses after the closing time with REGISTRATION_CLOSED", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationClosesAt: new Date(NOW.getTime() - HOUR),
      });

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "REGISTRATION_CLOSED",
      });
    });

    it("closes when the event starts if no closing time was set", async () => {
      const { service, repo } = setupRegistrationService();
      // Started an hour ago, ends in an hour: not over, but registration is closed.
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        startAt: new Date(NOW.getTime() - HOUR),
        endAt: new Date(NOW.getTime() + HOUR),
      });

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "REGISTRATION_CLOSED",
      });
    });
  });

  describe("the price", () => {
    it("gives a speaker of the event a complimentary ticket on a paid event, with no payment", async () => {
      const { service, repo, paymentHolds } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue(paidEvent);
      repo.isSpeakerOfEvent.mockResolvedValue(true);

      const registration = await service.register(eventId, actor);

      expect(registration).toMatchObject({
        status: "registered",
        amount: 0,
        currency: "INR",
        reason: "complimentary_speaker",
      });
      expect(paymentHolds.holdSeat).not.toHaveBeenCalled();
    });

    it("does not apply the seat limit to a complimentary ticket: a speaker is never turned away", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({ ...paidEvent, capacity: 5 });
      repo.isSpeakerOfEvent.mockResolvedValue(true);
      repo.countSeatsTaken.mockResolvedValue(5);

      await expect(service.register(eventId, actor)).resolves.toMatchObject({
        status: "registered",
      });
    });

    it("says ALREADY_REGISTERED on a paid event for a held ticket, without a price lookup", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue(paidEvent);
      repo.findRegistration.mockResolvedValue(heldRegistration);

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "ALREADY_REGISTERED",
      });
      expect(repo.isSpeakerOfEvent).not.toHaveBeenCalled();
    });
  });

  describe("a paid ticket: holding the seat", () => {
    /** A paid event where the upsert answers the registration as the seat hold stores it. */
    function setupPaid() {
      const ctx = setupRegistrationService();
      ctx.repo.lockEvent.mockResolvedValue(paidEvent);
      ctx.repo.upsertRegistration.mockResolvedValue({
        kind: "saved",
        registration: pendingRegistration,
      });
      return ctx;
    }

    it("holds the seat: a pending_payment registration plus a pending payment, no ticket yet", async () => {
      const { service, repo, tx, paymentHolds } = setupPaid();

      const registration = await service.register(eventId, actor);

      expect(repo.upsertRegistration).toHaveBeenCalledWith(tx, {
        eventId,
        userId,
        ticketCode: "ES7K3Q9PX2",
        at: NOW,
        status: "pending_payment",
        ticketKind: "standard",
      });
      expect(paymentHolds.holdSeat).toHaveBeenCalledWith(tx, {
        userId,
        organizerId: paidEvent.organizerId,
        eventRegistrationId: registrationId,
        itemAmount: 150_000,
        currency: "INR",
        at: NOW,
      });
      expect(registration).toMatchObject({
        status: "pending_payment",
        // No ticket until the webhook confirms the money: the code is withheld.
        ticketCode: null,
        reason: "paid",
        amount: 150_000,
        currency: "INR",
        payment: {
          id: heldPayment.id,
          expiresAt: heldPayment.expiresAt.toISOString(),
          itemAmount: 150_000,
          platformFeeAmount: 5_000,
          totalAmount: 155_000,
          currency: "INR",
        },
      });
      expect(() =>
        registrationResponseSchema.parse(registration),
      ).not.toThrow();
    });

    it("never takes the price from the client: it is the event's ticket price", async () => {
      const { service, paymentHolds } = setupPaid();

      await service.register(eventId, actor);

      expect(paymentHolds.holdSeat).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ itemAmount: paidEvent.ticketPrice }),
      );
    });

    it("counts the seats at this moment, so an unexpired hold counts and an ended one does not", async () => {
      const { service, repo, tx } = setupPaid();

      await service.register(eventId, actor);

      expect(repo.countSeatsTaken).toHaveBeenCalledWith(tx, eventId, NOW);
    });

    it("answers EVENT_FULL when every seat is taken or held, holding nothing", async () => {
      const { service, repo, paymentHolds } = setupPaid();
      repo.lockEvent.mockResolvedValue({ ...paidEvent, capacity: 5 });
      repo.countSeatsTaken.mockResolvedValue(5);

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "EVENT_FULL",
      });
      expect(repo.upsertRegistration).not.toHaveBeenCalled();
      expect(paymentHolds.holdSeat).not.toHaveBeenCalled();
    });

    it("lets the refusal of the hold through (the transaction rolls the registration back)", async () => {
      const { service, paymentHolds } = setupPaid();
      paymentHolds.holdSeat.mockRejectedValue(
        new ConflictError(
          "PLATFORM_FEE_NOT_SET",
          "Paid tickets are not available yet",
        ),
      );

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        status: 409,
        code: "PLATFORM_FEE_NOT_SET",
      });
    });

    it("refuses a closed registration before holding anything", async () => {
      const { service, repo, paymentHolds } = setupPaid();
      repo.lockEvent.mockResolvedValue({
        ...paidEvent,
        registrationClosesAt: new Date(NOW.getTime() - HOUR),
      });

      await expect(service.register(eventId, actor)).rejects.toMatchObject({
        code: "REGISTRATION_CLOSED",
      });
      expect(paymentHolds.holdSeat).not.toHaveBeenCalled();
    });

    it("holds the seat again for someone who cancelled before, on the same row", async () => {
      const { service, repo } = setupPaid();
      repo.findRegistration.mockResolvedValue(cancelledRegistration);

      const registration = await service.register(eventId, actor);

      expect(repo.upsertRegistration).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ status: "pending_payment" }),
      );
      expect(registration.status).toBe("pending_payment");
    });

    describe("when the person already holds a seat", () => {
      it("hands back the same hold, without a new registration, seat count or payment", async () => {
        const { service, repo, paymentHolds } = setupPaid();
        repo.findRegistration.mockResolvedValue(pendingRegistration);
        paymentHolds.findLiveHold.mockResolvedValue(heldPayment);

        const registration = await service.register(eventId, actor);

        expect(registration).toMatchObject({
          status: "pending_payment",
          ticketCode: null,
          payment: { id: heldPayment.id },
        });
        expect(repo.upsertRegistration).not.toHaveBeenCalled();
        expect(repo.countSeatsTaken).not.toHaveBeenCalled();
        expect(paymentHolds.holdSeat).not.toHaveBeenCalled();
      });

      it("hands it back even if their own hold takes the last seat", async () => {
        const { service, repo, paymentHolds } = setupPaid();
        repo.lockEvent.mockResolvedValue({ ...paidEvent, capacity: 1 });
        repo.countSeatsTaken.mockResolvedValue(1); // their own hold
        repo.findRegistration.mockResolvedValue(pendingRegistration);
        paymentHolds.findLiveHold.mockResolvedValue(heldPayment);

        await expect(service.register(eventId, actor)).resolves.toMatchObject({
          status: "pending_payment",
        });
      });

      it("honours the hold after registration closed, because it started earlier", async () => {
        const { service, repo, paymentHolds } = setupPaid();
        repo.lockEvent.mockResolvedValue({
          ...paidEvent,
          registrationClosesAt: new Date(NOW.getTime() - HOUR),
        });
        repo.findRegistration.mockResolvedValue(pendingRegistration);
        paymentHolds.findLiveHold.mockResolvedValue(heldPayment);

        await expect(service.register(eventId, actor)).resolves.toMatchObject({
          status: "pending_payment",
        });
      });

      it("does not honour it for a cancelled event or one that is over", async () => {
        const { service, repo, paymentHolds } = setupPaid();
        repo.findRegistration.mockResolvedValue(pendingRegistration);
        paymentHolds.findLiveHold.mockResolvedValue(heldPayment);

        repo.lockEvent.mockResolvedValue({ ...paidEvent, status: "cancelled" });
        await expect(service.register(eventId, actor)).rejects.toMatchObject({
          code: "EVENT_CANCELLED",
        });

        repo.lockEvent.mockResolvedValue({
          ...paidEvent,
          endAt: new Date(NOW.getTime() - HOUR),
        });
        await expect(service.register(eventId, actor)).rejects.toMatchObject({
          code: "EVENT_ENDED",
        });
      });

      it("holds the seat again on the same row when their earlier hold ran out", async () => {
        const { service, repo, tx, paymentHolds } = setupPaid();
        repo.findRegistration.mockResolvedValue(pendingRegistration);
        paymentHolds.findLiveHold.mockResolvedValue(null);

        const registration = await service.register(eventId, actor);

        // The row is still there as pending_payment: no upsert (it would find nothing to update).
        expect(repo.upsertRegistration).not.toHaveBeenCalled();
        expect(paymentHolds.holdSeat).toHaveBeenCalledWith(
          tx,
          expect.objectContaining({ eventRegistrationId: registrationId }),
        );
        expect(registration.status).toBe("pending_payment");
      });

      it("applies the seat limit to a hold that ran out, so it cannot take a seat that was filled", async () => {
        const { service, repo, paymentHolds } = setupPaid();
        repo.lockEvent.mockResolvedValue({ ...paidEvent, capacity: 5 });
        repo.countSeatsTaken.mockResolvedValue(5);
        repo.findRegistration.mockResolvedValue(pendingRegistration);
        paymentHolds.findLiveHold.mockResolvedValue(null);

        await expect(service.register(eventId, actor)).rejects.toMatchObject({
          code: "EVENT_FULL",
        });
        expect(paymentHolds.holdSeat).not.toHaveBeenCalled();
      });

      it("lets go of the hold and registers them for free when they became a speaker meanwhile", async () => {
        const { service, repo, tx, paymentHolds } = setupPaid();
        repo.findRegistration.mockResolvedValue(pendingRegistration);
        paymentHolds.findLiveHold.mockResolvedValue(null);
        repo.isSpeakerOfEvent.mockResolvedValue(true);
        repo.upsertRegistration.mockResolvedValue({
          kind: "saved",
          registration: heldRegistration,
        });

        const registration = await service.register(eventId, actor);

        expect(paymentHolds.releaseHold).toHaveBeenCalledWith(
          tx,
          registrationId,
        );
        expect(repo.cancelPendingRegistration).toHaveBeenCalledWith(
          tx,
          registrationId,
          NOW,
        );
        expect(repo.upsertRegistration).toHaveBeenCalledWith(
          tx,
          expect.objectContaining({ status: "registered" }),
        );
        expect(registration).toMatchObject({
          status: "registered",
          reason: "complimentary_speaker",
        });
        expect(paymentHolds.holdSeat).not.toHaveBeenCalled();
      });
    });
  });
});
