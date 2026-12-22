// Calls to the profile API, built on the shared axios instance. React Query hooks (../hooks) wrap
// these; components use the hooks. Every answer is parsed with the same Zod schema the server
// responds with. No request sends a user id: "me" is always the login (httpOnly cookie).
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  profileResponseSchema,
  type ProfileDto,
} from "../schemas/profile.schemas";

export const profileApiService = {
  /** The signed-in person's own details (GET /api/me/profile). */
  getMyProfile(): Promise<ProfileDto> {
    return apiRequest(
      { method: "GET", url: "/me/profile" },
      profileResponseSchema,
    );
  },
};
