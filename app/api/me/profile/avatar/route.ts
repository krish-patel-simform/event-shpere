import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route, ValidationError } from "@/src/core/http";
import {
  AVATAR_MAX_BYTES,
  AVATAR_TYPES,
  avatarResponseSchema,
} from "@/src/features/profile";
import { avatarService } from "@/src/features/profile/server";

// The signed-in person's profile photo. No id anywhere: whose photo it is comes from the login.
// Only an attendee has this photo (PROFILE_PERSONAL_MANAGE): a speaker's photo is part of the
// speaker profile (Strapi), and organizers and admins have none.

// Replaces the photo. The request BODY is the image itself (not a multipart form), with its type
// in Content-Type: the bytes stream straight on to Cloudinary and are never read whole into
// memory, and nothing is stored on this server. Cloudinary checks the real type from the bytes.
export const POST = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.PROFILE_PERSONAL_MANAGE],
    rateLimit: "user-upload",
  },
  async ({ req, currentUser }) => {
    // Fast "no" before a byte moves. The service also counts the bytes as they stream, since the
    // length header can be missing or wrong.
    const type = (req.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!(AVATAR_TYPES as readonly string[]).includes(type)) {
      throw new ValidationError("Use a JPEG, PNG or WebP image.");
    }
    if (!req.body) throw new ValidationError("The photo is missing");
    if (Number(req.headers.get("content-length")) > AVATAR_MAX_BYTES) {
      throw new ValidationError(
        `The photo must be ${AVATAR_MAX_BYTES / (1024 * 1024)} MB or smaller`,
      );
    }

    const result = await avatarService.replaceMyAvatar(currentUser.id, {
      body: req.body,
    });
    return ok(avatarResponseSchema.parse(result), {
      headers: PER_USER_HEADERS,
    });
  },
);

// Takes the photo away (initials again). Sending it twice is fine.
export const DELETE = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.PROFILE_PERSONAL_MANAGE],
    rateLimit: "user-write",
  },
  async ({ currentUser }) => {
    const result = await avatarService.removeMyAvatar(currentUser.id);
    return ok(avatarResponseSchema.parse(result), {
      headers: PER_USER_HEADERS,
    });
  },
);
