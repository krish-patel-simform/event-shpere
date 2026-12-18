import type { DeadLetterErrorCode } from "../schemas/notification-job.schema";
import type { NotificationDeadLetterDto } from "../schemas/notification-dead-letter.schema";
import { NOTIFICATION_TYPE_LABELS } from "./notification-registry";

// The words of the admin's "Notification failures" screen. The API sends only codes and ids, so
// everything an admin reads (what failed, why, what to do) is written here.

const CHANNEL_LABELS: Record<NotificationDeadLetterDto["channel"], string> = {
  in_app: "In-app",
  push: "Push",
};

export function failureChannelLabel(
  channel: NotificationDeadLetterDto["channel"],
): string {
  return CHANNEL_LABELS[channel];
}

/** The kind of notification, or a plain sentence when it was deleted since it failed. */
export function failureTypeLabel(
  type: NotificationDeadLetterDto["type"],
): string {
  return type === null
    ? "Deleted notification"
    : NOTIFICATION_TYPE_LABELS[type];
}

const REASONS: Record<DeadLetterErrorCode, { label: string; hint: string }> = {
  REDIS_UNAVAILABLE: {
    label: "Redis was unreachable",
    hint: "Check that Redis is running and reachable, then retry.",
  },
  TIMEOUT: {
    label: "The delivery timed out",
    hint: "Retry. If it keeps timing out, check the worker and its connections.",
  },
  INVALID_JOB: {
    label: "The job was not valid",
    hint: "A retry builds a new job from the notification, so it is safe.",
  },
  PUSH_RATE_LIMITED: {
    label: "The push service asked us to slow down",
    hint: "Wait a few minutes, then retry.",
  },
  PUSH_PROVIDER_UNAVAILABLE: {
    label: "The push service was unavailable",
    hint: "Retry once the push service is back.",
  },
  PUSH_REJECTED: {
    label: "The push service refused the request",
    hint: "A retry fails again until this is fixed. Check that the website and the worker use the same VAPID keys, or discard it.",
  },
  PUSH_NOT_CONFIGURED: {
    label: "Push is not set up on the worker",
    hint: "Set the three VAPID variables where the worker runs, then retry.",
  },
  UNKNOWN: {
    label: "Unknown failure",
    hint: "Check the worker's logs, then retry or discard.",
  },
};

export function failureReason(code: DeadLetterErrorCode): {
  label: string;
  hint: string;
} {
  return REASONS[code];
}
