// Server-only entry of the notifications feature: what route handlers and other features' services
// import (never the feature's own index.ts barrel, which is for the browser).
import "server-only";

export {
  STREAM_CHECK_EVERY_MS,
  STREAM_MAX_MS,
  STREAM_SAFETY_REFRESH_MS,
} from "../constants";
export { notificationChangeSignal } from "./notification-change-signal";
export {
  notificationService,
  type NotificationActor,
  type NotificationService,
  type NotifyInput,
  type NotifyManyInput,
  type NotifyResult,
} from "./notification.service";
export type { DbExecutor, DbTransaction } from "./notification.repository";
export {
  notificationRetentionService,
  type NotificationRetentionService,
} from "./notification-retention.service";
// The email worker's handler for a `notification-email` job (passed in by scripts/email-worker.ts).
export { processNotificationEmail } from "./notification-email.processor";
export {
  notificationDeadLetterService,
  type NotificationDeadLetterService,
} from "./notification-dead-letter.service";
export {
  pushSubscriptionService,
  type PushSubscriptionService,
} from "./push-subscription.service";
