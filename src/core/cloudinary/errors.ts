/**
 * Why a Cloudinary call failed, in the words a caller needs:
 * - `not_configured`: the three CLOUDINARY_* settings are not all set (this server, not the person).
 * - `rejected`: Cloudinary refused THIS file (not an image, a format that is not allowed).
 * - `unavailable`: anything else (down, slow, wrong credentials, rate limited): try again later.
 *
 * In its own file (no SDK, no env) so a feature can test for it with `instanceof` without loading
 * the client.
 */
export type CloudinaryErrorKind = "not_configured" | "rejected" | "unavailable";

export class CloudinaryError extends Error {
  constructor(
    readonly kind: CloudinaryErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "CloudinaryError";
  }
}
