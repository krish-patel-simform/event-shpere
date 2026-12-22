// Calls to the profile API, built on the shared axios instance. React Query hooks (../hooks) wrap
// these; components use the hooks. Every answer is parsed with the same Zod schema the server
// responds with. No request sends a user id: "me" is always the login (httpOnly cookie).
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  changePasswordResponseSchema,
  profileResponseSchema,
  type ChangePasswordBody,
  type ChangePasswordResponseDto,
  type ProfileDto,
  type UpdateProfileBody,
} from "../schemas/profile.schemas";

export const profileApiService = {
  /** The signed-in person's own details (GET /api/me/profile). */
  getMyProfile(): Promise<ProfileDto> {
    return apiRequest(
      { method: "GET", url: "/me/profile" },
      profileResponseSchema,
    );
  },

  /**
   * Saves the fields in `body` (PATCH /api/me/profile) and answers the profile as it is now. There
   * is no email in the body: the email address cannot be changed.
   */
  updateMyProfile(body: UpdateProfileBody): Promise<ProfileDto> {
    return apiRequest(
      { method: "PATCH", url: "/me/profile", data: body },
      profileResponseSchema,
    );
  },

  /**
   * Changes the signed-in person's password (PATCH /api/me/password) and answers how many other
   * sign-ins were ended. A wrong current password is a 400 with a `currentPassword` field error.
   */
  changeMyPassword(
    body: ChangePasswordBody,
  ): Promise<ChangePasswordResponseDto> {
    return apiRequest(
      { method: "PATCH", url: "/me/password", data: body },
      changePasswordResponseSchema,
    );
  },
};
