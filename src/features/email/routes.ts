/** Page paths of the email feature, so a route is renamed in one place (like USER_ROUTES). */
export const EMAIL_ROUTES = {
  /** The admin's list of emails that could not be delivered (the dead letter queue). */
  failures: "/admin/email-failures",
} as const;

/** The page of one failed email. `id` = the dead letter id from the API. */
export function emailFailureHref(id: string): string {
  return `${EMAIL_ROUTES.failures}/${id}`;
}
