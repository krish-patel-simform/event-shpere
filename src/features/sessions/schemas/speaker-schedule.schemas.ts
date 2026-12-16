import { z } from "zod";
import { dateKeySchema } from "../../../core/format/date-key-schema";
import {
  eventStatusEnum,
  sessionModeEnum,
  sessionTypeEnum,
} from "../../../db/schemas";

//* The speaker's "My schedule": a calendar of the sessions they present, one IST day at a time.
// Two reads, both for the signed-in speaker only (no id in the URL):
//   GET /api/me/speaker-schedule/days?scope=...         the days that have a session (the dots)
//   GET /api/me/speaker-schedule?date=2026-12-09&scope=...   one day's sessions, earliest first
// `scope` = `mine` (the sessions they present) or `programme` (also the other speakers' sessions
// of the events they speak at, the "Full programme" view).

export const scheduleScopes = ["mine", "programme"] as const;
export type ScheduleScope = (typeof scheduleScopes)[number];

export const speakerScheduleDaysQuerySchema = z.object({
  scope: z.enum(scheduleScopes).default("mine"),
});
export type SpeakerScheduleDaysQuery = z.infer<
  typeof speakerScheduleDaysQuerySchema
>;
/** What the browser sends: `scope` may be left out (the server defaults it). */
export type SpeakerScheduleDaysRequest = z.input<
  typeof speakerScheduleDaysQuerySchema
>;

export const speakerScheduleQuerySchema = speakerScheduleDaysQuerySchema.extend(
  {
    /** The IST day, "2026-12-09". */
    date: dateKeySchema,
  },
);
export type SpeakerScheduleQuery = z.infer<typeof speakerScheduleQuerySchema>;
export type SpeakerScheduleRequest = z.input<typeof speakerScheduleQuerySchema>;

/** One day that has sessions in the chosen scope, and how many. */
export const scheduleDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  count: z.number().int().min(1),
});
export type ScheduleDayDto = z.infer<typeof scheduleDaySchema>;

export const speakerScheduleDaysSchema = z.array(scheduleDaySchema);

export const scheduleSpeakerSchema = z.object({
  name: z.string(),
  /** True for the signed-in speaker themself: the others are the "co-speakers". */
  isYou: z.boolean(),
});

export const scheduleItemSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  type: z.enum(sessionTypeEnum.enumValues),
  mode: z.enum(sessionModeEnum.enumValues),
  /** A session the speaker presents may be cancelled; the programme shows live sessions only. */
  status: z.enum(["scheduled", "cancelled"]),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  /** Null for an online session (no hall). */
  hallName: z.string().nullable(),
  /** True when the signed-in speaker presents it (the "Your session" rows). */
  isMine: z.boolean(),
  /** Everyone presenting, in the order the organizer set. */
  speakers: z.array(scheduleSpeakerSchema),
  /** Seats booked or held; `capacity` is the hall's, null with no hall. */
  registrations: z.object({
    registered: z.number().int().min(0),
    capacity: z.number().int().min(0).nullable(),
  }),
  event: z.object({
    id: z.uuid(),
    slug: z.string(),
    title: z.string(),
    /** IANA zone of the event; the schedule itself shows IST. */
    timezone: z.string(),
    status: z.enum(eventStatusEnum.enumValues),
  }),
});
export type ScheduleItemDto = z.infer<typeof scheduleItemSchema>;

export const speakerScheduleSchema = z.array(scheduleItemSchema);
