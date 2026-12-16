import { z } from "zod";
import {
  keyStartsWith,
  type PersistRule,
} from "@/src/core/pwa/query-persistence";
import { sessionQueryKeys } from "./hooks/session-cache";
import {
  speakerScheduleDaysSchema,
  speakerScheduleSchema,
} from "./schemas/speaker-schedule.schemas";

/**
 * The speaker's own schedule may be kept on the device (in IndexedDB, like the agenda), so it opens
 * offline: the days that have sessions, and each day that was opened or fetched ahead (see
 * `usePrefetchScheduleDays`). Only the schedule: the rest of "My sessions" (the list, a session's
 * page) is not kept. Both answers are stored, so the schema accepts either shape (an empty list is
 * both).
 */
export const speakerSchedulePersistRule: PersistRule = {
  name: "speaker-schedule",
  matches: keyStartsWith(sessionQueryKeys.scheduleAll),
  schema: z.union([speakerScheduleDaysSchema, speakerScheduleSchema]),
};
