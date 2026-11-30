import type { Tab } from "@/src/core/ui";
import type {
  EventDisplayStatus,
  EventSort,
  EventTabKey,
} from "../schemas/event-manage.schemas";
import type { ManagedEvent } from "../types/event-manage.types";

//* Status, tabs and filters

/** The label and badge colour of each status. */
export const EVENT_STATUS_META: Record<
  EventDisplayStatus,
  { label: string; tone: "neutral" | "success" | "brand" | "danger" }
> = {
  draft: { label: "Draft", tone: "neutral" },
  published: { label: "Published", tone: "success" },
  completed: { label: "Completed", tone: "brand" },
  cancelled: { label: "Cancelled", tone: "danger" },
};

export const EVENT_TABS: readonly Tab<EventTabKey>[] = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "published", label: "Published" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

export const TAB_DESCRIPTIONS: Record<EventTabKey, string> = {
  all: "Every event you organise.",
  draft: "Only you can see these. Publish one to open it for registration.",
  published: "Public and open for registration.",
  completed: "These events have ended. They are read-only.",
  cancelled: "Registration is closed. The page stays visible with a banner.",
};

/** The same tabs as the admin reads them: every organizer's events, not "yours". */
export const ADMIN_TAB_DESCRIPTIONS: Record<EventTabKey, string> = {
  ...TAB_DESCRIPTIONS,
  all: "Every event from every organizer.",
  draft:
    "Drafts are not public yet. Only their organizer (and admins) can see them.",
};

/** The search box and the sort select; the tab is kept next to them. */
export type EventFilters = { search: string; sort: EventSort };

export const DEFAULT_EVENT_FILTERS: EventFilters = {
  search: "",
  sort: "soonest",
};

export function isFiltering(tab: EventTabKey, filters: EventFilters): boolean {
  return tab !== "all" || filters.search.trim() !== "";
}

//* Dates and times, in the event's own time zone
// They live in core (the registrations feature shows event dates too, and cannot import this
// feature); re-exported here so the events code keeps importing them from one place.
export {
  formatEventDates,
  formatEventTimes,
  thumbDate,
  zoneLabel,
} from "@/src/core/format/format-zoned";

/** The date and time as the form's inputs want them: "2026-12-12" and "09:30", in the zone. */
export function toFormDateTime(
  iso: string,
  timezone: string,
): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

//* Other text

/** "Free" or "$1,500" (the price is in cents). */
export function formatTicketPrice(cents: number): string {
  if (cents === 0) return "Free";
  const dollars = cents / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: Number.isInteger(dollars) ? 0 : 2,
  }).format(dollars);
}

/** 0–100, for a progress bar. No capacity (no limit) is 0. */
export function fillPercent(
  registered: number,
  capacity: number | null,
): number {
  if (!capacity) return 0;
  return Math.min(100, Math.round((registered / capacity) * 100));
}

/** A bar turns amber from this share of the seats. */
export const ALMOST_FULL_PERCENT = 90;

export function venueLine(event: Pick<ManagedEvent, "venue">): string {
  return event.venue
    ? `${event.venue.name}, ${event.venue.city}`
    : "No venue chosen yet";
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** What the Registrations column shows: a seats bar, or one line of text. */
export type RegistrationsCell =
  | { kind: "bar"; registered: number; capacity: number }
  | { kind: "text"; text: string };

export function registrationsCell(event: ManagedEvent): RegistrationsCell {
  if (event.status === "draft") {
    return { kind: "text", text: "Opens when published" };
  }
  if (event.status === "cancelled") {
    return {
      kind: "text",
      text:
        event.cancelledRegistrations > 0
          ? `${plural(event.cancelledRegistrations, "registration")} cancelled`
          : "No registrations",
    };
  }
  if (event.capacity === null) {
    return { kind: "text", text: `${event.registered} registered` };
  }
  return {
    kind: "bar",
    registered: event.registered,
    capacity: event.capacity,
  };
}

/** What the Sessions column shows under the count; `warn` when nothing is scheduled yet. */
export function sessionsCell(event: ManagedEvent): {
  primary: string;
  secondary: string;
  warn: boolean;
} {
  const { total, scheduled, cancelled } = event.sessions;
  return {
    primary: plural(total, "session"),
    secondary:
      total > 0 && cancelled === total
        ? "All cancelled"
        : `${scheduled} scheduled`,
    warn: event.status === "draft" && total > 0 && scheduled === 0,
  };
}

/** A card turns amber when this many seats or fewer are left. */
export const FEW_SEATS_LEFT = 20;

/** The seats badge on a public event card: the text and its colour. null = no seat limit. */
export function seatsLeftBadge(seatsLeft: number | null): {
  text: string;
  tone: "success" | "warning" | "neutral";
} {
  if (seatsLeft === null) return { text: "No seat limit", tone: "neutral" };
  if (seatsLeft === 0) return { text: "Sold out", tone: "neutral" };
  return {
    text: `${plural(seatsLeft, "seat")} left`,
    tone: seatsLeft <= FEW_SEATS_LEFT ? "warning" : "success",
  };
}

/**
 * The seats badge of the PUBLIC pages, which know how many seats are held while their buyer pays.
 * When every seat that is not registered is held, "Sold out" would be untrue (a held seat comes
 * back if the buyer does not pay in time), so the badge says the seats are taken or held.
 */
export function publicSeatsBadge(
  seatsLeft: number | null,
  seatsHeld: number,
): ReturnType<typeof seatsLeftBadge> {
  if (seatsLeft === 0 && seatsHeld > 0) {
    return { text: "All seats taken or held", tone: "warning" };
  }
  return seatsLeftBadge(seatsLeft);
}

/** The line under the badge that says how many seats are held; null when none are. */
export function heldSeatsNote(seatsHeld: number): string | null {
  if (seatsHeld <= 0) return null;
  const who = seatsHeld === 1 ? "1 seat is" : `${seatsHeld} seats are`;
  return `${who} held by people who are paying. A held seat is released if they do not pay in time.`;
}

/** Whether the organizer can still change the event: not once it is completed or cancelled. */
export function isEditable(status: EventDisplayStatus): boolean {
  return status === "draft" || status === "published";
}
