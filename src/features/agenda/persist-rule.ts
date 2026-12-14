import {
  keyStartsWith,
  type PersistRule,
} from "@/src/core/pwa/query-persistence";
import { agendaQueryKeys } from "./hooks/agenda-cache";
import { agendaItemListSchema } from "./schemas/agenda.schemas";

/**
 * The user's own agenda may be kept on the device, so it opens offline. Only `mine`: the
 * programme the user can still plan from (`plannable`) is not kept, adding sessions needs a
 * connection anyway.
 */
export const agendaPersistRule: PersistRule = {
  name: "agenda",
  matches: keyStartsWith(agendaQueryKeys.mine),
  schema: agendaItemListSchema,
};
