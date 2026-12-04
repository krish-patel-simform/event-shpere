import type { ComponentProps } from "react";
import { formatDate } from "@/src/core/format/format-date";
import type { Badge, Tab } from "@/src/core/ui";
import type {
  MySessionDto,
  MySessionSort,
  MySessionStatus,
} from "../schemas/my-sessions.schemas";
import {
  SESSION_MODE_LABELS,
  SESSION_STATUS_META,
  SESSION_TYPE_LABELS,
} from "./organizer-session-display";

// How the speaker's "My sessions" page says what a session is. Plain functions and data, no React.
// The clock is passed in (`now`, in ms), so a result never depends on when a test runs.

type BadgeTone = NonNullable<ComponentProps<typeof Badge>["tone"]>;

/** The status tabs. Each one is a value of the API's `status` query. */
export const MY_SESSION_TABS: readonly Tab<MySessionStatus>[] = [
  { key: "all", label: "All" },
  { key: "scheduled", label: "Scheduled" },
  { key: "draft", label: "Drafts" },
  { key: "cancelled", label: "Cancelled" },
  { key: "past", label: "Past" },
];

export const MY_SESSION_SORTS: readonly {
  value: MySessionSort;
  label: string;
}[] = [
  { value: "date", label: "Sort: Date (soonest)" },
  { value: "registrations", label: "Sort: Registrations" },
];

/** The controls besides the tab. `"all"` means no event / no format chosen. */
export type MySessionFilters = {
  search: string;
  eventId: string;
  type: string;
  sort: MySessionSort;
};

export const DEFAULT_MY_SESSION_FILTERS: MySessionFilters = {
  search: "",
  eventId: "all",
  type: "all",
  sort: "date",
};

/** True when anything narrows the list (an empty result then means "no match"). */
export function isFilteringMySessions(
  tab: MySessionStatus,
  filters: MySessionFilters,
): boolean {
  return (
    tab !== "all" ||
    filters.search.trim() !== "" ||
    filters.eventId !== "all" ||
    filters.type !== "all"
  );
}

/** A scheduled session whose end has passed: shown as Completed, and found under Past. */
export function isFinished(
  session: Pick<MySessionDto, "status" | "endAt">,
  now: number,
): boolean {
  return (
    session.status === "scheduled" &&
    session.endAt !== null &&
    Date.parse(session.endAt) <= now
  );
}

/** The status badge: the label is always shown, so colour is never the only signal. */
export function mySessionBadge(
  session: Pick<MySessionDto, "status" | "endAt">,
  now: number,
): { label: string; tone: BadgeTone } {
  if (isFinished(session, now)) return { label: "Completed", tone: "brand" };
  return SESSION_STATUS_META[session.status];
}

/**
 * The grey line under a title: "Talk · In person · Included", plus when a draft was last edited.
 */
export function mySessionSubline(
  session: Pick<MySessionDto, "type" | "mode" | "status" | "updatedAt">,
): string {
  const parts = [
    SESSION_TYPE_LABELS[session.type],
    SESSION_MODE_LABELS[session.mode],
  ];
  if (session.status === "draft") {
    parts.push(`Last edited ${formatDate(session.updatedAt)}`);
  }
  return parts.join(" · ");
}

/** How long the session lasts, in whole minutes; null while it has no slot. */
export function sessionMinutes(
  session: Pick<MySessionDto, "startAt" | "endAt">,
): number | null {
  if (!session.startAt || !session.endAt) return null;
  return Math.round(
    (Date.parse(session.endAt) - Date.parse(session.startAt)) / 60_000,
  );
}

/** "Talk · 45 min": the format and, once placed, the length. */
export function formatAndLength(
  session: Pick<MySessionDto, "type" | "startAt" | "endAt">,
): string {
  const minutes = sessionMinutes(session);
  return minutes === null
    ? SESSION_TYPE_LABELS[session.type]
    : `${SESSION_TYPE_LABELS[session.type]} · ${minutes} min`;
}

/** The format choices of the Format select: the database's own session types. */
export const MY_SESSION_TYPE_OPTIONS = Object.entries(SESSION_TYPE_LABELS).map(
  ([value, label]) => ({ value, label }),
);
