import { notificationTypeSchema } from "../schemas/notification.schema";
import type { NotificationPreference } from "../types/notification";
import { channelsFor, NOTIFICATION_TYPE_LABELS } from "./notification-registry";

/**
 * The rows of the (not yet saveable) delivery preferences card: one per type, showing the channels
 * the situation matrix uses today. Built from the registry, so the card can never disagree with
 * what is really sent. An urgent announcement is also emailed; the row shows the normal case.
 */
export const NOTIFICATION_PREFERENCES: NotificationPreference[] =
  notificationTypeSchema.options.map((type) => {
    const channels = channelsFor(type);
    return {
      id: type,
      label: NOTIFICATION_TYPE_LABELS[type],
      email: channels.includes("email"),
      push: channels.includes("push"),
    };
  });
