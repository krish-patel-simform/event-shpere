import { z } from "zod";
import { ANNOUNCEMENT_MESSAGE_MAX, ANNOUNCEMENT_TITLE_MAX } from "../constants";

// The announcements API's contract: what the route accepts and what it answers. The server
// validates every request with these, and the client validates the form with the same body schema.

//* POST /api/events/[eventId]/announcements
export const announcementEventParam = z.object({
  eventId: z.uuid("Event id must be a valid id"),
});

export const sendAnnouncementBody = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Write a title")
    .max(
      ANNOUNCEMENT_TITLE_MAX,
      `The title can be at most ${ANNOUNCEMENT_TITLE_MAX} characters`,
    ),
  /** Optional: a title alone is a fine announcement. */
  message: z
    .string()
    .trim()
    .max(
      ANNOUNCEMENT_MESSAGE_MAX,
      `The message can be at most ${ANNOUNCEMENT_MESSAGE_MAX} characters`,
    )
    .default(""),
  /** Marks the announcement as urgent (shown with an "Urgent" badge; it is saved on each notification). */
  isUrgent: z.boolean().default(false),
});
/** What the form holds (before defaults are applied). */
export type SendAnnouncementInput = z.input<typeof sendAnnouncementBody>;
export type SendAnnouncementBody = z.output<typeof sendAnnouncementBody>;

/** How many people were told. 0 = nobody has a ticket yet (nothing was sent). */
export const sendAnnouncementResultSchema = z.object({
  recipients: z.number().int().min(0),
});
export type SendAnnouncementResultDto = z.infer<
  typeof sendAnnouncementResultSchema
>;
