import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseBody, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  changePasswordBodySchema,
  changePasswordResponseSchema,
} from "@/src/features/profile";
import { passwordChangeService } from "@/src/features/profile/server";

// The signed-in person changes their own password. No id anywhere: whose password this is comes
// from the login, so nobody can change someone else's here. A wrong current password is a 400 on
// that field (never a 401, which the client reads as "logged out"), and wrong guesses are limited
// per account. The sign-in in use stays; every other one is ended.
export const PATCH = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.PROFILE_MANAGE],
    rateLimit: "user-write",
  },
  async ({ req, currentUser }) => {
    const body = await parseBody(req, changePasswordBodySchema);
    const result = await passwordChangeService.changeMyPassword(
      { id: currentUser.id, sessionId: currentUser.sessionId },
      body,
    );
    return ok(changePasswordResponseSchema.parse(result), {
      headers: PER_USER_HEADERS,
    });
  },
);
