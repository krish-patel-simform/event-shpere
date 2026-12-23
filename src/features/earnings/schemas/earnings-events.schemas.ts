import { z } from "zod";
import { OVERVIEW_PERIODS } from "./earnings-overview.schemas";

// The organizer's "Earnings by event", one page, from OUR database (no Stripe):
// GET /api/organizer/earnings/events?period&search&page&pageSize. Money is whole cents and is the
// price the organizer set (the platform fee is never part of it). Only the signed-in organizer's own
// payments and refunds are counted; no organizer id, user id or Stripe id travels in or out.

export const EVENT_EARNINGS_PAGE_SIZES = [5, 10, 25] as const;

export const earningsEventsQuerySchema = z.object({
  /** The same periods as the overview, so the table always matches the figures above it. */
  period: z.enum(OVERVIEW_PERIODS).default("30_days"),
  /** Matches the event title (contains, ignoring case). Empty after trimming = no search. */
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine(
      (size) => EVENT_EARNINGS_PAGE_SIZES.some((allowed) => allowed === size),
      { message: "Page size must be 5, 10 or 25" },
    )
    .default(10),
});
export type EarningsEventsQuery = z.infer<typeof earningsEventsQuerySchema>;

const cents = z.number().int();
const count = z.number().int().nonnegative();

/** One event's row. Sorted by net, highest first, then by title. */
export const eventEarningsSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  tickets: count,
  seats: count,
  salesCents: cents,
  refundedCents: cents,
  netCents: cents,
});
export type EventEarningsDto = z.infer<typeof eventEarningsSchema>;

export const earningsEventsResponseSchema = z.array(eventEarningsSchema);

/** The Total row: every event that matches the search, not only the ones on this page. */
export const eventEarningsTotalsSchema = z.object({
  tickets: count,
  seats: count,
  salesCents: cents,
  refundedCents: cents,
  netCents: cents,
});
export type EventEarningsTotalsDto = z.infer<typeof eventEarningsTotalsSchema>;

export const earningsEventsMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  /** All events matching the search, not just this page. */
  total: z.number().int().min(0),
  totals: eventEarningsTotalsSchema,
});
export type EarningsEventsMeta = z.infer<typeof earningsEventsMetaSchema>;
