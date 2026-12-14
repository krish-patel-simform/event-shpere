import { z } from "zod";
import { pageMetaSchema } from "@/src/core/api-client/base-api.service";
import {
  keyStartsWith,
  type PersistRule,
} from "@/src/core/pwa/query-persistence";
import { registrationQueryKeys } from "./hooks/registration-cache";
import { myTicketListResponseSchema } from "./schemas/registrations.schemas";

/**
 * The pages of "My tickets" the user opened may be kept on the device, so a ticket (and its QR
 * code, which is drawn from the ticket code with no network) opens at the door with no signal. Only
 * the user's own tickets list: the standing in one event, attendee lists and check-ins are not kept.
 */
export const ticketsPersistRule: PersistRule = {
  name: "tickets",
  matches: keyStartsWith(registrationQueryKeys.tickets),
  // The same shape the api service returns: the rows and the page counts.
  schema: z.object({ items: myTicketListResponseSchema, meta: pageMetaSchema }),
};
