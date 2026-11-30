import { sql, type SQL } from "drizzle-orm";
import {
  eventRegistrationsTable,
  paymentsTable,
  sessionRegistrationsTable,
} from "./schemas";

/**
 * "A seat is HELD while its buyer pays": a `pending_payment` registration whose payment is still
 * `pending` and whose hold has not ended at `at`. One definition for event tickets and for session
 * seats, used by every seat count (registering, booking, the payment webhook and the public pages),
 * so "held" can never mean two things. A hold that has ended no longer matches even before anything
 * released it (lazy release), so the seat is free the moment the hold runs out.
 *
 * Pure SQL on the table definitions (no server code), so any feature's repository can use it.
 */
export function heldEventSeat(at: Date): SQL {
  return sql`(${eventRegistrationsTable.status} = 'pending_payment' and exists (
    select 1 from ${paymentsTable}
    where ${paymentsTable.eventRegistrationId} = ${eventRegistrationsTable.id}
      and ${paymentsTable.status} = 'pending'
      and ${paymentsTable.expiresAt} > ${at.toISOString()}::timestamptz
  ))`;
}

/** The same rule for a seat in one session (see `heldEventSeat`). */
export function heldSessionSeat(at: Date): SQL {
  return sql`(${sessionRegistrationsTable.status} = 'pending_payment' and exists (
    select 1 from ${paymentsTable}
    where ${paymentsTable.sessionRegistrationId} = ${sessionRegistrationsTable.id}
      and ${paymentsTable.status} = 'pending'
      and ${paymentsTable.expiresAt} > ${at.toISOString()}::timestamptz
  ))`;
}
