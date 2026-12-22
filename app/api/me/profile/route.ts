import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { profileResponseSchema } from "@/src/features/profile";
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
