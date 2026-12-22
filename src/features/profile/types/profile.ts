import type { ProfileDto } from "../schemas/profile.schemas";

/**
 * The signed-in person's own details, as the "Profile & settings" page shows them: exactly what
 * GET /api/me/profile answers. The email address is shown but can never be changed: it is the
 * login, so there is no field, form value or API field for it.
 */
export type ProfileDetails = ProfileDto;

/** One email-notification choice. The switches are shown but not working yet (no API). */
export type NotificationTopic = {
  id: string;
  label: string;
  description: string;
};

/** A setting the design shows that the app cannot do yet. */
export type UnavailableFeature = {
  id: string;
  label: string;
  description: string;
};
