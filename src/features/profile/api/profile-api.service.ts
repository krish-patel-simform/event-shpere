// Calls to the profile API, built on the shared axios instance. React Query hooks (../hooks) wrap
// these; components use the hooks. Every answer is parsed with the same Zod schema the server
// responds with. No request sends a user id: "me" is always the login (httpOnly cookie).
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  avatarResponseSchema,
  changePasswordResponseSchema,
  profileResponseSchema,
  type AvatarResponseDto,
  type ChangePasswordBody,
  type ChangePasswordResponseDto,
  type ProfileDto,
  type UpdateProfileBody,
} from "../schemas/profile.schemas";

/** A 2 MB photo on a slow phone connection: well over the 15 seconds the other calls get. */
export const AVATAR_UPLOAD_TIMEOUT_MS = 60_000;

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

  /**
   * Sets the signed-in person's profile photo (POST /api/me/profile/avatar) and answers where it
   * is now. The file itself is the request body, with its type as Content-Type (not a multipart
   * form), so the server can stream it on without reading it whole. A longer timeout than the
   * usual 15 seconds: a photo can be slow to send from a phone.
   */
  replaceMyAvatar(file: File): Promise<AvatarResponseDto> {
    return apiRequest(
      {
        method: "POST",
        url: "/me/profile/avatar",
        data: file,
        headers: { "Content-Type": file.type },
        timeout: AVATAR_UPLOAD_TIMEOUT_MS,
      },
      avatarResponseSchema,
    );
  },

  /** Takes the profile photo away (DELETE /api/me/profile/avatar): initials are shown again. */
  removeMyAvatar(): Promise<AvatarResponseDto> {
    return apiRequest(
      { method: "DELETE", url: "/me/profile/avatar" },
      avatarResponseSchema,
    );
  },
};
