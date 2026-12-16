// Client-safe public API of the email feature. Never export anything from ./server here.
export { AdminEmailFailures } from "./components/AdminEmailFailures";
export { EmailFailureDetail } from "./components/EmailFailureDetail";
export { EMAIL_ROUTES, emailFailureHref } from "./routes";
export {
  emailDeadLetterDetailSchema,
  emailDeadLetterListItemSchema,
  emailDeadLetterParamSchema,
  getEmailDeadLettersQuerySchema,
  getEmailDeadLettersResponseSchema,
  retryEmailDeadLetterResponseSchema,
  type EmailDeadLetterDetailDto,
  type EmailDeadLetterListItemDto,
  type GetEmailDeadLettersQuery,
  type RetryEmailDeadLetterDto,
} from "./schemas/email-dead-letter.schemas";
