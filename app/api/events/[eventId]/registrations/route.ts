import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { created, parseInput, route } from "@/src/core/http";
import {
  registrationEventParam,
  registrationResponseSchema,
} from "@/src/features/registrations";
import { registrationService } from "@/src/features/registrations/server";

// The signed-in user registers for the event. No body: the event is in the URL and the user is
// the session's, so nobody can register someone else. 201 with the new ticket. Registering twice
// is a 409 ALREADY_REGISTERED ("You are already registered for this event"); their ticket is
// `GET .../registrations/me`. A draft or unknown event is a 404; a cancelled, over, not-yet-open,
// closed or full event is a 409 that names the rule. A free event (or a speaker's complimentary
// ticket) answers a `registered` ticket. A PAID event answers `pending_payment`: the seat is held
// for 15 minutes, there is no ticket code yet, and `payment` says what to pay and until when. The
// ticket is only issued by the payment webhook. A paid event can also be refused with 409
// ORGANIZER_PAYOUT_UNAVAILABLE, PLATFORM_FEE_NOT_SET or TOO_MANY_OPEN_HOLDS.
export const POST = route<{ eventId: string }>(
  { permission: [PERMISSION.REGISTRATION_CREATE], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { eventId } = parseInput(registrationEventParam, await params);
    const registration = await registrationService.register(
      eventId,
      currentUser,
    );
    return created(registrationResponseSchema.parse(registration));
  },
);
