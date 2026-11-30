import {
  actor,
  cancelledRegistration,
  eventId,
  heldPayment,
  heldRegistration,
  NOW,
  publishedEvent,
  setupRegistrationService,
  userId,
} from "../../__fixtures__/registration-service";
import { myRegistrationResponseSchema } from "../../schemas/registrations.schemas";

// Empty factory: the DB client and env are never loaded.
jest.mock("../registration.repository", () => ({}));

const sessionA = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const sessionB = "7b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e";

/** What the repository finds for a registration: the row plus the event's price fields. */
const found = (
  registration = heldRegistration,
  ticketPrice = 0,
  payment: unknown = null,
) => ({
  registration,
  event: { ticketPrice, currency: publishedEvent.currency },
  payment,
});

describe("registrationService.getMyRegistration", () => {
  it("answers null and no sessions for someone who never registered", async () => {
    const { service, repo } = setupRegistrationService();

    const result = await service.getMyRegistration(eventId, actor);

    expect(result).toEqual({ registration: null, bookedSessionIds: [] });
    expect(repo.findBookedSessionIds).not.toHaveBeenCalled();
  });

  it("only ever asks about the signed-in user", async () => {
    const { service, repo } = setupRegistrationService();

    await service.getMyRegistration(eventId, actor);

    expect(repo.findOwnRegistration).toHaveBeenCalledWith(eventId, userId);
  });

  it("answers a seat held for a payment: no ticket code, the payment to finish, and no session seats", async () => {
    const { service, repo } = setupRegistrationService();
    const expiresAt = new Date("2026-11-02T10:15:00.000Z");
    repo.findOwnRegistration.mockResolvedValue(
      found({ ...heldRegistration, status: "pending_payment" }, 150_000, {
        id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
        status: "pending",
        itemAmount: 150_000,
        platformFeeAmount: 5_000,
        totalAmount: 155_000,
        currency: "INR",
        expiresAt,
      }),
    );

    const result = await service.getMyRegistration(eventId, actor);

    expect(result.registration).toMatchObject({
      status: "pending_payment",
      ticketCode: null,
      reason: "paid",
      amount: 150_000,
      payment: {
        totalAmount: 155_000,
        expiresAt: "2026-11-02T10:15:00.000Z",
      },
    });
    // The seats of a registration that is not confirmed are not looked up.
    expect(repo.findBookedSessionIds).not.toHaveBeenCalled();
    expect(() => myRegistrationResponseSchema.parse(result)).not.toThrow();
  });

  it("prices a paid, confirmed ticket as paid, with no payment object any more", async () => {
    const { service, repo } = setupRegistrationService();
    repo.findOwnRegistration.mockResolvedValue(
      found(heldRegistration, 150_000, {
        id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
        status: "succeeded",
        itemAmount: 150_000,
        platformFeeAmount: 5_000,
        totalAmount: 155_000,
        currency: "INR",
        expiresAt: new Date("2026-11-02T10:15:00.000Z"),
      }),
    );

    const result = await service.getMyRegistration(eventId, actor);

    expect(result.registration).toMatchObject({
      status: "registered",
      reason: "paid",
      amount: 150_000,
      payment: null,
    });
  });

  it("answers the user's ticket and the sessions they hold a seat in", async () => {
    const { service, repo } = setupRegistrationService();
    repo.findOwnRegistration.mockResolvedValue(found());
    repo.findBookedSessionIds.mockResolvedValue([sessionA, sessionB]);

    const result = await service.getMyRegistration(eventId, actor);

    expect(repo.findBookedSessionIds).toHaveBeenCalledWith(eventId, userId);
    expect(result.registration).toMatchObject({
      eventId,
      status: "registered",
      ticketCode: heldRegistration.ticketCode,
      amount: 0,
      currency: "INR",
      reason: "free",
    });
    expect(result.bookedSessionIds).toEqual([sessionA, sessionB]);
  });

  it("answers a body that matches the response schema and hides the user and internal dates", async () => {
    const { service, repo } = setupRegistrationService();
    repo.findOwnRegistration.mockResolvedValue(found());
    repo.findBookedSessionIds.mockResolvedValue([sessionA]);

    const result = await service.getMyRegistration(eventId, actor);

    expect(() => myRegistrationResponseSchema.parse(result)).not.toThrow();
    expect(result.registration).not.toHaveProperty("userId");
    expect(result.registration).not.toHaveProperty("cancelledAt");
    expect(result.registration).not.toHaveProperty("updatedAt");
  });

  it("shows a ticket on a paid event as complimentary, the only way in without paying so far", async () => {
    const { service, repo } = setupRegistrationService();
    repo.findOwnRegistration.mockResolvedValue(
      found(heldRegistration, 150_000),
    );

    const result = await service.getMyRegistration(eventId, actor);

    expect(result.registration).toMatchObject({
      amount: 0,
      reason: "complimentary_speaker",
    });
  });

  it("lists the paid seats the person is still paying for, with the payment to finish", async () => {
    const { service, repo } = setupRegistrationService();
    repo.findOwnRegistration.mockResolvedValue(found());
    repo.findBookedSessionIds.mockResolvedValue([sessionA]);
    repo.findHeldSessionSeats.mockResolvedValue([
      { sessionId: sessionB, payment: heldPayment },
    ]);

    const result = await service.getMyRegistration(eventId, actor);

    // Held, not booked: the seat is NOT in bookedSessionIds.
    expect(result.bookedSessionIds).toEqual([sessionA]);
    expect(result.pendingSessionBookings).toEqual([
      {
        sessionId: sessionB,
        payment: {
          id: heldPayment.id,
          expiresAt: heldPayment.expiresAt.toISOString(),
          itemAmount: heldPayment.itemAmount,
          platformFeeAmount: heldPayment.platformFeeAmount,
          totalAmount: heldPayment.totalAmount,
          currency: heldPayment.currency,
        },
      },
    ]);
    expect(() => myRegistrationResponseSchema.parse(result)).not.toThrow();
    // Only the signed-in user's seats, at the server's clock.
    expect(repo.findHeldSessionSeats).toHaveBeenCalledWith(
      eventId,
      userId,
      NOW,
    );
  });

  it("answers no held seats for a cancelled registration, without looking them up", async () => {
    const { service, repo } = setupRegistrationService();
    repo.findOwnRegistration.mockResolvedValue(found(cancelledRegistration));

    const result = await service.getMyRegistration(eventId, actor);

    expect(result.pendingSessionBookings).toEqual([]);
    expect(repo.findHeldSessionSeats).not.toHaveBeenCalled();
  });

  it("answers a cancelled registration as cancelled, without looking up sessions", async () => {
    const { service, repo } = setupRegistrationService();
    repo.findOwnRegistration.mockResolvedValue(found(cancelledRegistration));

    const result = await service.getMyRegistration(eventId, actor);

    expect(result.registration?.status).toBe("cancelled");
    expect(result.bookedSessionIds).toEqual([]);
    expect(repo.findBookedSessionIds).not.toHaveBeenCalled();
  });

  it("is not a transaction: it only reads", async () => {
    const { service, repo } = setupRegistrationService();
    repo.findOwnRegistration.mockResolvedValue(found());

    await service.getMyRegistration(eventId, actor);

    expect(repo.transaction).not.toHaveBeenCalled();
    expect(repo.upsertRegistration).not.toHaveBeenCalled();
  });
});
