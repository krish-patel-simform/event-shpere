import type {
  EmailDeadLetterDetailDto,
  EmailDeadLetterEnvelope,
  EmailDeadLetterListItemDto,
} from "../schemas/email-dead-letter.schemas";
import type { EmailDeadLetterRecord } from "../server/email-dead-letter.repository";

// 2026-12-10 09:00 UTC: the email job was created; one minute later its last attempt failed.
export const CREATED_AT = Date.UTC(2026, 11, 10, 9, 0, 0);
export const FAILED_AT = Date.UTC(2026, 11, 10, 9, 1, 0);

/** The secret in each link: a test fails if it ever shows up in an API answer. */
export const SETUP_TOKEN = "secret-setup-token";
export const CMS_TOKEN = "secret-cms-token";

export const accountSetupData = {
  to: "olga@acme.test",
  firstName: "Olga",
  passwordSetupUrl: `https://app.test/set-password?token=${SETUP_TOKEN}`,
  loginUrl: "https://app.test/login",
  expiresInHours: 24,
};

export const cmsAccessData = {
  to: "olga@acme.test",
  firstName: "Olga",
  registerUrl: `http://cms.test/admin/auth/register?registrationToken=${CMS_TOKEN}`,
};

export function deadLetterEnvelope(
  overrides: Partial<EmailDeadLetterEnvelope> = {},
): EmailDeadLetterEnvelope {
  return {
    original: {
      name: "account-setup",
      data: accountSetupData,
      jobId: "42",
      createdAt: CREATED_AT,
    },
    failure: {
      reason: "Resend failed (rate_limit_exceeded, HTTP 429)",
      attempts: 3,
      failedAt: FAILED_AT,
    },
    ...overrides,
  };
}

export function deadLetterRecord(
  id = "dead-42",
  overrides: Partial<EmailDeadLetterEnvelope> = {},
): EmailDeadLetterRecord {
  return { id, envelope: deadLetterEnvelope(overrides) };
}

/** What the API answers for the record above (list row). */
export const deadLetterListItem: EmailDeadLetterListItemDto = {
  id: "dead-42",
  type: "account-setup",
  recipient: "o***@acme.test",
  reason: "Resend failed (rate_limit_exceeded, HTTP 429)",
  attempts: 3,
  createdAt: "2026-12-10T09:00:00.000Z",
  failedAt: "2026-12-10T09:01:00.000Z",
};

/** The detail answer: the list row plus the first name and when the link stops working. */
export const deadLetterDetail: EmailDeadLetterDetailDto = {
  ...deadLetterListItem,
  firstName: "Olga",
  linkExpiresAt: "2026-12-11T09:00:00.000Z",
};
