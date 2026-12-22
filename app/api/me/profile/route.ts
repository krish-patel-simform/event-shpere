import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  ForbiddenError,
  ok,
  parseBody,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  profileResponseSchema,
  updateProfileBodySchema,
  type ProfileDto,
} from "@/src/features/profile";
import { profileService } from "@/src/features/profile/server";

type Caller = { permissions: ReadonlySet<string> };

/** Phone, city, postal code and the photo are only for attendees (PROFILE_PERSONAL_MANAGE). */
const hasPersonalDetails = (caller: Caller) =>
  caller.permissions.has(PERMISSION.PROFILE_PERSONAL_MANAGE);

/**
 * What this caller may see of their own profile. Someone without personal details gets none of
 * them, even if a row holds some (an account that was an attendee, or saved them before the rule):
 * the page only ever shows what the role has.
 */
function visibleTo(caller: Caller, profile: ProfileDto): ProfileDto {
  if (hasPersonalDetails(caller)) return profile;
  return {
    ...profile,
    phone: null,
    city: null,
    postalCode: null,
    avatarUrl: null,
  };
}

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
    return ok(profileResponseSchema.parse(visibleTo(currentUser, profile)), {
      headers: PER_USER_HEADERS,
    });
  },
);

// Saves only the fields that were sent: names in `users`, phone, city and postal code in
// `user_profiles`. The body is strict, so the email address (or a role, status, id...) is a 400:
// it can never be changed here. Whose profile this is comes from the login, never the body.
// Phone, city and postal code are an attendee's: anyone else who sends one gets a 403 (the page
// does not even show them), so the API says the same as the page.
export const PATCH = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.PROFILE_MANAGE],
    rateLimit: "user-write",
  },
  async ({ req, currentUser }) => {
    const body = await parseBody(req, updateProfileBodySchema);

    const sendsPersonalDetails =
      body.phone !== undefined ||
      body.city !== undefined ||
      body.postalCode !== undefined;
    if (sendsPersonalDetails && !hasPersonalDetails(currentUser)) {
      throw new ForbiddenError(
        "Phone, city and postal code are not part of your account",
        "PERSONAL_DETAILS_NOT_ALLOWED",
      );
    }

    const profile = await profileService.updateMyProfile(currentUser.id, body);
    return ok(profileResponseSchema.parse(visibleTo(currentUser, profile)), {
      headers: PER_USER_HEADERS,
    });
  },
);
