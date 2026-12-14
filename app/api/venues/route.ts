import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { getCurrentUser } from "@/src/core/auth/server/auth-guards";
import {
  created,
  paginated,
  parseBody,
  parseQuery,
  route,
  viewerDependentHeaders,
} from "@/src/core/http";
import {
  createVenueBodySchema,
  createVenueResponseSchema,
  venueListQuerySchema,
  venueListResponseSchema,
} from "@/src/features/venues";
import { venueService } from "@/src/features/venues/server";

// Public: a page of venues, with search (name or city), status, sort and paging. Guests only get
// active venues; a signed-in admin with VENUE_MANAGE sees inactive ones too (and can filter them).
// The answer depends on the cookie: the admin's answer is `no-store` (the service worker never
// saves it), the plain one may be saved for offline use.
export const GET = route(
  { auth: "public", rateLimit: "public-read-ip" },
  async ({ req }) => {
    const query = parseQuery(req, venueListQuerySchema);
    const user = await getCurrentUser();
    const canManage = user?.permissions.has(PERMISSION.VENUE_MANAGE) ?? false;
    const { items, meta } = await venueService.listVenues(query, {
      canManage,
    });
    return paginated(venueListResponseSchema.parse(items), meta, {
      headers: viewerDependentHeaders(canManage),
    });
  },
);

// An admin adds a venue together with its halls. Anyone else gets 401/403 from the wrapper.
export const POST = route(
  { permission: [PERMISSION.VENUE_MANAGE], rateLimit: "user-write" },
  async ({ req, currentUser }) => {
    const body = await parseBody(req, createVenueBodySchema);
    const venue = await venueService.createVenue(body, currentUser);
    return created(createVenueResponseSchema.parse(venue));
  },
);
