import { zonedParts } from "@/src/core/format/format-zoned";
import type { MySessionDto } from "@/src/features/sessions";

/** A session of the speaker's home has its times (a scheduled one always does); this tells TypeScript so. */
export type TimedSession = MySessionDto & { startAt: string; endAt: string };

export function hasTimes(session: MySessionDto): session is TimedSession {
  return session.startAt !== null && session.endAt !== null;
}

/** "10:00 – 10:45", read in the event's own zone. */
export function formatSessionTimes(session: TimedSession): string {
  const { timezone } = session.event;
  const start = zonedParts(session.startAt, timezone);
  const end = zonedParts(session.endAt, timezone);
  return `${start.hour}:${start.minute} – ${end.hour}:${end.minute}`;
}

/** "talk" → "Talk". */
export function formatSessionType(type: MySessionDto["type"]): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}
