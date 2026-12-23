import "server-only";
import {
  and,
  asc,
  count,
  desc,
  DrizzleQueryError,
  eq,
  gt,
  lte,
} from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  platformFeeSettingsTable,
  usersTable,
  type PlatformFeeSetting,
} from "../../../db/schemas";

/** A fee row with the name of the admin who set it (null if that admin was deleted). */
export type PlatformFeeRow = PlatformFeeSetting & {
  createdByName: string | null;
};

/** The unique constraint on (currency, effective_from). */
const FEE_UNIQUE_CONSTRAINT =
  "platform_fee_settings_currency_effective_from_unique";

/** Drizzle wraps the driver error in DrizzleQueryError.cause. */
function isFeeAlreadyScheduled(error: unknown): boolean {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  if (typeof cause !== "object" || cause === null) return false;
  const { code, constraint } = cause as {
    code?: unknown;
    constraint?: unknown;
  };
  return code === "23505" && constraint === FEE_UNIQUE_CONSTRAINT;
}

const feeColumns = {
  id: platformFeeSettingsTable.id,
  currency: platformFeeSettingsTable.currency,
  feeAmount: platformFeeSettingsTable.feeAmount,
  effectiveFrom: platformFeeSettingsTable.effectiveFrom,
  createdBy: platformFeeSettingsTable.createdBy,
  createdAt: platformFeeSettingsTable.createdAt,
  updatedAt: platformFeeSettingsTable.updatedAt,
  // From the LEFT JOIN: both null when the admin who set the fee was deleted.
  adminFirstName: usersTable.firstName,
  adminLastName: usersTable.lastName,
};

function withName(
  row: PlatformFeeSetting & {
    adminFirstName: string | null;
    adminLastName: string | null;
  },
): PlatformFeeRow {
  const { adminFirstName, adminLastName, ...fee } = row;
  return {
    ...fee,
    createdByName: adminFirstName
      ? `${adminFirstName} ${adminLastName ?? ""}`.trim()
      : null,
  };
}

export const paymentRepository = {
  /**
   * The fee in force at `at`: the newest row of the currency that has already started. Null when
   * there is none, and then paying must be refused, never charged as 0.
   */
  async findFeeInForce(
    currency: string,
    at: Date,
  ): Promise<PlatformFeeRow | null> {
    const [row] = await db
      .select(feeColumns)
      .from(platformFeeSettingsTable)
      .leftJoin(
        usersTable,
        eq(usersTable.id, platformFeeSettingsTable.createdBy),
      )
      .where(
        and(
          eq(platformFeeSettingsTable.currency, currency),
          lte(platformFeeSettingsTable.effectiveFrom, at),
        ),
      )
      .orderBy(desc(platformFeeSettingsTable.effectiveFrom))
      .limit(1);
    return row ? withName(row) : null;
  },

  /**
   * One page of the fee rows of the currency, newest first (scheduled ones included), and how many
   * rows there are in all. The page and the count are read together.
   */
  async listFeesPage(
    currency: string,
    paging: { limit: number; offset: number },
  ): Promise<{ rows: PlatformFeeRow[]; total: number }> {
    const inCurrency = eq(platformFeeSettingsTable.currency, currency);
    const [rows, [counted]] = await Promise.all([
      db
        .select(feeColumns)
        .from(platformFeeSettingsTable)
        .leftJoin(
          usersTable,
          eq(usersTable.id, platformFeeSettingsTable.createdBy),
        )
        .where(inCurrency)
        // The start time is unique per currency, so this order is stable between pages.
        .orderBy(desc(platformFeeSettingsTable.effectiveFrom))
        .limit(paging.limit)
        .offset(paging.offset),
      db
        .select({ total: count() })
        .from(platformFeeSettingsTable)
        .where(inCurrency),
    ]);
    return { rows: rows.map(withName), total: counted?.total ?? 0 };
  },

  /**
   * The scheduled change that starts first: the earliest row that has not started at `at`. Null
   * when nothing is scheduled.
   */
  async findNextScheduledFee(
    currency: string,
    at: Date,
  ): Promise<PlatformFeeRow | null> {
    const [row] = await db
      .select(feeColumns)
      .from(platformFeeSettingsTable)
      .leftJoin(
        usersTable,
        eq(usersTable.id, platformFeeSettingsTable.createdBy),
      )
      .where(
        and(
          eq(platformFeeSettingsTable.currency, currency),
          gt(platformFeeSettingsTable.effectiveFrom, at),
        ),
      )
      .orderBy(asc(platformFeeSettingsTable.effectiveFrom))
      .limit(1);
    return row ? withName(row) : null;
  },

  /**
   * Adds a fee row. Rows are never updated or deleted. Two rows of the same currency cannot
   * start at the same instant: that is reported, not thrown.
   */
  async insertFee(input: {
    currency: string;
    feeAmount: number;
    effectiveFrom: Date;
    createdBy: string;
  }): Promise<
    { ok: true; id: string } | { ok: false; reason: "ALREADY_SCHEDULED" }
  > {
    try {
      const [row] = await db
        .insert(platformFeeSettingsTable)
        .values(input)
        .returning({ id: platformFeeSettingsTable.id });
      return { ok: true, id: row.id };
    } catch (error) {
      if (isFeeAlreadyScheduled(error)) {
        return { ok: false, reason: "ALREADY_SCHEDULED" };
      }
      throw error;
    }
  },

  /**
   * Removes a fee that has NOT started yet (effective_from after `at`). The check is part of the
   * DELETE itself, so a fee cannot be removed at the instant it starts: a started fee may already
   * be on a payment (the foreign key from payments would refuse it anyway). Returns whether a
   * row was removed.
   */
  async deleteScheduledFee(id: string, at: Date): Promise<boolean> {
    const rows = await db
      .delete(platformFeeSettingsTable)
      .where(
        and(
          eq(platformFeeSettingsTable.id, id),
          gt(platformFeeSettingsTable.effectiveFrom, at),
        ),
      )
      .returning({ id: platformFeeSettingsTable.id });
    return rows.length > 0;
  },

  /** One fee row by id, with the admin's name. */
  async getFeeById(id: string): Promise<PlatformFeeRow | null> {
    const [row] = await db
      .select(feeColumns)
      .from(platformFeeSettingsTable)
      .leftJoin(
        usersTable,
        eq(usersTable.id, platformFeeSettingsTable.createdBy),
      )
      .where(eq(platformFeeSettingsTable.id, id))
      .limit(1);
    return row ? withName(row) : null;
  },
};

export type PaymentRepository = typeof paymentRepository;
