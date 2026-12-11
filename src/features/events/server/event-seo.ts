import "server-only";
import type { Metadata } from "next";
import { cache } from "react";
import { NotFoundError } from "../../../core/http/errors";
import { reportFailure } from "../../../core/http/report-failure";
import { publicEventHref } from "../routes";
import {
  publicEventSlugParam,
  type PublicEventDetailDto,
} from "../schemas/event-public.schemas";
import { eventShareText } from "../utils/event-share-text";
import { eventService } from "./event.service";

// What a pasted link shows in WhatsApp, Slack, LinkedIn, X ...: the <title>, the description and
// the image of the page, read by a crawler that does NOT run JavaScript. So the tags must be in
// the server's HTML, which is why this is generateMetadata (see app/(app)/events/[slug]/page.tsx)
// and not something the client page does.

const SITE_NAME = "EventSphere";

/** The size of the generated card (app/(app)/events/[slug]/share-image/route.tsx). */
export const SHARE_CARD_SIZE = { width: 1200, height: 630 } as const;

/** Where the generated card of an event is served (relative: Next adds the origin). */
export function eventShareCardPath(slug: string): string {
  return `${publicEventHref(slug)}/share-image`;
}

type ShareImage = {
  url: string;
  alt: string;
  width?: number;
  height?: number;
};

/**
 * The picture of the preview: the event's own cover (the same URL the page shows) when it has
 * one, otherwise the generated card, so a link is never shared without a picture. The API only
 * sends http(s) cover URLs; anything else is ignored here too.
 */
export function eventShareImage(
  event: PublicEventDetailDto,
  title: string,
): ShareImage {
  const cover = event.content?.coverImage;
  if (cover && /^https?:\/\//i.test(cover.url)) {
    return {
      url: cover.url,
      alt: cover.alt?.trim() || title,
      // Only when the CMS knows them: a wrong size would make some apps crop wrongly.
      ...(cover.width && cover.height
        ? { width: cover.width, height: cover.height }
        : {}),
    };
  }
  return {
    url: eventShareCardPath(event.slug),
    alt: title,
    ...SHARE_CARD_SIZE,
  };
}

/** The <head> of one event's public page. */
export function buildEventMetadata(event: PublicEventDetailDto): Metadata {
  const { title, description } = eventShareText(event);
  // Relative: Next makes it absolute with `metadataBase` (app/layout.tsx).
  const url = publicEventHref(event.slug);
  const image = eventShareImage(event, title);

  return {
    // The browser tab gets the layout's template ("Title · EventSphere"). The og:title and
    // twitter:title below do not: a card already shows the site name next to the title.
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description,
      url,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{ url: image.url, alt: image.alt }],
    },
  };
}

/** A draft or an unknown link: nothing about the event, and not for search engines to keep. */
export const EVENT_NOT_FOUND_METADATA: Metadata = {
  title: "Event not found",
  robots: { index: false, follow: false },
};

/**
 * The public event for a slug, or null when it is not one (a draft, an unknown or a badly formed
 * link). Goes through the same service as GET /api/events/slug/[slug], so what is public there is
 * exactly what is public here: a draft never leaks into a share card. Any other failure is
 * reported and also gives null, so a broken CMS or database costs the preview and the first
 * paint, never the page: the client then asks the API itself and shows its own error state.
 *
 * `cache` (React) remembers the answer for the rest of ONE request. generateMetadata, the page
 * body and the share card all call this with the same slug, and only the first one reaches the
 * database and the CMS. Nothing is kept between requests: seats left change all the time.
 */
export const findPublicEvent = cache(
  async (slug: string): Promise<PublicEventDetailDto | null> => {
    if (!publicEventSlugParam.safeParse({ slug }).success) return null;
    try {
      return await eventService.getPublicEvent(slug);
    } catch (error) {
      if (!(error instanceof NotFoundError)) {
        reportFailure("[events] could not load the public event:", error);
      }
      return null;
    }
  },
);

/** For `generateMetadata` of the public event page. */
export async function getEventMetadata(slug: string): Promise<Metadata> {
  const event = await findPublicEvent(slug);
  return event ? buildEventMetadata(event) : EVENT_NOT_FOUND_METADATA;
}
