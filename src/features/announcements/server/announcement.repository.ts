import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import { eventRegistrationsTable } from "../../../db/schemas";
import type { DbTransaction } from "../../notifications/server";

/** The only code of this feature that touches the database. */
export const announcementRepository = {
  /**
   * Runs the work in ONE transaction: every attendee's notification is saved, or none (an
   * announcement that reached half the people and then failed would be worse than one that
   * failed cleanly).
   */
  transaction<T>(work: (tx: DbTransaction) => Promise<T>): Promise<T> {
    return db.transaction(work);
  },

  /**
   * The people who hold a ticket for the event right now: a registration whose status is
   * `registered` (a cancelled ticket is not told). One row per person, so someone with a ticket
   * and a complimentary speaker ticket is not told twice.
   */
  async findRegisteredUserIds(
    eventId: string,
    executor: DbTransaction,
  ): Promise<string[]> {
    const rows = await executor
      .selectDistinct({ userId: eventRegistrationsTable.userId })
      .from(eventRegistrationsTable)
      .where(
        and(
          eq(eventRegistrationsTable.eventId, eventId),
          eq(eventRegistrationsTable.status, "registered"),
        ),
      );
    return rows.map((row) => row.userId);
  },
};

export type AnnouncementRepository = typeof announcementRepository;
