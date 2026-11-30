import {
  cancelledRegistration,
  heldRegistration,
} from "../../__fixtures__/registration-service";
import { heldTicketPrice, toRegistrationDto } from "../registration.dto";

// Empty factory: the fixtures load the service, which must not load the DB client.
jest.mock("../registration.repository", () => ({}));

describe("heldTicketPrice", () => {
  it("is free on a free event", () => {
    expect(heldTicketPrice({ ticketPrice: 0, currency: "INR" })).toEqual({
      amount: 0,
      currency: "INR",
      reason: "free",
    });
  });

  it("is complimentary on a paid event: nobody has paid yet, so a held ticket was a gift", () => {
    expect(heldTicketPrice({ ticketPrice: 150_000, currency: "INR" })).toEqual({
      amount: 0,
      currency: "INR",
      reason: "complimentary_speaker",
    });
  });

  it("keeps the event's currency", () => {
    expect(heldTicketPrice({ ticketPrice: 0, currency: "USD" }).currency).toBe(
      "USD",
    );
  });
});

describe("toRegistrationDto", () => {
  const price = { amount: 0, currency: "INR", reason: "free" } as const;

  it("copies the ticket field by field with the date as an ISO string", () => {
    expect(toRegistrationDto(heldRegistration, price)).toEqual({
      id: heldRegistration.id,
      eventId: heldRegistration.eventId,
      status: "registered",
      ticketCode: heldRegistration.ticketCode,
      amount: 0,
      currency: "INR",
      reason: "free",
      registeredAt: "2026-11-01T08:00:00.000Z",
      payment: null,
      refund: null,
    });
  });

  describe("the refund of a cancelled ticket", () => {
    const cancelled = { ...heldRegistration, status: "cancelled" as const };
    const paid = {
      id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
      status: "succeeded" as const,
      itemAmount: 150_000,
      platformFeeAmount: 5_000,
      totalAmount: 155_000,
      currency: "INR",
      expiresAt: new Date("2026-11-02T10:15:00.000Z"),
    };
    const price = { amount: 150_000, currency: "INR", reason: "paid" as const };

    it("shows a refund that is owed and not confirmed yet as pending", () => {
      expect(
        toRegistrationDto(cancelled, price, {
          ...paid,
          refundedAmount: 0,
          pendingRefundAmount: 150_000,
        }).refund,
      ).toEqual({ amount: 150_000, status: "pending" });
    });

    it("shows money that went back as succeeded, with the amount refunded", () => {
      expect(
        toRegistrationDto(cancelled, price, {
          ...paid,
          status: "partially_refunded",
          refundedAmount: 150_000,
          pendingRefundAmount: null,
        }).refund,
      ).toEqual({ amount: 150_000, status: "succeeded" });
    });

    it("shows no refund when nothing was paid back or is owed", () => {
      expect(toRegistrationDto(cancelled, price, paid).refund).toBeNull();
      expect(toRegistrationDto(cancelled, price, null).refund).toBeNull();
    });

    it("never shows a refund on a ticket that still stands", () => {
      expect(
        toRegistrationDto(heldRegistration, price, {
          ...paid,
          refundedAmount: 150_000,
        }).refund,
      ).toBeNull();
    });
  });

  describe("while the seat is held for a payment", () => {
    const payment = {
      id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
      status: "pending" as const,
      itemAmount: 150_000,
      platformFeeAmount: 5_000,
      totalAmount: 155_000,
      currency: "INR",
      expiresAt: new Date("2026-11-02T10:15:00.000Z"),
    };
    const pending = { ...heldRegistration, status: "pending_payment" as const };

    it("withholds the ticket code and sends the payment to finish, without any Stripe id", () => {
      const dto = toRegistrationDto(
        pending,
        heldTicketPrice({ ticketPrice: 150_000, currency: "INR" }, payment),
        payment,
      );

      expect(dto).toMatchObject({
        status: "pending_payment",
        ticketCode: null,
        reason: "paid",
        amount: 150_000,
        payment: {
          id: payment.id,
          expiresAt: "2026-11-02T10:15:00.000Z",
          itemAmount: 150_000,
          platformFeeAmount: 5_000,
          totalAmount: 155_000,
          currency: "INR",
        },
      });
      expect(JSON.stringify(dto)).not.toContain(heldRegistration.ticketCode);
      expect(dto.payment).not.toHaveProperty("stripePaymentIntentId");
    });

    it("sends no payment once the ticket is registered, even when one is given", () => {
      const dto = toRegistrationDto(
        heldRegistration,
        heldTicketPrice({ ticketPrice: 150_000, currency: "INR" }, payment),
        { ...payment, status: "succeeded" },
      );

      expect(dto).toMatchObject({
        status: "registered",
        ticketCode: heldRegistration.ticketCode,
        reason: "paid",
        payment: null,
      });
    });
  });

  it("never carries the user, the cancellation time or the update time", () => {
    const dto = toRegistrationDto(cancelledRegistration, price);

    expect(dto.status).toBe("cancelled");
    expect(dto).not.toHaveProperty("userId");
    expect(dto).not.toHaveProperty("cancelledAt");
    expect(dto).not.toHaveProperty("updatedAt");
  });
});
