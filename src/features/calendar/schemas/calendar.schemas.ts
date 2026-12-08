import { z } from "zod";

// The calendar API's contract: what each route answers. The client parses every response with
// these. No token of any kind is ever part of a response.

/** POST /api/google/connect: where to send the browser (Google's consent page). */
export const connectUrlSchema = z.object({ url: z.url() });
export type ConnectUrlDto = z.infer<typeof connectUrlSchema>;

/** GET /api/google/status */
export const calendarStatusSchema = z.discriminatedUnion("connected", [
  z.object({ connected: z.literal(false) }),
  z.object({
    connected: z.literal(true),
    /** Shown as "Connected as riya@gmail.com". */
    googleEmail: z.string(),
    /** `needs_reconnect`: Google no longer accepts our token; the person must click Connect again. */
    status: z.enum(["connected", "needs_reconnect"]),
    autoSync: z.boolean(),
    connectedAt: z.iso.datetime(),
  }),
]);
export type CalendarStatusDto = z.infer<typeof calendarStatusSchema>;

/**
 * POST /api/google/sync: what happened to the person's Google Calendar. `failed` counts sessions
 * Google refused (the rest still went through); asking again retries them.
 */
export const syncResultSchema = z.object({
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
});
export type SyncResultDto = z.infer<typeof syncResultSchema>;

/** DELETE /api/google/events: how many events were deleted from Google; `failed` stay tracked for a retry. */
export const removeEventsResultSchema = z.object({
  removed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
});
export type RemoveEventsResultDto = z.infer<typeof removeEventsResultSchema>;

/** The callback's query. Google sends `code` + `state` on success, or `error` when the person says no. */
export const googleCallbackQuery = z.object({
  state: z.string().min(1).max(256).optional(),
  code: z.string().min(1).max(2048).optional(),
  error: z.string().max(100).optional(),
});
export type GoogleCallbackQuery = z.infer<typeof googleCallbackQuery>;

/**
 * Where the callback sends the browser back: /my-agenda?calendar=<result>. The agenda page reads
 * it to show a message. Only these words are ever sent, never Google's own error text.
 */
export const CALENDAR_CALLBACK_RESULTS = [
  "connected",
  "denied",
  "failed",
  "no_calendar_access",
] as const;
export type CalendarCallbackResult = (typeof CALENDAR_CALLBACK_RESULTS)[number];
