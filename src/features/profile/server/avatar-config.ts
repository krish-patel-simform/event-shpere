import "server-only";
import type { CloudinaryClient } from "../../../core/cloudinary/cloudinary";

/**
 * How a profile photo looks when it is shown: a 256 px square cut around the face, in the best
 * format and quality the browser can use. Applied by Cloudinary on the way out, so changing it
 * never needs a new upload. 256 px is sharp for the biggest place it is shown (a 64 px circle on
 * a 3x screen).
 */
export const AVATAR_TRANSFORMATION = {
  width: 256,
  height: 256,
  crop: "fill",
  gravity: "face",
  fetch_format: "auto",
  quality: "auto",
} as const satisfies Parameters<CloudinaryClient["imageUrl"]>[1];

/**
 * What Cloudinary may accept, in ITS names for the formats (it calls a JPEG "jpg"). It checks them
 * against the bytes of the file, so a renamed PDF is refused whatever its name or type says.
 */
export const AVATAR_FORMATS = ["jpg", "png", "webp"] as const;

/**
 * The Cloudinary folder of profile photos. Production and everything else (local, tests, previews
 * of a developer) never share one, so a test upload can never be mistaken for a real photo.
 */
export function avatarFolder(): string {
  return process.env.NODE_ENV === "production"
    ? "event-sphere/avatars"
    : "event-sphere-dev/avatars";
}
