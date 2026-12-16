import { z } from "zod";

// The dead letter queue: emails that failed all their attempts (BullMQ's "failed" set).
// Nothing here ever carries the job data: it holds one-time links (passwordSetupUrl, registerUrl).

// What the worker stores as the data of a job in the dead letter queue. It wraps the original job
// (the payload stays untouched inside `original.data`) with what an admin needs to decide.
export const emailDeadLetterEnvelopeSchema = z.object({
  original: z.object({
    name: z.string(),
    data: z.unknown(),
    /** The id the email had in the email queue the first time (without the "retry-" prefix). */
    jobId: z.string(),
    /** When the email job was created, in ms. */
    createdAt: z.number(),
  }),
  failure: z.object({
    reason: z.string(),
    /** All send attempts so far, automatic ones plus the manual retry. */
    attempts: z.number().int().nonnegative(),
    /** When the last attempt failed, in ms. */
    failedAt: z.number(),
  }),
});
export type EmailDeadLetterEnvelope = z.infer<
  typeof emailDeadLetterEnvelopeSchema
>;

//* GET /api/admin/email-dead-letters
export const getEmailDeadLettersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
export type GetEmailDeadLettersQuery = z.infer<
  typeof getEmailDeadLettersQuerySchema
>;

//* /api/admin/email-dead-letters/[jobId]: BullMQ ids are letters, digits, "-" and "_" (":" is
// not allowed in a custom id), so anything else is refused before it reaches Redis.
export const emailDeadLetterParamSchema = z.object({
  jobId: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid job id"),
});

const emailDeadLetterBaseSchema = z.object({
  id: z.string(),
  /** The kind of email: "account-setup", "cms-access", "organizer-rejected". */
  type: z.string(),
  /** Masked (o***@acme.test): enough to tell two jobs apart, never the full address. */
  recipient: z.string(),
  /** The failure of the last attempt. Provider failure codes only, never the address or link. */
  reason: z.string(),
  /** All send attempts so far (3 = the automatic ones, plus 1 for each manual retry that failed). */
  attempts: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  failedAt: z.iso.datetime(),
});

export const emailDeadLetterListItemSchema = emailDeadLetterBaseSchema;
export type EmailDeadLetterListItemDto = z.infer<
  typeof emailDeadLetterListItemSchema
>;
export const getEmailDeadLettersResponseSchema = z.array(
  emailDeadLetterListItemSchema,
);

export const emailDeadLetterDetailSchema = emailDeadLetterBaseSchema.extend({
  firstName: z.string().nullable(),
  /**
   * When the link inside the email stops working (account-setup only). A retry after this time
   * would send a dead link: the admin should send a new invite instead and discard this one.
   */
  linkExpiresAt: z.iso.datetime().nullable(),
});
export type EmailDeadLetterDetailDto = z.infer<
  typeof emailDeadLetterDetailSchema
>;

//* POST /api/admin/email-dead-letters/[jobId]/retry
export const retryEmailDeadLetterResponseSchema = z.object({
  id: z.string(),
  status: z.literal("retrying"),
});
export type RetryEmailDeadLetterDto = z.infer<
  typeof retryEmailDeadLetterResponseSchema
>;
