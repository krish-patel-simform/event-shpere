import {
  getCachePolicy,
  isOfflinePagePath,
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
      // Role-dependent: an admin gets more from the same URL
      "/api/speakers",
      "/api/speakers/jane-doe",
      "/api/venues",
      "/api/venues/abc/halls",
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
      // Signed-in pages
      "/dashboard",
      "/my-tickets",
      "/my-agenda",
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

describe("isOfflinePagePath (used by the page to ask for itself to be saved)", () => {
  it("accepts public pages", () => {
    expect(isOfflinePagePath("/events")).toBe(true);
    expect(isOfflinePagePath("/events/summer-fest")).toBe(true);
    expect(isOfflinePagePath("/events/summer-fest/sessions/s1")).toBe(true);
  });

  it("rejects signed-in, checkout and unknown pages", () => {
    expect(isOfflinePagePath("/dashboard")).toBe(false);
    expect(isOfflinePagePath("/my-tickets")).toBe(false);
    expect(isOfflinePagePath("/events/summer-fest/checkout/p1")).toBe(false);
    expect(isOfflinePagePath("/")).toBe(false);
  });
});
