import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  myTicketSchema,
  registrationEventParam,
} from "@/src/features/registrations";
import { registrationService } from "@/src/features/registrations/server";

// ONE ticket of the signed-in user, in the same shape as a row of "My tickets" (the registration
// with its code, the event, the seats). There is no user id anywhere in the URL: whose ticket it is
// comes from the login, so nobody can read someone else's. An event the person never registered
// for, an unknown event and someone else's ticket are the same 404. It reads a cancelled ticket or
// event too, so the page of a ticket stays reachable. It carries a ticket code, so no cache may
// keep it.
export const GET = route<{ eventId: string }>(
  { permission: [PERMISSION.REGISTRATION_VIEW_OWN], rateLimit: "user-read" },
  async ({ params, currentUser }) => {
    const { eventId } = parseInput(registrationEventParam, await params);
    const ticket = await registrationService.getMyTicket(eventId, currentUser);
    return ok(myTicketSchema.parse(ticket), { headers: PER_USER_HEADERS });
  },
);
