import "server-only";
import { createCountingBloomFilter } from "../../../core/redis/counting-bloom-filter";

// A shortcut in front of the users table, never the source of truth (the unique index and the
// INSERT ... ON CONFLICT stay). It answers one question cheaply: "is this email CERTAINLY not
// registered?". 2M emails at a 1% false-"maybe" rate is about 10 MB in Redis.
const filter = createCountingBloomFilter({
  key: "filter:user-emails",
  capacity: 2_000_000,
  falsePositiveRate: 0.01,
});

// users.email is stored lowercase (check constraint); the filter must hash the same text.
const normalize = (email: string) => email.trim().toLowerCase();

function logFailure(action: string, error: unknown) {
  // Message only. Never the email: it is personal data.
  console.error(
    `[email-filter] ${action} failed:`,
    error instanceof Error ? error.message : error,
  );
}

export const emailFilter = {
  /**
   * false = this email is CERTAINLY not registered. true = maybe, so ask the database.
   * FAILS OPEN: when Redis is down (or the filter is not filled yet) the answer is "maybe",
   * so the normal database path runs exactly as it did before the filter existed.
   */
  async mightExist(email: string): Promise<boolean> {
    try {
      return await filter.mightContain(normalize(email));
    } catch (error) {
      logFailure("check", error);
      return true;
    }
  },

  /**
   * Call once, AFTER the account is committed. Never throws: a Redis outage must not fail a
   * signup that already succeeded. The cost of a missed add is that this person is "certainly
   * not registered" to the filter until the next rebuild, so the failure is logged loudly.
   */
  async add(email: string): Promise<void> {
    try {
      await filter.add(normalize(email));
    } catch (error) {
      logFailure("add (run the rebuild script to repair the filter)", error);
    }
  },

  /**
   * Call once, AFTER the account is deleted. Never throws. Does nothing when the filter says
   * the email is certainly not there. A missed remove is harmless: the email just keeps
   * answering "maybe", and the database says no.
   */
  async remove(email: string): Promise<void> {
    try {
      await filter.remove(normalize(email));
    } catch (error) {
      logFailure("remove", error);
    }
  },

  /** Replaces the whole filter from the database (see scripts/rebuild-email-filter.ts). */
  rebuild: (batches: AsyncIterable<string[]>) =>
    filter.rebuild(mapLower(batches)),
};

async function* mapLower(batches: AsyncIterable<string[]>) {
  for await (const batch of batches) yield batch.map(normalize);
}

export type EmailFilter = typeof emailFilter;
