import { ConflictError, NotFoundError } from "../../../../core/http/errors";
import {
  actor,
  cancelledRegistration,
  eventId,
  heldRegistration,
  NOW,
  publishedEvent,
  setupRegistrationService,
  userId,
} from "../../__fixtures__/registration-service";
import { myRegistrationResponseSchema } from "../../schemas/registrations.schemas";

// Empty factory: the DB client and env are never loaded.
jest.mock("../registration.repository", () => ({}));

const HOUR = 60 * 60 * 1000;

/** A user who holds a registration: the one cancel works on. */
function setupHolder() {
  const ctx = setupRegistrationService();
  ctx.repo.findRegistration.mockResolvedValue(heldRegistration);
  return ctx;
}

describe("registrationService.cancelMyRegistration", () => {
  describe("cancelling", () => {
    it("cancels the user's registration and answers it as cancelled, with no sessions left", async () => {
      const { service, repo, tx } = setupHolder();

      const result = await service.cancelMyRegistration(eventId, actor);

      expect(repo.findRegistration).toHaveBeenCalledWith(tx, eventId, userId);
      expect(repo.cancelRegistration).toHaveBeenCalledWith(
        tx,
        heldRegistration.id,
        NOW,
      );
      expect(result.registration).toMatchObject({
        eventId,
        status: "cancelled",
        amount: 0,
        currency: "INR",
        reason: "free",
      });
      expect(result.bookedSessionIds).toEqual([]);
    });

    it("tells the person their registration was cancelled, in the same transaction, then queues it after the commit", async () => {
      const { service, tx, notifications } = setupHolder();
      const result = { id: "notification-1", channels: ["in_app", "push"] };
      notifications.notify.mockResolvedValue(result);

      await service.cancelMyRegistration(eventId, actor);

      expect(notifications.notify).toHaveBeenCalledTimes(1);
      expect(notifications.notify).toHaveBeenCalledWith(
        {
          userId,
          type: "registration_cancelled",
          title: `Your registration for ${publishedEvent.title} was cancelled.`,
          body: "Nothing was charged, so there is nothing to refund.",
          eventId,
          registrationId: heldRegistration.id,
        },
        tx,
      );
      expect(notifications.dispatch).toHaveBeenCalledWith([result]);
      expect(notifications.notify.mock.invocationCallOrder[0]).toBeLessThan(
        notifications.dispatch.mock.invocationCallOrder[0],
      );
    });

    it("says a refund is on its way when the cancel owes one", async () => {
      const { service, repo, paymentRefunds, notifications } = setupHolder();
      repo.findPaymentsEndedByTicketCancel.mockResolvedValue([{ id: "p1" }]);
      paymentRefunds.queueUserCancel.mockResolvedValue([{ id: "rf_1" }]);

      await service.cancelMyRegistration(eventId, actor);

      expect(notifications.notify).toHaveBeenCalledWith(
        expect.objectContaining({ body: "Your refund is on its way." }),
        expect.anything(),
      );
    });

    it("tells nobody when the registration was already cancelled (cancelling twice is harmless)", async () => {
      const { service, repo, notifications } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(cancelledRegistration);

      await service.cancelMyRegistration(eventId, actor);

      expect(notifications.notify).not.toHaveBeenCalled();
      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("tells nobody, and queues nothing, when the cancel is refused", async () => {
      const { service, repo, notifications } = setupHolder();
      repo.hasCheckIn.mockResolvedValue(true);

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).rejects.toMatchObject({ code: "ALREADY_CHECKED_IN" });

      expect(notifications.notify).not.toHaveBeenCalled();
      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("cancels the user's seats in the event's sessions too", async () => {
      const { service, repo, tx } = setupHolder();

      await service.cancelMyRegistration(eventId, actor);

      expect(repo.cancelSessionBookings).toHaveBeenCalledWith(
        tx,
        eventId,
        userId,
        NOW,
      );
    });

    it("takes every session of the event out of the person's agenda, in the same transaction", async () => {
      const { service, agenda, tx } = setupHolder();

      await service.cancelMyRegistration(eventId, actor);

      expect(agenda.dropEventSessionsAfterTicketCancel).toHaveBeenCalledTimes(
        1,
      );
      expect(agenda.dropEventSessionsAfterTicketCancel).toHaveBeenCalledWith(
        eventId,
        actor,
        tx,
      );
    });

    it("then deletes the Google Calendar events of that event's sessions", async () => {
      const { service, calendar } = setupHolder();

      await service.cancelMyRegistration(eventId, actor);

      expect(calendar.removeEventEvents).toHaveBeenCalledTimes(1);
      expect(calendar.removeEventEvents).toHaveBeenCalledWith(actor, eventId);
    });

    it("leaves Google alone when there is nothing to cancel", async () => {
      const { service, calendar } = setupRegistrationService();

      await service.cancelMyRegistration(eventId, actor).catch(() => undefined);

      expect(calendar.removeEventEvents).not.toHaveBeenCalled();
    });

    it("locks the event first and does everything in one transaction", async () => {
      const { service, repo, tx } = setupHolder();

      await service.cancelMyRegistration(eventId, actor);

      expect(repo.transaction).toHaveBeenCalledTimes(1);
      expect(repo.lockEvent).toHaveBeenCalledWith(tx, eventId);
      const [lock] = repo.lockEvent.mock.invocationCallOrder;
      const [cancel] = repo.cancelRegistration.mock.invocationCallOrder;
      const [bookings] = repo.cancelSessionBookings.mock.invocationCallOrder;
      expect(lock).toBeLessThan(cancel);
      expect(cancel).toBeLessThan(bookings);
    });

    it("answers a body that matches the response schema and hides the user and internal dates", async () => {
      const { service } = setupHolder();

      const result = await service.cancelMyRegistration(eventId, actor);

      expect(() => myRegistrationResponseSchema.parse(result)).not.toThrow();
      expect(result.registration).not.toHaveProperty("userId");
      expect(result.registration).not.toHaveProperty("cancelledAt");
      expect(result.registration).not.toHaveProperty("updatedAt");
    });

    it("shows a cancelled ticket on a paid event as complimentary: there is nothing to refund", async () => {
      const { service, repo } = setupHolder();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        ticketPrice: 150_000,
      });

      const result = await service.cancelMyRegistration(eventId, actor);

      expect(result.registration).toMatchObject({
        status: "cancelled",
        amount: 0,
        reason: "complimentary_speaker",
      });
    });
  });

  describe("who can cancel what", () => {
    it("answers 404 when the user has no registration, and writes nothing", async () => {
      const { service, repo } = setupRegistrationService();

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(repo.cancelRegistration).not.toHaveBeenCalled();
      expect(repo.cancelSessionBookings).not.toHaveBeenCalled();
    });

    it("leaves the agenda alone when there is nothing to cancel", async () => {
      const { service, agenda } = setupRegistrationService();

      await service.cancelMyRegistration(eventId, actor).catch(() => undefined);

      expect(agenda.dropEventSessionsAfterTicketCancel).not.toHaveBeenCalled();
    });

    it("answers 404 for an event that does not exist", async () => {
      const { service, repo } = setupHolder();
      repo.lockEvent.mockResolvedValue(null);

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(repo.cancelRegistration).not.toHaveBeenCalled();
    });

    it("only ever looks at the signed-in user's registration", async () => {
      const { service, repo, tx } = setupHolder();

      await service.cancelMyRegistration(eventId, actor);

      expect(repo.findRegistration).toHaveBeenCalledTimes(1);
      expect(repo.findRegistration).toHaveBeenCalledWith(tx, eventId, userId);
    });
  });

  describe("cancelling twice", () => {
    it("answers the cancelled registration again and writes nothing", async () => {
      const { service, repo } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(cancelledRegistration);

      const result = await service.cancelMyRegistration(eventId, actor);

      expect(result.registration?.status).toBe("cancelled");
      expect(result.bookedSessionIds).toEqual([]);
      expect(repo.hasCheckIn).not.toHaveBeenCalled();
      expect(repo.cancelRegistration).not.toHaveBeenCalled();
      expect(repo.cancelSessionBookings).not.toHaveBeenCalled();
    });

    it("answers it even after the event was cancelled, which already cancelled everyone", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        status: "cancelled",
        cancelledAt: NOW,
      });
      repo.findRegistration.mockResolvedValue(cancelledRegistration);

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).resolves.toMatchObject({
        registration: { status: "cancelled" },
      });
    });

    it("answers it even after registration has closed", async () => {
      const { service, repo } = setupRegistrationService();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationClosesAt: new Date(NOW.getTime() - HOUR),
      });
      repo.findRegistration.mockResolvedValue(cancelledRegistration);

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).resolves.toMatchObject({ registration: { status: "cancelled" } });
    });
  });

  describe("until registration closes", () => {
    it("may cancel while registration is still open", async () => {
      const { service, repo } = setupHolder();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationClosesAt: new Date(NOW.getTime() + HOUR),
      });

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).resolves.toMatchObject({ registration: { status: "cancelled" } });
    });

    it("may not cancel after the closing time: CANCELLATION_CLOSED, and nothing is written", async () => {
      const { service, repo } = setupHolder();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationClosesAt: new Date(NOW.getTime() - HOUR),
      });

      const failure = await service
        .cancelMyRegistration(eventId, actor)
        .catch((error) => error);

      expect(failure).toBeInstanceOf(ConflictError);
      expect(failure).toMatchObject({
        status: 409,
        code: "CANCELLATION_CLOSED",
      });
      expect(repo.cancelRegistration).not.toHaveBeenCalled();
      expect(repo.cancelSessionBookings).not.toHaveBeenCalled();
    });

    it("closes when the event starts if no closing time was set", async () => {
      const { service, repo } = setupHolder();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        startAt: new Date(NOW.getTime() - HOUR),
        endAt: new Date(NOW.getTime() + HOUR),
      });

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).rejects.toMatchObject({ code: "CANCELLATION_CLOSED" });
    });

    it("refuses at the exact closing moment, as registering does", async () => {
      const { service, repo } = setupHolder();
      repo.lockEvent.mockResolvedValue({
        ...publishedEvent,
        registrationClosesAt: NOW,
      });

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).rejects.toMatchObject({ code: "CANCELLATION_CLOSED" });
    });
  });

  describe("after check-in", () => {
    it("refuses with ALREADY_CHECKED_IN and writes nothing", async () => {
      const { service, repo, tx } = setupHolder();
      repo.hasCheckIn.mockResolvedValue(true);

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).rejects.toMatchObject({ status: 409, code: "ALREADY_CHECKED_IN" });
      expect(repo.hasCheckIn).toHaveBeenCalledWith(tx, heldRegistration.id);
      expect(repo.cancelRegistration).not.toHaveBeenCalled();
      expect(repo.cancelSessionBookings).not.toHaveBeenCalled();
    });
  });

  describe("a paid ticket", () => {
    const payment = {
      id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
      status: "pending" as const,
      itemAmount: 150_000,
      platformFeeAmount: 5_000,
      totalAmount: 155_000,
      currency: "INR",
      expiresAt: new Date(NOW.getTime() + 15 * 60 * 1000),
    };

    it("refuses to cancel a seat that is held for a payment (that is done from the payment side, so Stripe is told too)", async () => {
      const { service, repo } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue({
        ...heldRegistration,
        status: "pending_payment",
      });
      repo.findLatestPayment.mockResolvedValue(payment);

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).rejects.toMatchObject({ status: 409, code: "PAYMENT_PENDING" });
      expect(repo.cancelRegistration).not.toHaveBeenCalled();
      expect(repo.cancelPendingRegistration).not.toHaveBeenCalled();
    });

    const paidPayment = {
      ...payment,
      status: "succeeded" as const,
      refundedAmount: 0,
      pendingRefundAmount: null,
    };
    const refundRow = {
      id: "refund-1",
      paymentId: payment.id,
      amount: 150_000,
      reason: "user_cancelled",
      status: "pending",
    };

    /** A person who paid for their ticket: the cancel owes the price back. */
    function setupPaidCancel() {
      const ctx = setupHolder();
      ctx.repo.findLatestPayment
        .mockResolvedValueOnce(paidPayment)
        // Read again after the debt was written: it shows the refund that is on its way.
        .mockResolvedValueOnce({
          ...paidPayment,
          pendingRefundAmount: 150_000,
        });
      ctx.repo.findPaymentsEndedByTicketCancel.mockResolvedValue([
        { id: payment.id, itemAmount: 150_000, status: "succeeded" },
      ]);
      ctx.paymentRefunds.queueUserCancel.mockResolvedValue([refundRow]);
      return ctx;
    }

    it("cancels a PAID ticket and owes the buyer the PRICE back, written in the same transaction", async () => {
      const { service, repo, tx, paymentRefunds } = setupPaidCancel();

      const result = await service.cancelMyRegistration(eventId, actor);

      expect(repo.findPaymentsEndedByTicketCancel).toHaveBeenCalledWith(tx, {
        eventId,
        userId,
        eventRegistrationId: heldRegistration.id,
      });
      expect(paymentRefunds.queueUserCancel).toHaveBeenCalledWith(tx, [
        { id: payment.id, itemAmount: 150_000, status: "succeeded" },
      ]);
      expect(result.registration).toMatchObject({
        status: "cancelled",
        refund: { amount: 150_000, status: "pending" },
      });
      expect(() => myRegistrationResponseSchema.parse(result)).not.toThrow();
    });

    it("sends the refund to Stripe only AFTER the transaction, never inside it", async () => {
      const { service, repo, tx, paymentRefunds } = setupPaidCancel();
      let committed = false;
      repo.transaction.mockImplementationOnce(async (work) => {
        const value = await work(tx);
        committed = true;
        return value;
      });
      paymentRefunds.sendRefunds.mockImplementation(async () => {
        expect(committed).toBe(true);
        return {
          found: 1,
          requested: 1,
          confirmed: 0,
          failed: 0,
          waiting: 0,
          errors: 0,
        };
      });

      await service.cancelMyRegistration(eventId, actor);

      expect(paymentRefunds.sendRefunds).toHaveBeenCalledWith(["refund-1"]);
    });

    it("reads what the cancel ends BEFORE the seats are cancelled, so the paid seats are found", async () => {
      const { service, repo } = setupPaidCancel();

      await service.cancelMyRegistration(eventId, actor);

      const [read] =
        repo.findPaymentsEndedByTicketCancel.mock.invocationCallOrder;
      const [cancel] = repo.cancelRegistration.mock.invocationCallOrder;
      const [seats] = repo.cancelSessionBookings.mock.invocationCallOrder;
      expect(read).toBeLessThan(cancel);
      expect(read).toBeLessThan(seats);
    });

    it("owes the price of every PAID session seat cancelled with the ticket too", async () => {
      const { service, repo, tx, paymentRefunds } = setupPaidCancel();
      const seatPayment = {
        id: "pay-seat",
        itemAmount: 49_900,
        status: "succeeded",
      };
      repo.findPaymentsEndedByTicketCancel.mockResolvedValue([
        { id: payment.id, itemAmount: 150_000, status: "succeeded" },
        seatPayment,
      ]);

      await service.cancelMyRegistration(eventId, actor);

      expect(paymentRefunds.queueUserCancel).toHaveBeenCalledWith(
        tx,
        expect.arrayContaining([seatPayment]),
      );
    });

    it("sends nothing and shows no refund for a free ticket", async () => {
      const { service, paymentRefunds } = setupHolder();

      const result = await service.cancelMyRegistration(eventId, actor);

      expect(paymentRefunds.sendRefunds).not.toHaveBeenCalled();
      expect(result.registration).toMatchObject({
        status: "cancelled",
        refund: null,
      });
    });

    it("no longer refuses a paid ticket or a paid seat: the old 409 is gone", async () => {
      const { service } = setupPaidCancel();

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).resolves.toMatchObject({ registration: { status: "cancelled" } });
    });

    it("shows a refund that was confirmed on an already cancelled ticket", async () => {
      const { service, repo } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(cancelledRegistration);
      repo.findLatestPayment.mockResolvedValue({
        ...payment,
        status: "partially_refunded",
        refundedAmount: 150_000,
        pendingRefundAmount: null,
      });

      const result = await service.cancelMyRegistration(eventId, actor);

      expect(result.registration).toMatchObject({
        status: "cancelled",
        refund: { amount: 150_000, status: "succeeded" },
      });
    });

    it("lets go of the session seats the person is still paying for, in the same transaction", async () => {
      const { service, repo, tx } = setupHolder();

      await service.cancelMyRegistration(eventId, actor);

      expect(repo.releaseSessionHolds).toHaveBeenCalledWith(
        tx,
        eventId,
        userId,
        NOW,
      );
      const [bookings] = repo.cancelSessionBookings.mock.invocationCallOrder;
      const [holds] = repo.releaseSessionHolds.mock.invocationCallOrder;
      expect(bookings).toBeLessThan(holds);
    });

    it("answers an already cancelled registration again, whatever its old payment", async () => {
      const { service, repo } = setupRegistrationService();
      repo.findRegistration.mockResolvedValue(cancelledRegistration);
      repo.findLatestPayment.mockResolvedValue({
        ...payment,
        status: "refunded" as never,
      });

      const result = await service.cancelMyRegistration(eventId, actor);

      expect(result.registration).toMatchObject({
        status: "cancelled",
        reason: "paid",
        payment: null,
      });
    });
  });

  describe("when the registration changed under it", () => {
    it("answers 409 REGISTRATION_CHANGED and does not touch the session seats", async () => {
      const { service, repo } = setupHolder();
      repo.cancelRegistration.mockResolvedValue(null);

      await expect(
        service.cancelMyRegistration(eventId, actor),
      ).rejects.toMatchObject({ code: "REGISTRATION_CHANGED" });
      expect(repo.cancelSessionBookings).not.toHaveBeenCalled();
    });
  });
});
