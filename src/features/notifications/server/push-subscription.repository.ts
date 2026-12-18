import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import { pushSubscriptionsTable } from "../../../db/schemas";

const t = pushSubscriptionsTable;

/**
 * The columns the API may read: what the device list needs and nothing else. `endpoint`, `p256dh`
 * and `auth` are secrets (anyone who holds them can push to that browser), so they are NOT in this
 * list on purpose: a method that returns it cannot leak them, even by mistake. The code that
 * sends a push reads them with its own method (added with the worker).
 */
const deviceColumns = {
  id: t.id,
  userAgent: t.userAgent,
  createdAt: t.createdAt,
  lastUsedAt: t.lastUsedAt,
};

export type PushDeviceRow = Pick<
  typeof t.$inferSelect,
  "id" | "userAgent" | "createdAt" | "lastUsedAt"
>;

/** What the browser sent, plus whose device it is and which browser it said it was. */
export type NewPushSubscription = {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
};

/** The only code that reads or writes the push_subscriptions table. */
export const pushSubscriptionRepository = {
  /**
   * Saves a device, or updates it when its address is already known (the address is unique). On an
   * update the row now belongs to `userId`, its keys are replaced and it is switched on again
   * (`disabled_at` cleared): the same browser subscribing again is a fresh, working subscription,
   * and if a different person signed in on that browser the device follows them. One statement, so
   * two quick requests for the same address cannot make two rows.
   */
  async upsertByEndpoint(values: NewPushSubscription): Promise<PushDeviceRow> {
    const [row] = await db
      .insert(t)
      .values(values)
      .onConflictDoUpdate({
        target: t.endpoint,
        set: {
          userId: values.userId,
          p256dh: values.p256dh,
          auth: values.auth,
          userAgent: values.userAgent,
          disabledAt: null,
          // $onUpdate does not run for a conflict update, so the time is set by hand.
          updatedAt: new Date(),
        },
      })
      .returning(deviceColumns);
    return row;
  },

  /** The person's devices that can still receive a push, newest first. */
  async findActiveByUser(userId: string): Promise<PushDeviceRow[]> {
    return db
      .select(deviceColumns)
      .from(t)
      .where(and(eq(t.userId, userId), isNull(t.disabledAt)))
      .orderBy(desc(t.createdAt), desc(t.id));
  },

  /**
   * Deletes one of the person's own devices. Returns whether a row was deleted: false when the id
   * is not theirs or does not exist (the caller cannot tell which, on purpose).
   */
  async deleteOwn(userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(t)
      .where(and(eq(t.id, id), eq(t.userId, userId)))
      .returning({ id: t.id });
    return rows.length > 0;
  },
};

export type PushSubscriptionRepository = typeof pushSubscriptionRepository;
