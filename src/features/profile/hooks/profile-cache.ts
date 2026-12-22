import { accountQueryKeys } from "../../../core/api-client/account-cache";

/** One place for the query keys, so a later save can refresh what it changed. */
export const profileQueryKeys = {
  /** The signed-in person's own details (GET /api/me/profile). */
  me: accountQueryKeys.profile,
};
