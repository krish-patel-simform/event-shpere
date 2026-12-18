// Server-only entry of the email feature. Other features enqueue emails through these
// functions and never touch BullMQ directly. The worker is started by scripts/email-worker.ts.
import "server-only";

export {
  enqueueAccountSetupEmail,
  enqueueCmsAccessEmail,
  enqueueNotificationEmails,
  enqueueOrganizerRejectedEmail,
} from "./email.queue";
// The dead letter queue: emails that failed all their attempts, for the admin to retry once.
export {
  emailDeadLetterService,
  type EmailDeadLetterService,
} from "./email-dead-letter.service";
// Email verification codes (OTP): generated and hashed here, stored in Redis, sent directly.
export { createEmailOtp, hashEmailOtp, type EmailOtp } from "./email-otp";
export { emailOtpStore, type EmailOtpStore } from "./email-otp.store";
// The cooldown between two "forgot password" requests for the same address.
export {
  passwordResetCooldownStore,
  type PasswordResetCooldownStore,
} from "./password-reset-cooldown.store";
export {
  sendNotificationEmail,
  sendPasswordResetEmail,
  sendVerificationCodeEmail,
} from "./email.service";
export { EMAIL_OTP_TTL_MINUTES } from "../constants";
