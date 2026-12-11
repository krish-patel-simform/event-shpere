import type { PublicEventDetailDto } from "../schemas/event-public.schemas";
import { formatEventDates, formatTicketPrice } from "./event-display";
import { paragraphs } from "./public-event-display";

// What a shared event says about itself: one title and one description, used by the page's
// <title> / og:title / og:description (server, event-seo.ts) AND by the Share button's share sheet
// (client), so the link preview and the message people send always match. Pure: no server code.

/** About what WhatsApp and LinkedIn show before they cut the text. */
const DESCRIPTION_MAX = 160;

/** Cuts at a word, adds an ellipsis only when something was cut. */
export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  // A word boundary near the end, otherwise a hard cut (one very long word).
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s.,;:!?-]+$/, "")}…`;
}

/** "Sat 12 Dec 2026", "Convention Centre, Pune", "$150": the facts the fallback text and card share. */
export function eventFacts(event: PublicEventDetailDto): {
  date: string;
  place: string;
  price: string;
} {
  return {
    date: formatEventDates(event.startAt, event.endAt, event.timezone, {
      weekday: true,
    }),
    place: event.venue
      ? `${event.venue.name}, ${event.venue.city}`
      : "Venue to be announced",
    price: formatTicketPrice(event.ticketPrice),
  };
}

/**
 * The title and the description of the share card. The organizer's own SEO fields (the CMS has a
 * metaTitle and a metaDescription) win; then the tagline; then the start of the About text; and
 * when the CMS wrote nothing or did not answer, the date and the place.
 */
export function eventShareText(event: PublicEventDetailDto): {
  title: string;
  description: string;
} {
  const { content } = event;
  const facts = eventFacts(event);
  const baseTitle = content?.seo.metaTitle?.trim() || event.title;
  const written =
    content?.seo.metaDescription?.trim() ||
    content?.tagline?.trim() ||
    (content ? (paragraphs(content.about)[0] ?? "") : "");

  return {
    // A cancelled event keeps its page, so a shared link must not look like a live one.
    title: event.status === "cancelled" ? `Cancelled: ${baseTitle}` : baseTitle,
    description: truncate(
      written || `${facts.date} · ${facts.place}`,
      DESCRIPTION_MAX,
    ),
  };
}
