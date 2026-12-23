import "server-only";
import { randomUUID } from "node:crypto";
import type { CloudinaryClient } from "../../../core/cloudinary/cloudinary";
import { CloudinaryError } from "../../../core/cloudinary/errors";
import { createByteLimit } from "../../../core/http/byte-limit";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import {
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../../../core/http/errors";
import { AVATAR_MAX_BYTES } from "../constants";
import type { AvatarResponseDto } from "../schemas/profile.schemas";
import {
  AVATAR_FORMATS,
  AVATAR_TRANSFORMATION,
  avatarFolder,
} from "./avatar-config";
import {
  profileRepository,
  type ProfileRepository,
} from "./profile.repository";
import { cloudinaryClient } from "../../../core/cloudinary/cloudinary";

/** A photo as it arrived: the raw bytes of the request, still streaming. Never read whole. */
export type AvatarUpload = { body: ReadableStream<Uint8Array> };

export type AvatarServiceDeps = {
  profileRepository: Pick<ProfileRepository, "replaceAvatarPublicId">;
  images: Pick<CloudinaryClient, "isConfigured" | "upload" | "destroy">;
  /** The public URL of a stored photo, or null when it cannot be built. */
  avatarUrlFor: (publicId: string) => string | null;
  /** The Cloudinary folder of profile photos: nothing outside it is ever deleted from here. */
  folder: string;
  /** A fresh random id for the file name (never the user id: it would show whose photo it is). */
  newId: () => string;
};

const UNAVAILABLE =
  "Profile photos are not available right now. Try again later.";
const NOT_AN_IMAGE = "Use a JPEG, PNG or WebP image.";
const TOO_BIG = `The photo must be ${AVATAR_MAX_BYTES / (1024 * 1024)} MB or smaller`;

// A factory with injected dependencies, so tests can pass fakes instead of the real DB and Cloudinary.
export function createAvatarService(deps: AvatarServiceDeps) {
  const ownsPublicId = (publicId: string) =>
    publicId.startsWith(`${deps.folder}/`);

  /**
   * Best effort: an image left behind only takes space in Cloudinary, so a failed delete is logged
   * (the message only: never the id of a person's file with their name) and never fails the
   * request. Only files in the profile photo folder are ever deleted from here.
   */
  async function discard(publicId: string): Promise<void> {
    if (!ownsPublicId(publicId)) return;
    try {
      await deps.images.destroy(publicId);
    } catch (error) {
      console.error(
        "[profile] profile photo not deleted from Cloudinary:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  return {
    /**
     * AUTH-4: the signed-in person's new profile photo. The request body IS the image: it streams
     * through a byte counter straight on to Cloudinary and is never held whole here. In order:
     * 1. Cloudinary must be set up (503 when it is not);
     * 2. stream the photo to a NEW random public id (too big = 400, not an image = 400, Cloudinary
     *    down = 503);
     * 3. check what Cloudinary says it stored (a format we allow, real dimensions, the size);
     * 4. save the new id (one transaction, which also says which photo it replaced);
     * 5. only now delete the old photo: if anything above failed, the person keeps the old one.
     * A photo uploaded but not saved is deleted again.
     */
    async replaceMyAvatar(
      userId: string,
      upload: AvatarUpload,
    ): Promise<AvatarResponseDto> {
      if (!deps.images.isConfigured()) {
        throw new ServiceUnavailableError("AVATAR_UNAVAILABLE", UNAVAILABLE);
      }

      // Counts the bytes as they pass and cuts the stream off past the limit: the content-length
      // header can be missing (chunked) or wrong, so it is not enough.
      const limit = createByteLimit(AVATAR_MAX_BYTES);
      const publicId = `${deps.folder}/${deps.newId()}`;

      let stored;
      try {
        stored = await deps.images.upload({
          body: upload.body.pipeThrough(limit.stream),
          publicId,
          allowedFormats: AVATAR_FORMATS,
        });
      } catch (error) {
        if (limit.exceeded()) throw new ValidationError(TOO_BIG);
        if (error instanceof CloudinaryError) {
          if (error.kind === "rejected")
            throw new ValidationError(NOT_AN_IMAGE);
          console.error(
            "[profile] profile photo upload failed:",
            error.message,
          );
          // A timed-out upload cannot be cancelled: Cloudinary may still store the file under
          // this new id, and nothing would ever point to it. Delete it (best effort; "not found"
          // is fine when nothing was stored). The person's current photo is never touched here.
          await discard(publicId);
          throw new ServiceUnavailableError("AVATAR_UNAVAILABLE", UNAVAILABLE);
        }
        // The browser went away in the middle of the upload: there is nobody to answer.
        throw error;
      }

      // Trust what Cloudinary detected from the bytes, not the file name or the header.
      const acceptable =
        stored.publicId === publicId &&
        (AVATAR_FORMATS as readonly string[]).includes(stored.format) &&
        stored.width > 0 &&
        stored.height > 0 &&
        stored.bytes <= AVATAR_MAX_BYTES;
      if (!acceptable) {
        await discard(stored.publicId);
        throw new ValidationError(NOT_AN_IMAGE);
      }

      let replaced: { previous: string | null } | null;
      try {
        replaced = await deps.profileRepository.replaceAvatarPublicId(
          userId,
          stored.publicId,
        );
      } catch (error) {
        await discard(stored.publicId);
        throw error;
      }
      if (!replaced) {
        await discard(stored.publicId);
        throw new NotFoundError("Profile not found");
      }

      if (replaced.previous && replaced.previous !== stored.publicId) {
        await discard(replaced.previous);
      }
      return { avatarUrl: deps.avatarUrlFor(stored.publicId) };
    },

    /**
     * Takes the signed-in person's photo away: initials are shown again. The id is cleared first,
     * then the image is deleted from Cloudinary (best effort). Removing when there is no photo is
     * fine and answers the same: it can be sent twice.
     */
    async removeMyAvatar(userId: string): Promise<AvatarResponseDto> {
      const replaced = await deps.profileRepository.replaceAvatarPublicId(
        userId,
        null,
      );
      if (!replaced) throw new NotFoundError("Profile not found");
      if (replaced.previous) await discard(replaced.previous);
      return { avatarUrl: null };
    },
  };
}

export type AvatarService = ReturnType<typeof createAvatarService>;

export const avatarService = createAvatarService({
  profileRepository,
  images: cloudinaryClient,
  avatarUrlFor: (publicId) =>
    cloudinaryClient.imageUrl(publicId, AVATAR_TRANSFORMATION),
  folder: avatarFolder(),
  newId: randomUUID,
});
