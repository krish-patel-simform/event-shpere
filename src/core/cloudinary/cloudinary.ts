import "server-only";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import {
  v2 as cloudinary,
  type TransformationOptions,
  type UploadApiErrorResponse,
  type UploadApiResponse,
} from "cloudinary";
import { env } from "../../config/env";
import { CloudinaryError } from "./errors";

// The ONE place Cloudinary is configured and called. Features hand it a stream and a public id and
// get back what was stored; none of them import the SDK, so the SDK can change here alone.

export { CloudinaryError, type CloudinaryErrorKind } from "./errors";

/** What Cloudinary reports about a file it stored: used to check it is the image we expected. */
export type StoredImage = {
  publicId: string;
  /** Detected from the bytes by Cloudinary: "jpg", "png", "webp"... */
  format: string;
  bytes: number;
  width: number;
  height: number;
};

/** A request that has not answered by then is given up (the SDK has no timeout option). */
export const CLOUDINARY_TIMEOUT_MS = 20_000;

/** Public ids only ever contain these: never something that could reach another path or API. */
const PUBLIC_ID_PATTERN = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/;

type Credentials = { cloudName: string; apiKey: string; apiSecret: string };

function credentials(): Credentials | null {
  const cloudName = env.CLOUDINARY_CLOUD_NAME;
  const apiKey = env.CLOUDINARY_API_KEY;
  const apiSecret = env.CLOUDINARY_API_SECRET;
  return cloudName && apiKey && apiSecret
    ? { cloudName, apiKey, apiSecret }
    : null;
}

let applied = false;

/** Applies the settings to the SDK once, and throws `not_configured` when they are missing. */
function ready(): Credentials {
  const found = credentials();
  if (!found) {
    throw new CloudinaryError(
      "not_configured",
      "Cloudinary is not configured (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET)",
    );
  }
  if (!applied) {
    cloudinary.config({
      cloud_name: found.cloudName,
      api_key: found.apiKey,
      api_secret: found.apiSecret,
      secure: true,
    });
    applied = true;
  }
  return found;
}

function assertPublicId(publicId: string): void {
  if (!PUBLIC_ID_PATTERN.test(publicId)) {
    throw new CloudinaryError("rejected", "Not a valid public id");
  }
}

/** A 400 is Cloudinary refusing the file itself; everything else is not the person's doing. */
function toUploadError(error: UploadApiErrorResponse | undefined) {
  const message = error?.message ?? "Cloudinary returned no result";
  return new CloudinaryError(
    error?.http_code === 400 ? "rejected" : "unavailable",
    message,
  );
}

/** Rejects when `work` has not settled within `ms`. The work itself cannot be cancelled. */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new CloudinaryError("unavailable", "Cloudinary timed out")),
      ms,
    );
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export const cloudinaryClient = {
  /** True when all three settings are present. */
  isConfigured(): boolean {
    return credentials() !== null;
  },

  /**
   * Streams one image to Cloudinary under `publicId` (the full path, folder included, so it is the
   * same in Cloudinary's fixed and dynamic folder modes). The file is NEVER held whole in memory:
   * the chunks pass from `body` straight on to Cloudinary. Never overwrites: a public id that
   * exists is an error. Only `allowedFormats` are accepted; Cloudinary checks them against the
   * bytes.
   *
   * If `body` itself fails (the caller's byte limit cuts it off, the browser disconnects), that
   * error comes back unchanged, so the caller can tell "too big" from "Cloudinary is down".
   */
  async upload(input: {
    body: ReadableStream<Uint8Array>;
    publicId: string;
    allowedFormats: readonly string[];
  }): Promise<StoredImage> {
    assertPublicId(input.publicId);
    ready();

    const stored = new Promise<UploadApiResponse>((resolve, reject) => {
      const sink = cloudinary.uploader.upload_stream(
        {
          public_id: input.publicId,
          resource_type: "image",
          overwrite: false,
          allowed_formats: [...input.allowedFormats],
        },
        (error, result) => {
          if (error || !result) reject(toUploadError(error));
          else resolve(result);
        },
      );
      // pipeline() ends the sink when the body ends, and destroys it when either side fails. A
      // failure of the body is passed on as it is; the sink's own failure arrives in the callback.
      pipeline(
        Readable.fromWeb(input.body as unknown as NodeReadableStream),
        sink,
      ).catch(reject);
    });

    const result = await withTimeout(stored, CLOUDINARY_TIMEOUT_MS);
    return {
      publicId: result.public_id,
      format: result.format,
      bytes: result.bytes,
      width: result.width,
      height: result.height,
    };
  },

  /**
   * Deletes one image and clears it from the CDN. Deleting what is already gone is fine ("not
   * found"), so a repeated delete is safe. Anything else is `unavailable`.
   */
  async destroy(publicId: string): Promise<void> {
    assertPublicId(publicId);
    ready();
    try {
      const answer = await withTimeout(
        cloudinary.uploader.destroy(publicId, {
          resource_type: "image",
          invalidate: true,
        }) as Promise<{ result?: string }>,
        CLOUDINARY_TIMEOUT_MS,
      );
      if (answer.result !== "ok" && answer.result !== "not found") {
        throw new CloudinaryError(
          "unavailable",
          `Cloudinary did not delete the image (${String(answer.result)})`,
        );
      }
    } catch (error) {
      if (error instanceof CloudinaryError) throw error;
      throw new CloudinaryError(
        "unavailable",
        error instanceof Error ? error.message : "Cloudinary delete failed",
      );
    }
  },

  /**
   * The public https URL of an image with `transformation` applied on the way out (a crop, a
   * size, the best format for the browser). Built here, never fetched: showing an image never
   * calls the API. Null when Cloudinary is not configured (the page then shows initials).
   */
  imageUrl(
    publicId: string,
    transformation: TransformationOptions,
  ): string | null {
    const found = credentials();
    if (!found || !PUBLIC_ID_PATTERN.test(publicId)) return null;
    return cloudinary.url(publicId, {
      cloud_name: found.cloudName,
      secure: true,
      transformation,
    });
  },
};

export type CloudinaryClient = typeof cloudinaryClient;
