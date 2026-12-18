import {
  Ban,
  CalendarClock,
  CalendarX,
  CircleAlert,
  CircleCheck,
  Lock,
  Megaphone,
  Undo2,
  UserCheck,
  Vote,
} from "lucide-react";
import type { NotificationType } from "../schemas/notification.schema";
import type {
  NotificationTone,
  NotificationTypeMeta,
} from "../types/notification";

/** The icon and colour of each type (client only; the names and channels are in the registry). */
export const NOTIFICATION_TYPE_META: Record<
  NotificationType,
  NotificationTypeMeta
> = {
  password_changed: { tone: "neutral", icon: Lock },
  registration_confirmed: { tone: "success", icon: CircleCheck },
  payment_failed: { tone: "danger", icon: CircleAlert },
  refund_processed: { tone: "brand", icon: Undo2 },
  registration_cancelled: { tone: "neutral", icon: Ban },
  checked_in: { tone: "success", icon: UserCheck },
  event_cancelled: { tone: "danger", icon: CalendarX },
  session_updated: { tone: "warning", icon: CalendarClock },
  session_cancelled: { tone: "danger", icon: CalendarX },
  announcement: { tone: "brand", icon: Megaphone },
  poll_opened: { tone: "brand", icon: Vote },
};

/** Classes of the round icon, per tone. All pairs are soft background + readable text. */
export const TONE_CLASSES: Record<NotificationTone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  brand: "bg-brand-soft text-brand-soft-foreground",
  neutral: "bg-surface-subtle text-muted",
};
