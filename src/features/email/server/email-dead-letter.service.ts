import "server-only";
import { ConflictError, NotFoundError } from "../../../core/http/errors";
import type { PageMeta } from "../../../core/http/response";
import type {
  EmailDeadLetterDetailDto,
  EmailDeadLetterListItemDto,
  GetEmailDeadLettersQuery,
  RetryEmailDeadLetterDto,
} from "../schemas/email-dead-letter.schemas";
import {
  getLinkExpiresAt,
  toEmailDeadLetterDetail,
  toEmailDeadLetterListItem,
} from "./email-dead-letter.dto";
import {
  emailDeadLetterRepository,
  type EmailDeadLetterRepository,
} from "./email-dead-letter.repository";

/**
 * The admin's side of the dead letter queue: look at the emails that failed all their attempts,
 * retry one by hand (as often as needed), or discard it.
 */
export function createEmailDeadLetterService(
  repository: EmailDeadLetterRepository,
  now: () => number = Date.now,
) {
  async function getRecord(id: string) {
    const record = await repository.findById(id);
    if (!record)
      throw new NotFoundError("This email is not in the dead letter queue");
    return record;
  }

  return {
    async list(
      query: GetEmailDeadLettersQuery,
    ): Promise<{ items: EmailDeadLetterListItemDto[]; meta: PageMeta }> {
      const { records, total } = await repository.findPage(
        query.page,
        query.pageSize,
      );
      return {
        items: records.map((record) => toEmailDeadLetterListItem(record)),
        meta: { page: query.page, pageSize: query.pageSize, total },
      };
    },

    async get(id: string): Promise<EmailDeadLetterDetailDto> {
      return toEmailDeadLetterDetail(await getRecord(id));
    },

    /**
     * A manual retry. The email goes back into the email queue with one attempt. If that attempt
     * fails, the worker puts it back here and the admin can retry it again (after fixing the
     * cause) or discard it. If it succeeds, nothing is left anywhere.
     *
     * 409 LINK_EXPIRED when the link in the email has stopped working: sending it again would
     * only deliver a dead link, so nothing is queued and the entry stays (the admin can discard
     * it and invite the person again).
     */
    async retry(id: string): Promise<RetryEmailDeadLetterDto> {
      const record = await getRecord(id);
      const expiresAt = getLinkExpiresAt(record);
      if (expiresAt !== undefined && expiresAt <= now()) {
        throw new ConflictError(
          "LINK_EXPIRED",
          "The link in this email has expired. Discard it and invite the person again.",
        );
      }
      // Queue the retry BEFORE removing the entry: a failure in between leaves the entry (the
      // admin can try again; the fixed retry id and the Resend idempotency key stop a duplicate)
      // instead of losing the email.
      await repository.enqueueRetry(record);
      await repository.remove(id);
      return { id, status: "retrying" };
    },

    /**
     * Removes the dead letters older than the retention (they hold one-time links). Called by
     * the cron route; the email worker does the same every hour. Safe to run twice. Answers
     * only a count.
     */
    async cleanExpired(): Promise<{ removed: number }> {
      return { removed: await repository.removeExpired() };
    },

    async discard(id: string): Promise<void> {
      await getRecord(id);
      await repository.remove(id);
    },
  };
}

export const emailDeadLetterService = createEmailDeadLetterService(
  emailDeadLetterRepository,
);
export type EmailDeadLetterService = typeof emailDeadLetterService;
