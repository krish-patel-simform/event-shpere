import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseBody, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  profileResponseSchema,
  updateProfileBodySchema,
} from "@/src/features/profile";
import { profileService } from "@/src/features/profile/server";

// The signed-in person's own "Profile & settings" details. No id in the URL or the query: whose
// profile this is comes from the login, so nobody can read someone else's here. It carries the
// email and phone number, so no cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.PROFILE_VIEW],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const profile = await profileService.getMyProfile(currentUser.id);
    return ok(profileResponseSchema.parse(profile), {
      headers: PER_USER_HEADERS,
    });
  },
);

// Saves only the fields that were sent: names in `users`, phone, city and postal code in
// `user_profiles`. The body is strict, so the email address (or a role, status, id...) is a 400:
// it can never be changed here. Whose profile this is comes from the login, never the body.
export const PATCH = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.PROFILE_MANAGE],
    rateLimit: "user-write",
  },
  async ({ req, currentUser }) => {
    const body = await parseBody(req, updateProfileBodySchema);
    const profile = await profileService.updateMyProfile(currentUser.id, body);
    return ok(profileResponseSchema.parse(profile), {
      headers: PER_USER_HEADERS,
    });
  },
);
