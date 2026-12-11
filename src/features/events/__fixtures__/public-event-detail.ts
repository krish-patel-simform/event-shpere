import type { PublicEventDetailDto } from "../schemas/event-public.schemas";

/** A published public event with CMS content, for tests of share text, metadata and the page. */
export const publicEventDetail = (
  overrides: Partial<PublicEventDetailDto> = {},
): PublicEventDetailDto => ({
  id: "6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d",
  slug: "product-summit-2026",
  title: "Product Summit 2026",
  status: "published",
  startAt: "2026-12-03T03:30:00.000Z",
  endAt: "2026-12-05T12:30:00.000Z",
  timezone: "Asia/Kolkata",
  venue: {
    name: "Convention Centre",
    addressLine: "12 MG Road",
    city: "Pune",
    state: "Maharashtra",
    postalCode: "411001",
  },
  ticketPrice: 150000,
  seatsLeft: 10,
  seatsHeld: 0,
  registrationOpensAt: null,
  registrationClosesAt: null,
  content: {
    tagline: "Three days for people who build products",
    about: "First paragraph of the about text.\n\nSecond paragraph.",
    venueGuide: "",
    highlights: [],
    faqs: [],
    seo: { metaTitle: null, metaDescription: null },
    coverImage: null,
    gallery: [],
  },
  sessions: [],
  ...overrides,
});

/** The same event with some of its CMS content changed. */
export const publicEventWithContent = (
  content: Partial<NonNullable<PublicEventDetailDto["content"]>>,
  overrides: Partial<PublicEventDetailDto> = {},
): PublicEventDetailDto => {
  const base = publicEventDetail().content!;
  return publicEventDetail({ content: { ...base, ...content }, ...overrides });
};
