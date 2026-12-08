/**
 * The facts the legal pages repeat. Change them here and both pages follow.
 *
 * TODO: set `LEGAL_CONTACT_EMAIL` to a mailbox you read before you give these pages to Google or
 * to real users: it is the address people write to about their data.
 */
export const LEGAL_APP_NAME = "EventSphere";
export const LEGAL_CONTACT_EMAIL = "support@eventsphere.example";

/** The date a page's wording last changed. Move it whenever the text changes. */
export const PRIVACY_LAST_UPDATED = "2026-12-08";
export const TERMS_LAST_UPDATED = "2026-12-08";

/** Where a person manages what apps may do in their Google account. */
export const GOOGLE_PERMISSIONS_URL =
  "https://myaccount.google.com/permissions";
export const GOOGLE_USER_DATA_POLICY_URL =
  "https://developers.google.com/terms/api-services-user-data-policy";

export const LEGAL_ROUTES = {
  privacy: "/privacy",
  terms: "/terms",
} as const;
