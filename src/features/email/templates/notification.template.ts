import type { RenderedEmail } from "./account-setup.template";
import { escapeHtml } from "./escape-html";

/** What the email of a notification is built from. Plain data: no dependency on the notifications feature. */
export type NotificationEmailData = {
  firstName: string;
  /** Typed by an organizer: escaped before it goes into HTML. */
  title: string;
  /** Typed by an organizer; may be empty. */
  body: string;
  isUrgent: boolean;
  /** An absolute link to open the thing the notification is about, with its text. */
  action?: { label: string; url: string };
};

/** One line: a title that holds a line break must not become a second email header. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/**
 * The email of a notification (today: an urgent announcement). One generic layout for every type,
 * built from the notification row: a greeting, the title, the message, and a link when there is
 * somewhere to go.
 */
export function notificationEmail(data: NotificationEmailData): RenderedEmail {
  const title = oneLine(data.title);
  const subject = data.isUrgent ? `Urgent: ${title}` : title;

  const name = escapeHtml(data.firstName);
  const safeTitle = escapeHtml(title);
  const message = escapeHtml(data.body.trim()).replace(/\r?\n/g, "<br>");
  const link = data.action
    ? `<p><a href="${escapeHtml(data.action.url)}">${escapeHtml(data.action.label)}</a></p>`
    : "";

  const html = `
<p>Hi ${name},</p>
${data.isUrgent ? "<p><strong>Urgent</strong></p>" : ""}
<p><strong>${safeTitle}</strong></p>
${message ? `<p>${message}</p>` : ""}
${link}
<p>You get this email because you are registered for an event on EventSphere.</p>
`
    .replace(/\n{2,}/g, "\n")
    .trim();

  const text = [
    `Hi ${data.firstName},`,
    "",
    ...(data.isUrgent ? ["URGENT", ""] : []),
    title,
    ...(data.body.trim() ? ["", data.body.trim()] : []),
    ...(data.action ? ["", `${data.action.label}: ${data.action.url}`] : []),
    "",
    "You get this email because you are registered for an event on EventSphere.",
  ].join("\n");

  return { subject, html, text };
}
