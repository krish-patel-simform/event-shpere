import { Search } from "lucide-react";
import type { SessionFilterOption } from "../hooks/useGetSessionFilterOptions";
import {
  ADMIN_SESSION_MODE_OPTIONS,
  ADMIN_SESSION_TYPE_OPTIONS,
  type AdminSessionFilters as Filters,
} from "../utils/admin-session-display";

const selectClass =
  "rounded-md border border-field bg-surface px-3 py-2 text-sm";

/**
 * Search box plus the Event, Organizer, Format and Type selects. Controlled: the page owns the
 * values. The status is picked with the tabs above, so there is no status select. The events and
 * organizers are the choices the events and organizers APIs gave (empty until they arrive).
 */
export function AdminSessionFilters({
  filters,
  events,
  organizers,
  onChange,
}: {
  filters: Filters;
  /** The events to offer in the Event select (events.id and title). */
  events: readonly SessionFilterOption[];
  /** The organizers to offer in the Organizer select (organizer profile id and name). */
  organizers: readonly SessionFilterOption[];
  onChange: (patch: Partial<Filters>) => void;
}) {
  return (
    <div role="search" className="flex flex-wrap gap-2.5">
      <div className="relative min-w-60 flex-1">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          aria-label="Search sessions by title"
          placeholder="Search sessions by title"
          value={filters.search}
          onChange={(event) => onChange({ search: event.target.value })}
          className="w-full rounded-md border border-field bg-surface py-2 pl-9 pr-3 text-sm placeholder:text-muted/70"
        />
      </div>
      <select
        aria-label="Event"
        value={filters.eventId}
        onChange={(event) => onChange({ eventId: event.target.value })}
        className={selectClass}
      >
        <option value="all">All events</option>
        {events.map((event) => (
          <option key={event.id} value={event.id}>
            {event.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Organizer"
        value={filters.organizerId}
        onChange={(event) => onChange({ organizerId: event.target.value })}
        className={selectClass}
      >
        <option value="all">Any organizer</option>
        {organizers.map((organizer) => (
          <option key={organizer.id} value={organizer.id}>
            {organizer.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Format"
        value={filters.mode}
        onChange={(event) => onChange({ mode: event.target.value })}
        className={selectClass}
      >
        <option value="all">Any format</option>
        {ADMIN_SESSION_MODE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Type"
        value={filters.type}
        onChange={(event) => onChange({ type: event.target.value })}
        className={selectClass}
      >
        <option value="all">Any type</option>
        {ADMIN_SESSION_TYPE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
