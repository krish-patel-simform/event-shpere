import "server-only";
import { z } from "zod";
import type {
  EmailDeadLetterDetailDto,
  EmailDeadLetterListItemDto,
} from "../schemas/email-dead-letter.schemas";
import { accountSetupJobSchema } from "../schemas/email-jobs.schemas";
import type { EmailDeadLetterRecord } from "./email-dead-letter.repository";

// The job data holds one-time links (passwordSetupUrl, registerUrl), so the DTO never copies it:
// it reads only the two harmless fields below.
const safeFieldsSchema = z.object({
  to: z.string().optional(),
  firstName: z.string().optional(),
});

/** "olga@acme.test" → "o***@acme.test". Anything that is not an address → "unknown". */
export function maskEmail(address: string | undefined): string {
  const [local, domain, ...rest] = (address ?? "").split("@");
  if (!local || !domain || rest.length > 0) return "unknown";
  return `${local[0]}***@${domain}`;
}

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * When the link in the email stops working, in ms. Only an account-setup link expires; the others
 * have no deadline we know of (undefined). Shown in the detail and checked before a retry.
 */
export function getLinkExpiresAt(
  record: EmailDeadLetterRecord,
): number | undefined {
  const { original } = record.envelope;
  if (original.name !== "account-setup") return undefined;
  const setup = accountSetupJobSchema.safeParse(original.data);
  return setup.success
    ? original.createdAt + setup.data.expiresInHours * 60 * 60 * 1000
    : undefined;
}

export function toEmailDeadLetterListItem(
  record: EmailDeadLetterRecord,
  safe = safeFieldsSchema.safeParse(record.envelope.original.data),
): EmailDeadLetterListItemDto {
  const { original, failure } = record.envelope;
  return {
    id: record.id,
    type: original.name,
    recipient: maskEmail(safe.success ? safe.data.to : undefined),
    reason: failure.reason,
    attempts: failure.attempts,
    createdAt: iso(original.createdAt),
    failedAt: iso(failure.failedAt),
  };
}

export function toEmailDeadLetterDetail(
  record: EmailDeadLetterRecord,
): EmailDeadLetterDetailDto {
  const safe = safeFieldsSchema.safeParse(record.envelope.original.data);
  const expiresAt = getLinkExpiresAt(record);
  return {
    ...toEmailDeadLetterListItem(record, safe),
    firstName: safe.success ? (safe.data.firstName ?? null) : null,
    linkExpiresAt: expiresAt === undefined ? null : iso(expiresAt),
  };
}
