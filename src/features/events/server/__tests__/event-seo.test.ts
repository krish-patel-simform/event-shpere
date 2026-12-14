import { NotFoundError } from "../../../../core/http/errors";
import {
  publicEventDetail,
  publicEventWithContent,
} from "../../__fixtures__/public-event-detail";
import {
  buildEventMetadata,
  EVENT_NOT_FOUND_METADATA,
  eventShareImage,
  findPublicEvent,
  getEventMetadata,
} from "../event-seo";
import { eventService } from "../event.service";

// The service pulls in the DB client and Strapi: only its getPublicEvent is needed here.
jest.mock("../event.service", () => ({
  eventService: { getPublicEvent: jest.fn() },
}));
const getPublicEvent = jest.mocked(eventService.getPublicEvent);

let errorSpy: jest.SpyInstance;
beforeEach(() => {
  getPublicEvent.mockReset();
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

const COVER = {
  url: "https://cms.example.com/uploads/summit.jpg",
  alt: "The main hall",
  width: 1600,
  height: 900,
};

describe("buildEventMetadata", () => {
  it("gives the page its title, description, canonical link and Open Graph / Twitter tags", () => {
    const metadata = buildEventMetadata(publicEventDetail());
    expect(metadata.title).toBe("Product Summit 2026");
    expect(metadata.description).toBe(
      "Three days for people who build products",
    );
    // Relative: Next resolves it against metadataBase.
    expect(metadata.alternates?.canonical).toBe("/events/product-summit-2026");
    expect(metadata.openGraph).toMatchObject({
      type: "website",
      siteName: "EventSphere",
      title: "Product Summit 2026",
      description: "Three days for people who build products",
      url: "/events/product-summit-2026",
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      title: "Product Summit 2026",
      description: "Three days for people who build products",
    });
  });

  it("shares the organizer's SEO title and description", () => {
    const metadata = buildEventMetadata(
      publicEventWithContent({
        seo: { metaTitle: "SEO title", metaDescription: "SEO description" },
      }),
    );
    expect(metadata.title).toBe("SEO title");
    expect(metadata.description).toBe("SEO description");
    expect(metadata.openGraph).toMatchObject({
      title: "SEO title",
      description: "SEO description",
    });
    expect(metadata.twitter).toMatchObject({
      title: "SEO title",
      description: "SEO description",
    });
  });

  it("uses the event's cover as og:image and twitter:image", () => {
    const metadata = buildEventMetadata(
      publicEventWithContent({ coverImage: COVER }),
    );
    expect(metadata.openGraph).toMatchObject({
      images: [
        {
          url: COVER.url,
          alt: "The main hall",
          width: 1600,
          height: 900,
        },
      ],
    });
    expect(metadata.twitter).toMatchObject({
      images: [{ url: COVER.url, alt: "The main hall" }],
    });
  });

  it("uses the generated card when the event has no cover", () => {
    const metadata = buildEventMetadata(publicEventDetail());
    expect(metadata.openGraph).toMatchObject({
      images: [
        {
          url: "/events/product-summit-2026/share-image",
          width: 1200,
          height: 630,
        },
      ],
    });
    expect(metadata.twitter).toMatchObject({
      images: [{ url: "/events/product-summit-2026/share-image" }],
    });
  });

  it("uses the card too when the CMS did not answer", () => {
    const metadata = buildEventMetadata(publicEventDetail({ content: null }));
    expect(metadata.openGraph).toMatchObject({
      images: [{ url: "/events/product-summit-2026/share-image" }],
    });
  });
});

describe("eventShareImage", () => {
  it("falls back to the title as alt text and leaves out unknown sizes", () => {
    const image = eventShareImage(
      publicEventWithContent({
        coverImage: { ...COVER, alt: null, width: null, height: null },
      }),
      "Product Summit 2026",
    );
    expect(image).toEqual({
      url: COVER.url,
      alt: "Product Summit 2026",
    });
  });

  it("ignores a cover that is not an http(s) address", () => {
    const image = eventShareImage(
      publicEventWithContent({
        coverImage: { ...COVER, url: "javascript:alert(1)" },
      }),
      "Product Summit 2026",
    );
    expect(image.url).toBe("/events/product-summit-2026/share-image");
  });
});

describe("findPublicEvent / getEventMetadata", () => {
  it("returns the event the public service returns", async () => {
    getPublicEvent.mockResolvedValue(publicEventDetail());
    await expect(findPublicEvent("product-summit-2026")).resolves.toEqual(
      publicEventDetail(),
    );
  });

  it("a draft or unknown link gives no event and noindex metadata with no event data", async () => {
    getPublicEvent.mockRejectedValue(new NotFoundError("Event not found"));
    await expect(findPublicEvent("a-draft")).resolves.toBeNull();

    const metadata = await getEventMetadata("a-draft");
    expect(metadata).toBe(EVENT_NOT_FOUND_METADATA);
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata).not.toHaveProperty("openGraph");
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("a badly formed link never reaches the service", async () => {
    await expect(findPublicEvent("Not A Slug!")).resolves.toBeNull();
    expect(getPublicEvent).not.toHaveBeenCalled();
  });

  it("an unexpected failure is reported and costs only the preview", async () => {
    getPublicEvent.mockRejectedValue(new Error("database is down"));
    await expect(findPublicEvent("product-summit-2026")).resolves.toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("builds the metadata of a published event", async () => {
    getPublicEvent.mockResolvedValue(publicEventDetail());
    const metadata = await getEventMetadata("product-summit-2026");
    expect(metadata.title).toBe("Product Summit 2026");
  });
});
