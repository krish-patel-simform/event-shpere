import type { MySessionStatus } from "../schemas/my-sessions.schemas";
import {
  SESSION_MODE_LABELS,
  SESSION_TYPE_LABELS,
} from "./organizer-session-display";

// How the admin's "Manage sessions" page says what its controls are. Plain functions and data, no
// React. The tabs, the status badge and the "Talk · In person" line are the ones "My sessions"
// uses (my-session-display), so a status means the same thing on both pages.

/**
 * The controls besides the tab. `"all"` means nothing chosen for that select; the page turns it
 * into "leave the query field out".
 */
export type AdminSessionFilters = {
  search: string;
  eventId: string;
  organizerId: string;
  mode: string;
  type: string;
};

export const DEFAULT_ADMIN_SESSION_FILTERS: AdminSessionFilters = {
  search: "",
  eventId: "all",
  organizerId: "all",
  mode: "all",
  type: "all",
};

/** True when anything narrows the list (an empty result then means "no match"). */
export function isFilteringAdminSessions(
  tab: MySessionStatus,
  filters: AdminSessionFilters,
): boolean {
  return (
    tab !== "all" ||
    filters.search.trim() !== "" ||
    filters.eventId !== "all" ||
    filters.organizerId !== "all" ||
    filters.mode !== "all" ||
    filters.type !== "all"
  );
}

/** The Format select's choices: the database's own session modes. */
export const ADMIN_SESSION_MODE_OPTIONS = Object.entries(
  SESSION_MODE_LABELS,
).map(([value, label]) => ({ value, label }));

/** The Type select's choices: the database's own session types. */
export const ADMIN_SESSION_TYPE_OPTIONS = Object.entries(
  SESSION_TYPE_LABELS,
).map(([value, label]) => ({ value, label }));
