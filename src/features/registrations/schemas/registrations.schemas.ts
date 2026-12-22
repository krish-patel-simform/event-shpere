import { z } from "zod";
import { eventStatusEnum, registrationStatusEnum } from "../../../db/schemas";

// A uuid, not just a string: a malformed id would otherwise reach Postgres and become a 500.
// Kept local: a feature must not import another feature's schemas.
export const registrationEventParam = z.object({
  eventId: z.uuid("Event id must be a valid id"),
});

// Why the ticket costs what it costs: free event, a speaker's complimentary ticket, or paid for.
export const registrationReasonSchema = z.enum([
  "free",
  "complimentary_speaker",
  "paid",
]);
export type RegistrationReason = z.infer<typeof registrationReasonSchema>;

// The payment a seat is being held for (only while the registration is `pending_payment`): what
// the checkout page shows and until when. Cents. Never a Stripe id.
export const registrationPaymentSchema = z.object({
  id: z.uuid(),
  // The end of the seat hold: after it the seat is released and the buyer has to start again.
  expiresAt: z.iso.datetime(),
  // The ticket price, the platform fee on top, and what the buyer pays.
  itemAmount: z.number().int().positive(),
  platformFeeAmount: z.number().int().nonnegative(),
  totalAmount: z.number().int().positive(),
  currency: z.string().length(3),
});
export type RegistrationPaymentDto = z.infer<typeof registrationPaymentSchema>;

// The money going back for a CANCELLED ticket or seat that was paid for: the amount (cents: the
// price only when the user cancelled, price and fee when the organizer did) and whether Stripe has
// confirmed it yet. Only shown on a cancelled ticket or seat. Never a Stripe id.
export const registrationRefundSchema = z.object({
  amount: z.number().int().positive(),
  status: z.enum(["pending", "succeeded"]),
});
export type RegistrationRefundDto = z.infer<typeof registrationRefundSchema>;

//* POST /api/events/[eventId]/registrations: the signed-in user registers for the event.
// There is NO request body: the event comes from the URL and the user from the session, so the
// client can never register somebody else. No userId, status, ticketCode or price in the request.
// The response is the user's own ticket, so the ticket code is safe to send.
export const registrationResponseSchema = z.object({
  id: z.uuid(),
  eventId: z.uuid(),
  // Taken from the table's enum, so a status added later (pending_payment) is accepted for free.
  status: z.enum(registrationStatusEnum.enumValues),
  // null while the seat is held for a payment: there is no ticket (and no QR) until it is paid.
  ticketCode: z.string().min(1).nullable(),
  // Cents: 150000 = $1,500. The ticket price, without the platform fee; 0 for free tickets.
  amount: z.number().int().nonnegative(),
  currency: z.string().length(3),
  reason: registrationReasonSchema,
  registeredAt: z.iso.datetime(),
  // Set only while `status` is "pending_payment": the payment to finish. Absent or null otherwise.
  payment: registrationPaymentSchema.nullish(),
  // Set only on a CANCELLED ticket that was paid for: the refund and where it stands.
  refund: registrationRefundSchema.nullish(),
});
export type RegistrationDto = z.infer<typeof registrationResponseSchema>;
// A registration that has a ticket: its code is a string (status "registered").
export type TicketedRegistrationDto = RegistrationDto & { ticketCode: string };

//* GET /api/events/[eventId]/registrations/me: the signed-in user's own standing in ONE event.
// `registration` is null when they never registered (a normal answer, not a 404), and a
// cancelled one comes back with status "cancelled" so the page can offer "register again".
// `bookedSessionIds` are the sessions of this event they hold a seat in, so the event page and
// every session page of the event need only this one request.
export const myRegistrationResponseSchema = z.object({
  registration: registrationResponseSchema.nullable(),
  bookedSessionIds: z.array(z.uuid()),
  // The sessions whose paid seat the user is paying for right now (held, not booked yet), each
  // with the payment to finish. Absent means none.
  pendingSessionBookings: z
    .array(
      z.object({ sessionId: z.uuid(), payment: registrationPaymentSchema }),
    )
    .optional(),
});
export type MyRegistrationDto = z.infer<typeof myRegistrationResponseSchema>;

//* GET /api/me/registrations: every event the signed-in user registered for, one page ("My tickets").
// No user id anywhere: whose tickets these are comes from the login.

// Which tickets: by the registration's status. Cancelled ones are included by default so a
// cancelled ticket stays visible, with "register again" on the page.
export const myRegistrationStatusFilters = [
  "all",
  "registered",
  "cancelled",
] as const;

// Which events: by when the EVENT ends, not by the registration.
export const myRegistrationWhenFilters = ["upcoming", "past", "all"] as const;

export const myRegistrationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(myRegistrationStatusFilters).default("all"),
  // "upcoming" lists the soonest event first; "past" and "all" the most recent first.
  when: z.enum(myRegistrationWhenFilters).default("upcoming"),
  // Searches the event's title, the ticket code and the venue's name or city. Trimmed and capped,
  // so a pasted essay never reaches the database; empty means "no search".
  search: z.string().trim().max(100).optional(),
});
export type MyRegistrationListQuery = z.infer<
  typeof myRegistrationListQuerySchema
>;

// The event half of a ticket card, from Postgres only: the cover image lives in the CMS, so the
// page asks the event routes for it. `status` is the EVENT's, so a cancelled event can say so.
export const myTicketEventSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1),
  title: z.string().min(1),
  status: z.enum(eventStatusEnum.enumValues),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  timezone: z.string().min(1),
  /** Cancelling stops here, or at `startAt` when null (the same rule as route 3). */
  registrationClosesAt: z.iso.datetime().nullable(),
  venueName: z.string().nullable(),
  venueCity: z.string().nullable(),
});

export const myTicketSchema = z.object({
  registration: registrationResponseSchema,
  event: myTicketEventSchema,
  // Sessions of this event the user holds a seat in (0 once the registration is cancelled).
  bookedSessionCount: z.number().int().min(0),
});
export type MyTicketDto = z.infer<typeof myTicketSchema>;

export const myTicketListResponseSchema = z.array(myTicketSchema);

// Both ids are uuids, not just strings: a malformed id would otherwise reach Postgres and become a 500.
export const sessionBookingParam = z.object({
  eventId: z.uuid("Event id must be a valid id"),
  sessionId: z.uuid("Session id must be a valid id"),
});

//* POST /api/events/[eventId]/sessions/[sessionId]/registrations: the signed-in user books a seat.
// There is NO request body: the event and session come from the URL and the user from the
// session, so the client can never book a seat for somebody else.
// The response is the user's own booking: no user id, no `cancelledAt`.
export const sessionBookingResponseSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  // Taken from the table's enum, like the event registration.
  status: z.enum(registrationStatusEnum.enumValues),
  registeredAt: z.iso.datetime(),
  // Set only while `status` is "pending_payment": the payment to finish (a paid session seat is
  // held, not booked, until the verified webhook confirms the money). Absent or null otherwise.
  payment: registrationPaymentSchema.nullish(),
  // Set only on a CANCELLED seat that was paid for: the refund and where it stands.
  refund: registrationRefundSchema.nullish(),
});
export type SessionBookingDto = z.infer<typeof sessionBookingResponseSchema>;
