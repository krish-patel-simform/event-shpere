import { ImageResponse } from "next/og";
import { eventFacts, eventShareText } from "@/src/features/events";
import { findPublicEvent } from "@/src/features/events/server";

// The preview picture for an event WITHOUT a cover image (events with a cover share the cover
// itself: see eventShareImage in the events feature). Branded card: title, date, place, price.
// It is a route handler and not an `opengraph-image` file on purpose: that file convention would
// override the og:image the page sets, which is the cover.

const SIZE = { width: 1200, height: 630 };
const BRAND_DARK = "#173f75";
const BRAND = "#1d4e8f";
const BRAND_LIGHT = "#2f73c4";
const WHITE = "#ffffff";
/** Lighter text on the brand blue; stays above 4.5:1. */
const SOFT_WHITE = "#dbe7f6";

/** A long title must not run off the card: cut it, then shrink the type for the long ones. */
const TITLE_MAX_CHARS = 90;
const titleSize = (title: string) => (title.length > 55 ? 56 : 68);
const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const event = await findPublicEvent(slug);

  // A draft or an unknown link: the generic card, nothing about the event.
  const title = event
    ? clip(eventShareText(event).title, TITLE_MAX_CHARS)
    : "EventSphere";
  const facts = event ? eventFacts(event) : null;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 64,
        color: WHITE,
        backgroundColor: BRAND,
        backgroundImage: `linear-gradient(135deg, ${BRAND_DARK}, ${BRAND} 55%, ${BRAND_LIGHT})`,
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 32,
          fontWeight: 700,
          letterSpacing: 1,
        }}
      >
        EventSphere
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            fontSize: titleSize(title),
            fontWeight: 700,
            lineHeight: 1.1,
          }}
        >
          {title}
        </div>
        {facts && (
          <div
            style={{
              display: "flex",
              marginTop: 28,
              fontSize: 32,
              color: SOFT_WHITE,
            }}
          >
            {`${facts.date} · ${clip(facts.place, 48)} · ${facts.price}`}
          </div>
        )}
      </div>
    </div>,
    {
      ...SIZE,
      headers: {
        // A crawler asks once per share; a CDN may keep the picture for an hour.
        "Cache-Control":
          "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
