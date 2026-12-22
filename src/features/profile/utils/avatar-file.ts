import { ApiError } from "../../../core/api-client/base-api.service";
import { AVATAR_MAX_BYTES, AVATAR_TYPES } from "../constants";

const MAX_MB = AVATAR_MAX_BYTES / (1024 * 1024);

/**
 * A first quick check of the chosen file in the browser, so an obvious mistake never starts an
 * upload. The server checks everything again (and the real type from the bytes): this is only for
 * a fast, friendly answer. Null = looks fine.
 */
export function checkAvatarFile(file: {
  type: string;
  size: number;
}): string | null {
  if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) {
    return "Use a JPEG, PNG or WebP image.";
  }
  if (file.size === 0) return "That file is empty. Choose another photo.";
  if (file.size > AVATAR_MAX_BYTES) {
    return `The photo must be ${MAX_MB} MB or smaller.`;
  }
  return null;
}

/**
 * What to tell the person when changing the photo failed. A refusal of the file itself (400) and
 * "not available right now" (503) carry a message written for people; anything else is general, so
 * no technical detail is ever shown.
 */
export function avatarErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 400 || error.status === 503) return error.message;
    if (error.status === 429) {
      return "Too many photo changes. Wait a minute and try again.";
    }
    if (error.status === 0) return error.message;
  }
  return "We couldn't update your photo. Try again in a moment.";
}
