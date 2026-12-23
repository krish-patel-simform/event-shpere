import type { ProfileDto } from "../schemas/profile.schemas";

/**
 * The signed-in person's own details, as the "Profile & settings" page shows them: exactly what
 * GET /api/me/profile answers. The email address is shown but can never be changed: it is the
 * login, so there is no field, form value or API field for it.
 */
export type ProfileDetails = ProfileDto;

/**
 * The picture on "Profile & settings" and what can be done with it. It differs by who is signed in:
 * - `account`: an attendee's photo (Cloudinary): upload, replace and remove.
 * - `speaker`: a speaker's public photo (the speaker profile, stored in the CMS): upload and
 *   replace, there is no remove.
 * - `none`: organizers and admins have no photo: initials, and nothing to change.
 * `url` is null while there is no photo (or the speaker's profile has not loaded yet). For a
 * speaker the photo comes from a separate request, so `isLoading` and `isError` say when null
 * means "not known" and not "no photo".
 */
export type ProfilePhoto =
  | { kind: "none" }
  | {
      kind: "account";
      url: string | null;
      upload: (file: File) => Promise<unknown>;
      remove: () => Promise<unknown>;
    }
  | {
      kind: "speaker";
      url: string | null;
      /** The speaker profile is still loading: whether there is a photo is not known yet. */
      isLoading?: boolean;
      /** The speaker profile could not be loaded: whether there is a photo is not known. */
      isError?: boolean;
      upload: (file: File) => Promise<unknown>;
    };
