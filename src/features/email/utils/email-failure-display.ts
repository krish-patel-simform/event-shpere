const EMAIL_TYPE_LABELS: Record<string, string> = {
  "account-setup": "Account setup",
  "cms-access": "Content access",
  "organizer-rejected": "Application rejected",
  "notification-email": "Notification",
};

/** What an email type is called on screen. An unknown type is shown as it is. */
export function emailTypeLabel(type: string): string {
  return EMAIL_TYPE_LABELS[type] ?? type;
}

/** True when the link inside the email has already stopped working (null = no known deadline). */
export function isLinkExpired(
  linkExpiresAt: string | null,
  now: Date = new Date(),
): boolean {
  return linkExpiresAt !== null && new Date(linkExpiresAt) <= now;
}
