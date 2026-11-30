import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { organizerProfilesTable, usersTable } from "./auth.schema";
import {
  eventRegistrationsTable,
  sessionRegistrationsTable,
} from "./events.schema";

/**
 * Stripe payments (test mode only, also when deployed).
 *
 * All money is an integer in the smallest unit (cents). The server decides every amount; the
 * client never sends one. Every payment carries the platform fee, an event ticket and a session
 * seat alike (the same flat fee row, charged once per payment).
 *
 * One `payments` row = one Stripe PaymentIntent. A ticket and each paid session seat are
 * separate payments (no cart).
 */

export const paymentKindEnum = pgEnum("payment_kind", [
  "event_ticket",
  "session_seat",
]);

// pending: waiting for payment, the seat is held until expires_at. A declined card stays here
//   (the reason goes in failure_reason) so the buyer can retry on the same PaymentIntent.
// succeeded: the verified webhook confirmed it and nothing has been given back.
// cancelled: never paid (hold expired or abandoned).
// partially_refunded: part of the total went back and the rest stays (a user's cancel returns the
//   price and the platform fee stays with us). Set by the verified refund webhook.
// refunded: the FULL total went back to the buyer (an organizer's cancel, no seat, a duplicate).
export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "succeeded",
  "cancelled",
  "refunded",
  "partially_refunded",
]);

// Why money goes back, so a refund is full or price-only on purpose and never guessed from state.
// user_cancelled: the buyer cancelled their own ticket or seat (price back, fee kept).
// organizer_cancelled: the organizer cancelled the event or session (price AND fee back).
// seat_unavailable: the buyer paid but the seat was gone (the hold ended and it was taken, or the
//   event or session closed): everything goes back, price AND fee, the buyer did nothing wrong.
// duplicate_payment: a second payment for a ticket or seat that is already held: all of it back.
export const refundReasonEnum = pgEnum("refund_reason", [
  "user_cancelled",
  "organizer_cancelled",
  "seat_unavailable",
  "duplicate_payment",
]);

// pending: owed, not confirmed yet (the Stripe call may not have been made). succeeded: Stripe
// confirmed it. failed: Stripe refused it, so an admin has to look at it.
export const refundStatusEnum = pgEnum("refund_status", [
  "pending",
  "succeeded",
  "failed",
]);

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/**
 * The platform fee charged on top of an event ticket, set by an admin. Rows are NEVER edited,
 * only added: a change is a new row, so the history stays and every payment can point at the
 * exact row it used. A row can be deleted only while it is still scheduled (effective_from in
 * the future), because then no payment can use it yet; once it has started it stays for good.
 * The fee in force is the newest row of the currency whose effective_from is in the past. No
 * row for a currency means paying is refused, never silently charged as 0.
 */
export const platformFeeSettingsTable = pgTable(
  "platform_fee_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    // Cents. 0 switches the fee off (then application_fee_amount is left out of the intent).
    feeAmount: integer("fee_amount").notNull(),
    effectiveFrom: timestamp("effective_from", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // set null: keep the fee history if the admin who set it is deleted.
    createdBy: uuid("created_by").references(() => usersTable.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("platform_fee_settings_currency_effective_from_unique").on(
      t.currency,
      t.effectiveFrom,
    ),
    // Lets payments reference (id, fee_amount) together, see payments_fee_setting_fk.
    unique("platform_fee_settings_id_fee_amount_unique").on(t.id, t.feeAmount),
    check("platform_fee_settings_fee_non_negative", sql`${t.feeAmount} >= 0`),
    check(
      "platform_fee_settings_currency_three_letters",
      sql`${t.currency} ~ '^[A-Z]{3}$'`,
    ),
  ],
);

/**
 * The organizer's Stripe connected account (acct_...), the destination of their ticket money.
 * Stripe is the source of truth, filled from the account.updated webhook; there is no status
 * column on purpose (it could disagree with the booleans). Not ready = details_submitted false,
 * active = transfers_enabled and payouts_enabled, restricted = submitted but transfers not enabled.
 */
export const organizerPayoutAccountsTable = pgTable(
  "organizer_payout_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // The organizer PROFILE, like events.organizer_id. restrict: money is owed to this account.
    // Not unique: an organizer who replaces their account keeps the closed one as history. Only
    // one row per organizer may be open, see organizer_payout_accounts_one_open_per_organizer.
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizerProfilesTable.id, { onDelete: "restrict" }),
    stripeAccountId: text("stripe_account_id").notNull().unique(),
    detailsSubmitted: boolean("details_submitted").notNull().default(false),
    // Recipient-only v2 account: "can receive transfers" = stripe_transfers capability active.
    // (Was charges_enabled in v1, which this account type does not have.)
    transfersEnabled: boolean("transfers_enabled").notNull().default(false),
    payoutsEnabled: boolean("payouts_enabled").notNull().default(false),
    // Why Stripe restricted the account, shown to the admin and the organizer.
    disabledReason: text("disabled_reason"),
    // Set when the organizer disconnects (pauses) the account; null = connected. The Stripe account
    // is untouched and the organizer can connect it again. A paused account must not receive new
    // payments.
    disconnectedAt: timestamp("disconnected_at", { withTimezone: true }),
    // Set when the Stripe account is closed for good (the organizer replaced it, or Stripe closed
    // it). Unlike disconnected_at it cannot be undone. A closed row stays as payment history.
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // At most one open account per organizer; any number of closed ones.
    uniqueIndex("organizer_payout_accounts_one_open_per_organizer")
      .on(t.organizerId)
      .where(sql`${t.closedAt} is null`),
  ],
);

/** One row per PaymentIntent: what was bought, who pays, who is owed, and the amounts. */
export const paymentsTable = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // The buyer. restrict: payment records outlive the account.
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "restrict" }),
    // Who is owed. Kept here so "all payments of organizer X" is one query, not a join through
    // one of two registration tables.
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizerProfilesTable.id, { onDelete: "restrict" }),
    kind: paymentKindEnum("kind").notNull(),
    // Exactly one of these is set, and it matches kind (see the check below).
    eventRegistrationId: uuid("event_registration_id").references(
      () => eventRegistrationsTable.id,
      { onDelete: "restrict" },
    ),
    sessionRegistrationId: uuid("session_registration_id").references(
      () => sessionRegistrationsTable.id,
      { onDelete: "restrict" },
    ),
    // Ticket or session price copied at purchase time, so a later price change does not rewrite
    // history. Free items never create a payment, hence > 0.
    itemAmount: integer("item_amount").notNull(),
    // The fee row used for this payment, for an event ticket and a session seat alike.
    // Fee rows are never edited, and one that has started is never deleted, so this always shows
    // the fee that was in force.
    platformFeeSettingId: uuid("platform_fee_setting_id").notNull(),
    // The fee in cents, copied from that row (the composite foreign key below guarantees it is
    // the same number) so total_amount can be generated.
    platformFeeAmount: integer("platform_fee_amount").notNull().default(0),
    // The PaymentIntent amount. Generated by Postgres, so it can never disagree with its parts;
    // the webhook compares it with the amount Stripe reports.
    totalAmount: integer("total_amount")
      .notNull()
      .generatedAlwaysAs(sql`item_amount + platform_fee_amount`),
    currency: varchar("currency", { length: 3 }).notNull(),
    // Null until the Stripe call succeeds. Unique: one pi_ never maps to two rows.
    stripePaymentIntentId: text("stripe_payment_intent_id").unique(),
    status: paymentStatusEnum("status").notNull().default("pending"),
    // The last decline message, shown to the buyer.
    failureReason: text("failure_reason"),
    // Total refunded so far, from 0 up to total_amount.
    refundedAmount: integer("refunded_amount").notNull().default(0),
    // End of the seat hold. A cleanup job cancels pending payments after this.
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // Set when the webhook confirms the payment (kept after a refund).
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // (id, fee amount) must match one fee row. restrict: a fee row that was ever used cannot be
    // deleted.
    foreignKey({
      name: "payments_fee_setting_fk",
      columns: [t.platformFeeSettingId, t.platformFeeAmount],
      foreignColumns: [
        platformFeeSettingsTable.id,
        platformFeeSettingsTable.feeAmount,
      ],
    }).onDelete("restrict"),
    // A retry reuses the open payment: at most one pending payment per registration.
    uniqueIndex("payments_event_registration_pending_unique")
      .on(t.eventRegistrationId)
      .where(sql`${t.status} = 'pending'`),
    uniqueIndex("payments_session_registration_pending_unique")
      .on(t.sessionRegistrationId)
      .where(sql`${t.status} = 'pending'`),
    // Organizer reports.
    index("payments_organizer_status_idx").on(t.organizerId, t.status),
    // The cleanup job that releases expired holds.
    index("payments_status_expires_at_idx").on(t.status, t.expiresAt),
    // "My payments".
    index("payments_user_idx").on(t.userId),
    index("payments_event_registration_idx").on(t.eventRegistrationId),
    index("payments_session_registration_idx").on(t.sessionRegistrationId),
    index("payments_platform_fee_setting_idx").on(t.platformFeeSettingId),
    check(
      "payments_kind_matches_registration",
      sql`(${t.kind} = 'event_ticket' AND ${t.eventRegistrationId} IS NOT NULL AND ${t.sessionRegistrationId} IS NULL)
        OR (${t.kind} = 'session_seat' AND ${t.sessionRegistrationId} IS NOT NULL AND ${t.eventRegistrationId} IS NULL)`,
    ),
    check("payments_item_amount_positive", sql`${t.itemAmount} > 0`),
    check("payments_fee_non_negative", sql`${t.platformFeeAmount} >= 0`),
    check("payments_currency_three_letters", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "payments_refunded_within_total",
      sql`${t.refundedAmount} >= 0 AND ${t.refundedAmount} <= ${t.totalAmount}`,
    ),
    // paid_at is set exactly when the money was received (succeeded, or refunded afterwards).
    // The status is compared as text: Postgres refuses to USE a value added with ALTER TYPE in the
    // same transaction that added it, and the migration that adds partially_refunded also
    // rewrites these two checks.
    check(
      "payments_paid_at_matches_status",
      sql`(${t.status}::text IN ('succeeded', 'partially_refunded', 'refunded')) = (${t.paidAt} IS NOT NULL)`,
    ),
    // refunded = the full total went back; partially_refunded = something went back, not all; an
    // unpaid payment has nothing to refund and a plain succeeded one has had nothing refunded.
    check(
      "payments_refunded_status_matches_amount",
      sql`(${t.status}::text <> 'refunded' OR ${t.refundedAmount} = ${t.totalAmount})
        AND (${t.status}::text <> 'partially_refunded' OR (${t.refundedAmount} > 0 AND ${t.refundedAmount} < ${t.totalAmount}))
        AND (${t.status}::text IN ('succeeded', 'partially_refunded', 'refunded') OR ${t.refundedAmount} = 0)`,
    ),
  ],
);

/**
 * One row per refund of a payment: how much, why, and where it stands. The refund points to its
 * payment (one payment can have several rows: a failed attempt and its retry); the payment keeps
 * the running total in `refunded_amount` and the stage in `status`, both set only when Stripe's
 * verified webhook (or our own read of the refund) confirms the money went back.
 *
 * A `pending` row is a to-do list: the cancel that owes the money inserts it in the SAME
 * transaction, and Stripe is called afterwards (never inside the transaction), so a cancel that
 * succeeds can never lose its refund; a job picks up every row still pending. The row's own id is
 * the Stripe idempotency key, so one row is never refunded twice.
 */
export const refundsTable = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // restrict: refund records outlive nothing; a payment with refunds is never deleted.
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => paymentsTable.id, { onDelete: "restrict" }),
    // Cents: the whole total (organizer cancelled) or the price only (user cancelled).
    amount: integer("amount").notNull(),
    reason: refundReasonEnum("reason").notNull(),
    status: refundStatusEnum("status").notNull().default("pending"),
    // Null until the Stripe call is made. Unique: one re_ never maps to two rows.
    stripeRefundId: text("stripe_refund_id").unique(),
    // Why Stripe refused it (failed rows only), for the admin.
    failureReason: text("failure_reason"),
    // Set when the money went back (succeeded rows only).
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // A payment is refunded once: at most one refund that is waiting or done (a failed one may be
    // followed by another). This is also what stops a double click from owing the money twice.
    uniqueIndex("refunds_one_live_per_payment")
      .on(t.paymentId)
      .where(sql`${t.status} IN ('pending', 'succeeded')`),
    // The job that sends and checks pending refunds.
    index("refunds_status_created_at_idx").on(t.status, t.createdAt),
    check("refunds_amount_positive", sql`${t.amount} > 0`),
    check(
      "refunds_refunded_at_matches_status",
      sql`(${t.status} = 'succeeded') = (${t.refundedAt} IS NOT NULL)`,
    ),
  ],
);

/**
 * Every Stripe event we processed, keyed by Stripe's own id (evt_...). The webhook handler
 * inserts here first, in the same transaction as the state change: a repeated delivery fails
 * the insert and is skipped, so each event is applied once.
 */
export const stripeWebhookEventsTable = pgTable("stripe_webhook_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const paymentsRelations = relations(paymentsTable, ({ one }) => ({
  user: one(usersTable, {
    fields: [paymentsTable.userId],
    references: [usersTable.id],
  }),
  organizer: one(organizerProfilesTable, {
    fields: [paymentsTable.organizerId],
    references: [organizerProfilesTable.id],
  }),
  eventRegistration: one(eventRegistrationsTable, {
    fields: [paymentsTable.eventRegistrationId],
    references: [eventRegistrationsTable.id],
  }),
  sessionRegistration: one(sessionRegistrationsTable, {
    fields: [paymentsTable.sessionRegistrationId],
    references: [sessionRegistrationsTable.id],
  }),
  platformFeeSetting: one(platformFeeSettingsTable, {
    fields: [paymentsTable.platformFeeSettingId],
    references: [platformFeeSettingsTable.id],
  }),
}));

export const refundsRelations = relations(refundsTable, ({ one }) => ({
  payment: one(paymentsTable, {
    fields: [refundsTable.paymentId],
    references: [paymentsTable.id],
  }),
}));

export const organizerPayoutAccountsRelations = relations(
  organizerPayoutAccountsTable,
  ({ one }) => ({
    organizer: one(organizerProfilesTable, {
      fields: [organizerPayoutAccountsTable.organizerId],
      references: [organizerProfilesTable.id],
    }),
  }),
);

export type PlatformFeeSetting = typeof platformFeeSettingsTable.$inferSelect;
export type NewPlatformFeeSetting =
  typeof platformFeeSettingsTable.$inferInsert;
export type OrganizerPayoutAccount =
  typeof organizerPayoutAccountsTable.$inferSelect;
export type Payment = typeof paymentsTable.$inferSelect;
export type NewPayment = typeof paymentsTable.$inferInsert;
export type PaymentKind = (typeof paymentKindEnum.enumValues)[number];
export type PaymentStatus = (typeof paymentStatusEnum.enumValues)[number];
export type Refund = typeof refundsTable.$inferSelect;
export type NewRefund = typeof refundsTable.$inferInsert;
export type RefundReason = (typeof refundReasonEnum.enumValues)[number];
export type RefundStatus = (typeof refundStatusEnum.enumValues)[number];
export type StripeWebhookEvent = typeof stripeWebhookEventsTable.$inferSelect;
