import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { meResponseSchema } from "@/src/features/auth";
import { profileService } from "@/src/features/profile/server";

// `route` has already verified the access token and loaded the user: take it from the args.
// The response is parsed with the same schema the browser uses, so the contract cannot drift.
// It carries the user's email and permissions, so no cache may keep it.
export const GET = route(
  { auth: "signed-in", rateLimit: "user-read" },
  async ({ currentUser }) => {
    // Only an attendee has an account photo (PROFILE_PERSONAL_MANAGE), so nobody else is looked
    // up at all. It is only decoration for the top bar: if it cannot be read, the person is still
    // signed in and gets initials. It must never turn "who am I" into an error.
    const avatarUrl = currentUser.permissions.has(
      PERMISSION.PROFILE_PERSONAL_MANAGE,
    )
      ? await profileService
          .getMyAvatarUrl(currentUser.id)
          .catch((error: unknown) => {
            console.error(
              "[auth] profile photo not read for /me:",
              error instanceof Error ? error.message : error,
            );
            return null;
          })
      : null;

    return ok(
      meResponseSchema.parse({
        id: currentUser.id,
        firstName: currentUser.firstName,
        lastName: currentUser.lastName,
        email: currentUser.email,
        role: currentUser.role,
        // A Set serializes to {} in JSON, so turn it into an array.
        permissions: [...currentUser.permissions].sort(),
        avatarUrl,
      }),
      { headers: PER_USER_HEADERS },
    );
  },
);
