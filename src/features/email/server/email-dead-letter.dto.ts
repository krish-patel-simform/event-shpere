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
  const { original } = record.envelope;
  const safe = safeFieldsSchema.safeParse(original.data);
  // Only an account-setup link expires; the others have no deadline we know of.
  const setup =
    original.name === "account-setup"
      ? accountSetupJobSchema.safeParse(original.data)
      : undefined;
  return {
    ...toEmailDeadLetterListItem(record, safe),
    firstName: safe.success ? (safe.data.firstName ?? null) : null,
    linkExpiresAt: setup?.success
      ? iso(original.createdAt + setup.data.expiresInHours * 60 * 60 * 1000)
      : null,
  };
}
