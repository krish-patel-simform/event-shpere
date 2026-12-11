import {
  publicEventDetail,
  publicEventWithContent,
} from "../../__fixtures__/public-event-detail";
import { eventShareText, truncate } from "../event-share-text";

describe("truncate", () => {
  it("leaves a short text alone and collapses white space", () => {
    expect(truncate("  a   b\n c ", 20)).toBe("a b c");
  });

  it("cuts at a word and adds one ellipsis", () => {
    const result = truncate(
      "one two three four five six seven eight nine ten",
      25,
    );
    expect(result).toBe("one two three four five…");
    expect(result.length).toBeLessThanOrEqual(25);
  });

  it("hard-cuts a single very long word", () => {
    expect(truncate("x".repeat(50), 10)).toBe(`${"x".repeat(9)}…`);
  });
});

describe("eventShareText", () => {
  it("prefers the organizer's SEO title and description", () => {
    const text = eventShareText(
      publicEventWithContent({
        seo: { metaTitle: "  The SEO title ", metaDescription: "The SEO text" },
      }),
    );
    expect(text).toEqual({
      title: "The SEO title",
      description: "The SEO text",
    });
  });

  it("falls back to the event title and the tagline", () => {
    expect(eventShareText(publicEventDetail())).toEqual({
      title: "Product Summit 2026",
      description: "Three days for people who build products",
    });
  });

  it("then to the first paragraph of the about text", () => {
    const text = eventShareText(publicEventWithContent({ tagline: null }));
    expect(text.description).toBe("First paragraph of the about text.");
  });

  it("uses the date and the place when the CMS wrote nothing or did not answer", () => {
    const { description } = eventShareText(
      publicEventDetail({ content: null }),
    );
    expect(description).toContain("Dec 2026");
    expect(description).toContain("Convention Centre, Pune");
  });

  it("says Venue to be announced without a venue", () => {
    const { description } = eventShareText(
      publicEventDetail({ content: null, venue: null }),
    );
    expect(description).toContain("Venue to be announced");
  });

  it("keeps the description to about 160 characters", () => {
    const { description } = eventShareText(
      publicEventWithContent({ tagline: "word ".repeat(100) }),
    );
    expect(description.length).toBeLessThanOrEqual(160);
  });

  it("marks a cancelled event so a shared link does not look live", () => {
    expect(
      eventShareText(publicEventDetail({ status: "cancelled" })).title,
    ).toBe("Cancelled: Product Summit 2026");
  });
});
