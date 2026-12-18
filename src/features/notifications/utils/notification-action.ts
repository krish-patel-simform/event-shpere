// These come from each feature's `routes.ts` and NOT from its index.ts, on purpose (a narrow,
// documented exception to "import other features only through their index"): a routes file is
// plain path builders with no imports, while the index also exports React components. The push
// worker runs outside Next, under Node with the `react-server` condition (scripts/email-worker.ts),
// where `react.createContext` does not exist, so loading a component barrel there crashes the
// worker on its first job. Keep these imports free of components.
import { AGENDA_ROUTES } from "../../agenda/routes";
import { publicEventHref } from "../../events/routes";
import {
  PAYMENT_HISTORY_ROUTES,
  receiptPath,
} from "../../payment-history/routes";
import { attendeePollHref } from "../../polls/routes";
import { myTicketPath, REGISTRATION_ROUTES } from "../../registrations/routes";
import type {
  NotificationAction,
  NotificationType,
} from "../schemas/notification.schema";

/** What the link of a notification is built from: its type and the rows it points at. */
export type NotificationLinkSource = {
  type: NotificationType;
  /** The event the notification is about; null once the event was deleted. */
  eventId: string | null;
  eventSlug: string | null;
  /** The payment behind it (a paid ticket); its receipt in the payment history has the same id. */
  paymentId: string | null;
  refundId: string | null;
  pollId: string | null;
};

/**
 * Where "Open" goes. Worked out from the type and the linked row each time, never stored: a stored
 * URL goes stale when a page moves and could point off-site. Returns undefined when there is
 * nothing to open (the event was deleted, or the type has no page).
 */
export function notificationAction(
  source: NotificationLinkSource,
): NotificationAction | undefined {
  switch (source.type) {
    case "registration_confirmed":
      // A PAID ticket is also a payment: its receipt in the payment history (a receipt has the
      // payment's id). A free ticket has no payment, so it opens the ticket itself.
      if (source.paymentId) {
        return { label: "View receipt", href: receiptPath(source.paymentId) };
      }
      return {
        label: "View ticket",
        href: source.eventId
          ? myTicketPath(source.eventId)
          : REGISTRATION_ROUTES.myTickets,
      };
    case "registration_cancelled":
    case "checked_in":
      // The page of THIS ticket, with its QR code, straight away. Without the event (it was
      // deleted) the list is the best there is.
      return {
        label: "View ticket",
        href: source.eventId
          ? myTicketPath(source.eventId)
          : REGISTRATION_ROUTES.myTickets,
      };
    case "payment_failed":
      return { label: "View payments", href: PAYMENT_HISTORY_ROUTES.list };
    case "refund_processed":
      return source.refundId
        ? { label: "View receipt", href: receiptPath(source.refundId) }
        : { label: "View payments", href: PAYMENT_HISTORY_ROUTES.list };
    case "event_cancelled":
    case "announcement":
      return source.eventSlug
        ? { label: "View event", href: publicEventHref(source.eventSlug) }
        : undefined;
    case "session_updated":
    case "session_cancelled":
      return { label: "View agenda", href: AGENDA_ROUTES.mine };
    case "poll_opened":
      return source.pollId
        ? { label: "Open poll", href: attendeePollHref(source.pollId) }
        : undefined;
    case "password_changed":
      return undefined;
  }
}
