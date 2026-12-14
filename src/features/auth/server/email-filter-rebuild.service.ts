import "server-only";
import { authRepository, type AuthRepository } from "./auth.repository";
import { emailFilter, type EmailFilter } from "./email-filter";

const BATCH_SIZE = 5_000;
// A signup transaction can start before the rebuild does and commit after it started. Going
// back a few minutes catches it. Counting an email twice is harmless (it only stays "maybe"
// after a delete, and the database says no), while a MISSING email would lock that person out.
const CATCH_UP_MARGIN_MS = 5 * 60 * 1000;

export type EmailFilterRebuildDeps = {
  authRepository: Pick<
    AuthRepository,
    "listEmailsAfter" | "listEmailsCreatedSince"
  >;
  emailFilter: Pick<EmailFilter, "rebuild" | "add">;
  batchSize: number;
  now: () => Date;
};

// A factory with injected dependencies, so tests can pass fakes instead of the real DB.
export function createEmailFilterRebuildService(deps: EmailFilterRebuildDeps) {
  /** Every email in the users table, one page at a time (never all in memory). */
  async function* emailBatches(): AsyncGenerator<string[]> {
    let after: string | null = null;
    for (;;) {
      const batch: string[] = await deps.authRepository.listEmailsAfter(
        after,
        deps.batchSize,
      );
      if (batch.length === 0) return;
      yield batch;
      if (batch.length < deps.batchSize) return;
      after = batch[batch.length - 1];
    }
  }

  return {
    /**
     * Replaces the filter with what is in the database now, then adds the accounts created
     * while it was running. Safe to run any time and as often as wanted (e.g. a nightly
     * cron): a Redis flush, a missed add or a bad day all end here.
     */
    async rebuild(): Promise<{ emails: number; caughtUp: number }> {
      const startedAt = deps.now();
      const emails = await deps.emailFilter.rebuild(emailBatches());

      const recent = await deps.authRepository.listEmailsCreatedSince(
        new Date(startedAt.getTime() - CATCH_UP_MARGIN_MS),
      );
      for (const email of recent) await deps.emailFilter.add(email);

      return { emails, caughtUp: recent.length };
    },
  };
}

export const emailFilterRebuildService = createEmailFilterRebuildService({
  authRepository,
  emailFilter,
  batchSize: BATCH_SIZE,
  now: () => new Date(),
});
