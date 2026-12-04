import { Search } from "lucide-react";
import type { MySessionSort } from "../schemas/my-sessions.schemas";
import {
  MY_SESSION_SORTS,
  MY_SESSION_TYPE_OPTIONS,
  type MySessionFilters as Filters,
} from "../utils/my-session-display";

const selectClass =
  "rounded-md border border-field bg-surface px-3 py-2 text-sm";

/**
 * Search box plus the event, format and sort selects. Controlled: the page owns the values. The
 * status is picked with the tabs above, so there is no status select. The events are the ones
 * the speaker has a session in, as the API lists them.
 */
export function SessionFilters({
  filters,
  events,
  onChange,
}: {
  filters: Filters;
  /** The events to offer in the Event select (id and title). */
  events: readonly { id: string; title: string }[];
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
          aria-label="Search sessions"
          placeholder="Search by title"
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
            {event.title}
          </option>
        ))}
      </select>
      <select
        aria-label="Format"
        value={filters.type}
        onChange={(event) => onChange({ type: event.target.value })}
        className={selectClass}
      >
        <option value="all">All formats</option>
        {MY_SESSION_TYPE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Sort"
        value={filters.sort}
        onChange={(event) =>
          onChange({ sort: event.target.value as MySessionSort })
        }
        className={selectClass}
      >
        {MY_SESSION_SORTS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
