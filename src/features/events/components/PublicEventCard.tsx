import { CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/src/core/ui";
import { publicEventHref } from "../routes";
import type { PublicEventListItemDto } from "../schemas/event-public.schemas";
import {
  formatEventDates,
  formatTicketPrice,
  publicSeatsBadge,
  thumbDate,
} from "../utils/event-display";

/**
 * One event in the browse grid: a 16:9 banner (or a soft tinted block when the organizer has none)
 * with the start date and the price on it, then title, tagline, dates, place and seats left. The
 * whole card opens the event's page.
 */
export function PublicEventCard({ event }: { event: PublicEventListItemDto }) {
  const date = thumbDate(event.startAt, event.timezone);
  const seats = publicSeatsBadge(event.seatsLeft, event.seatsHeld);
  const price = formatTicketPrice(event.ticketPrice);
  const place = event.venue
    ? `${event.venue.name}, ${event.venue.city}`
    : "Venue to be announced";

  return (
    <li className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-shadow focus-within:border-brand hover:border-brand hover:shadow-lg">
      <div className="relative aspect-video overflow-hidden bg-linear-to-br from-brand-soft to-surface-subtle">
        {event.coverImage && (
          // A plain <img>: the banner comes from the CMS host, which next/image would have to be
          // configured for. The API only sends http(s) URLs.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={event.coverImage.url}
            alt={event.coverImage.alt ?? ""}
            loading="lazy"
            className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
          />
        )}
        {/* One row for both chips (date left, price right), so they can never overlap. */}
        <div className="absolute inset-x-3.5 top-3.5 flex items-start justify-between gap-2">
          <div
            aria-hidden="true"
            className="w-14 shrink-0 overflow-hidden rounded-lg bg-surface text-center shadow-md"
          >
            <span className="block pt-1 text-[11px] font-bold uppercase text-danger">
              {date.month}
            </span>
            <b className="block pb-1 text-xl leading-tight">{date.day}</b>
          </div>
          <span className="truncate rounded-full bg-surface px-3 py-1 text-sm font-bold shadow-md">
            {price}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-5">
        {/* The link covers the whole card (after:inset-0), so a click anywhere opens the event. */}
        <Link
          href={publicEventHref(event.slug)}
          className="text-lg font-semibold leading-snug group-hover:text-link after:absolute after:inset-0 after:content-['']"
        >
          {event.title}
        </Link>
        {event.tagline && (
          <p className="line-clamp-2 text-sm text-muted">{event.tagline}</p>
        )}
        <div className="mt-1 space-y-1.5">
          <p className="flex items-center gap-2 text-sm text-muted">
            <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
            {formatEventDates(event.startAt, event.endAt, event.timezone, {
              weekday: true,
            })}
          </p>
          <p className="flex items-start gap-2 text-sm text-muted">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {place}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
        <Badge tone={seats.tone}>{seats.text}</Badge>
        <span
          aria-hidden="true"
          className="text-sm font-semibold text-link group-hover:underline"
        >
          View details →
        </span>
      </div>
    </li>
  );
}
