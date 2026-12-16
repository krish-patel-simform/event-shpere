import {
  getCachePolicy,
  isOfflinePagePath,
  isSavableResponse,
  type CachePolicy,
  type RequestFacts,
} from "../sw-routes";

const ORIGIN = "https://eventsphere.test";

/** A request to our own site; each test changes only what it is about. */
function policyOf(
  path: string,
  overrides: Partial<Omit<RequestFacts, "url">> = {},
  origin = ORIGIN,
): CachePolicy {
  return getCachePolicy({
    url: new URL(path, origin),
    method: "GET",
    isSameOrigin: origin === ORIGIN,
    destination: "",
    hasRscHeader: false,
    ...overrides,
  });
}

describe("getCachePolicy: what the service worker may save", () => {
  describe("public event data (PWA-4, PWA-5): ask the server first, saved copy as backup", () => {
    it.each([
      "/api/events",
      "/api/events?q=jazz&page=2",
      "/api/events/slug/summer-fest",
      "/api/events/slug/summer-fest/sessions/3f2a-uuid",
      "/api/states",
      // The top-level lists of venues and speakers (their first page, search and paging too)
      "/api/venues",
      "/api/venues?page=1&pageSize=12&status=active&sort=name",
      "/api/speakers",
      "/api/speakers?page=1&pageSize=12&search=ana",
    ])("%s", (path) => {
      expect(policyOf(path)).toBe("public-data");
    });
  });

  describe("public pages: ask the server first, saved copy as backup", () => {
    it.each([
      "/events",
      "/events/summer-fest",
      "/events/summer-fest/",
      "/events/summer-fest/sessions/3f2a-uuid",
      "/speakers",
      "/venues",
      "/venues/",
      // The user's own pages: the HTML is a shell for everyone, the personal data is kept apart
      "/my-agenda",
      "/my-tickets",
      "/speaker/schedule",
      "/privacy",
      "/terms",
    ])("%s", (path) => {
      expect(policyOf(path, { destination: "document" })).toBe("public-pages");
    });
  });

  describe("never saved (network only)", () => {
    it.each([
      // Login and personal data
      "/api/auth/login",
      "/api/auth/me",
      "/api/auth/refresh",
      "/api/me/agenda",
      "/api/me/registrations",
      "/api/me/payments/abc",
      // Only the TOP-LEVEL speaker and venue lists are supported offline, not one speaker or venue
      "/api/speakers/jane-doe",
      "/api/speakers/jane-doe/sessions",
      "/api/venues/abc",
      "/api/venues/abc/halls",
      "/api/venues/abc/halls/availability",
      // The organizer's session list is NOT the public schedule
      "/api/events/3f2a-uuid/sessions",
      "/api/events/3f2a-uuid",
      "/api/events/3f2a-uuid/registrations",
      "/api/events/3f2a-uuid/attendees",
      "/api/events/3f2a-uuid/check-ins",
      // Live and money
      "/api/sessions/abc/polls",
      "/api/sessions/abc/polls/stream",
      "/api/polls/abc/votes",
      "/api/organizer/earnings/overview",
      "/api/admin/revenue/overview",
      "/api/cron/payments/expire-holds",
      "/api/google/status",
      // Something we have never heard of under /api: still denied
      "/api/brand-new-endpoint",
      // One speaker or one venue: only the top-level lists are supported offline
      "/speakers/jane-doe",
      "/venues/abc",
      // The admin's own lists of the same things
      "/admin/venues",
      "/admin/venues/abc",
      // Signed-in pages
      "/dashboard",
      // Planning needs a connection: only the two top-level personal pages are saved
      "/my-agenda/build",
      "/payment-history",
      "/payment-history/abc",
      "/profile",
      "/organizer/events",
      "/admin/users",
      "/live-polls",
      // The checkout page is under /events/... but is about money
      "/events/summer-fest/checkout/pay-123",
      // Auth pages
      "/login",
      "/signup",
    ])("%s", (path) => {
      expect(policyOf(path, { destination: "document" })).toBe("network-only");
    });
  });

  it("never saves anything that changes data, even on an allow-listed URL", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(policyOf("/api/events", { method })).toBe("network-only");
      expect(policyOf("/api/events/slug/summer-fest", { method })).toBe(
        "network-only",
      );
    }
  });

  it("never saves Next.js page-data requests, only the page itself", () => {
    expect(policyOf("/events/summer-fest", { hasRscHeader: true })).toBe(
      "network-only",
    );
    expect(policyOf("/events/summer-fest?_rsc=abc12")).toBe("network-only");
  });

  it("saves the app's own build files with the cache-first policy", () => {
    expect(policyOf("/_next/static/chunks/a1b2c3.js")).toBe("static-assets");
    expect(policyOf("/_next/static/media/font.woff2")).toBe("static-assets");
  });

  it("does not treat /_next/image or other /_next paths as static files", () => {
    expect(policyOf("/_next/image?url=x&w=64")).toBe("network-only");
    expect(policyOf("/_next/data/build/events.json")).toBe("network-only");
  });

  describe("images", () => {
    it("saves images from our own origin", () => {
      expect(policyOf("/icons/icon-192.png", { destination: "image" })).toBe(
        "images",
      );
    });

    it("does NOT save images from another site (the CMS): their status is hidden", () => {
      expect(
        policyOf(
          "/uploads/banner.jpg",
          { destination: "image" },
          "https://cms.example.com",
        ),
      ).toBe("network-only");
    });

    it("never treats an /api URL as an image, whatever its destination", () => {
      expect(policyOf("/api/me/receipts/abc", { destination: "image" })).toBe(
        "network-only",
      );
    });
  });

  it("never saves a request to another site, whatever the path looks like", () => {
    expect(policyOf("/api/events", {}, "https://other.example.com")).toBe(
      "network-only",
    );
    expect(policyOf("/events", {}, "https://other.example.com")).toBe(
      "network-only",
    );
  });
});

describe("isSavableResponse (an admin's copy of a public list is never saved)", () => {
  it("refuses an answer marked no-store, as the admin's speaker and venue lists are", () => {
    expect(isSavableResponse("private, no-store")).toBe(false);
    expect(isSavableResponse("No-Store")).toBe(false);
    expect(isSavableResponse("max-age=0, NO-STORE , private")).toBe(false);
  });

  it("accepts the plain answer and an answer with no Cache-Control", () => {
    expect(isSavableResponse("private, max-age=0, must-revalidate")).toBe(true);
    expect(isSavableResponse("public, max-age=0, must-revalidate")).toBe(true);
    expect(isSavableResponse(null)).toBe(true);
  });
});

describe("isOfflinePagePath (used by the page to ask for itself to be saved)", () => {
  it("accepts public pages", () => {
    expect(isOfflinePagePath("/events")).toBe(true);
    expect(isOfflinePagePath("/events/summer-fest")).toBe(true);
    expect(isOfflinePagePath("/events/summer-fest/sessions/s1")).toBe(true);
  });

  it("accepts the user's own agenda, tickets and speaker schedule pages", () => {
    expect(isOfflinePagePath("/speaker/schedule")).toBe(true);
    expect(isOfflinePagePath("/speaker/sessions")).toBe(false);
    expect(isOfflinePagePath("/my-agenda")).toBe(true);
    expect(isOfflinePagePath("/my-tickets")).toBe(true);
    expect(isOfflinePagePath("/my-tickets/")).toBe(true);
  });

  it("rejects signed-in, checkout and unknown pages", () => {
    expect(isOfflinePagePath("/dashboard")).toBe(false);
    expect(isOfflinePagePath("/my-agenda/build")).toBe(false);
    expect(isOfflinePagePath("/payment-history")).toBe(false);
    expect(isOfflinePagePath("/events/summer-fest/checkout/p1")).toBe(false);
    expect(isOfflinePagePath("/")).toBe(false);
  });
});
