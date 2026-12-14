import { z } from "zod";
import { POLL_MAX_OPTIONS, POLL_MIN_OPTIONS } from "./poll-limits";

// Request and response contracts of the polls API. The server parses what it receives with the
// request schemas and the client parses every answer with the response schemas.

export const pollTypeSchema = z.enum(["single_choice", "multiple_choice"]);
export const pollStatusSchema = z.enum(["draft", "open", "closed"]);

//* URLs
export const sessionPollsParams = z.object({
  sessionId: z.uuid("Session id must be a valid id"),
});

export const pollParams = z.object({
  pollId: z.uuid("Poll id must be a valid id"),
});

//* Requests
const questionSchema = z
  .string()
  .trim()
  .min(1, "Write the question")
  .max(200, "Keep the question under 200 characters");

const optionLabelSchema = z
  .string()
  .trim()
  .min(1, "Write this option or remove it")
  .max(100, "Keep the option under 100 characters");

/** 2 to 6 options, none repeated (the database compares without case, so this does too). */
const optionsSchema = z
  .array(optionLabelSchema)
  .min(POLL_MIN_OPTIONS, `Add at least ${POLL_MIN_OPTIONS} options`)
  .max(POLL_MAX_OPTIONS, `Add up to ${POLL_MAX_OPTIONS} options`)
  .refine(
    (labels) =>
      new Set(labels.map((label) => label.toLowerCase())).size ===
      labels.length,
    "Each option must be different",
  );

export const createPollBodySchema = z.strictObject({
  question: questionSchema,
  type: pollTypeSchema.default("single_choice"),
  showResults: z.boolean().default(false),
  options: optionsSchema,
});
export type CreatePollBody = z.infer<typeof createPollBodySchema>;
/** What the browser sends: `type` and `showResults` may be left out (the server defaults them). */
export type CreatePollRequest = z.input<typeof createPollBodySchema>;

/** A draft can change everything; an open poll only `showResults` (the service refuses the rest). */
export const updatePollBodySchema = z
  .strictObject({
    question: questionSchema.optional(),
    type: pollTypeSchema.optional(),
    showResults: z.boolean().optional(),
    options: optionsSchema.optional(),
  })
  .refine(
    (body) => Object.values(body).some((value) => value !== undefined),
    "Send at least one field to change",
  );
export type UpdatePollBody = z.infer<typeof updatePollBodySchema>;
export type UpdatePollRequest = z.input<typeof updatePollBodySchema>;

/** The longest "close after N minutes" the server accepts (one day). */
export const MAX_CLOSES_IN_MINUTES = 24 * 60;

/**
 * What opening a poll may carry (the body can be left out entirely), to make it close by itself.
 * Empty = it stays open until someone closes it. At most one of:
 * - `closesInMinutes`: close N minutes after the poll opens. The SERVER adds it to its own clock,
 *   so a device with a wrong clock cannot send a time that is already past.
 * - `closedAt`: an exact moment the person typed (ISO). That it is after "now" is the service's
 *   rule (it owns the clock).
 */
export const openPollBodySchema = z
  .strictObject({
    closedAt: z.iso.datetime("Choose a valid closing time").optional(),
    closesInMinutes: z
      .number("Choose a valid closing time")
      .int("Choose a valid closing time")
      .min(1, "Choose a valid closing time")
      .max(MAX_CLOSES_IN_MINUTES, "Choose a closing time within a day")
      .optional(),
  })
  .refine(
    (body) => body.closedAt === undefined || body.closesInMinutes === undefined,
    {
      message: "Send a closing time or a number of minutes, not both",
      path: ["closedAt"],
    },
  );
/** When an opened poll closes by itself, as the client sends it: one of the two, never both. */
export type PollClosing = { closesInMinutes: number } | { closedAt: string };
export type OpenPollBody = z.infer<typeof openPollBodySchema>;
export type OpenPollRequest = z.input<typeof openPollBodySchema>;

export const castVoteBodySchema = z.strictObject({
  optionIds: z
    .array(z.uuid("Option id must be a valid id"))
    .min(1, "Choose at least one option")
    .max(POLL_MAX_OPTIONS)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Choose each option once",
    ),
});
export type CastVoteBody = z.infer<typeof castVoteBodySchema>;

//* Responses
export const pollOptionDtoSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  sortOrder: z.number().int(),
});

export const pollResultsDtoSchema = z.object({
  /** How many different people voted. */
  voters: z.number().int().nonnegative(),
  options: z.array(
    z.object({
      optionId: z.uuid(),
      label: z.string(),
      votes: z.number().int().nonnegative(),
      /** Share of the voters who picked this option, 0 to 100 (for multiple choice they add up to more). */
      percent: z.number().min(0).max(100),
    }),
  ),
});

export const pollDtoSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  question: z.string(),
  type: pollTypeSchema,
  status: pollStatusSchema,
  showResults: z.boolean(),
  openedAt: z.iso.datetime().nullable(),
  /**
   * Depends on `status`: an open poll's planned closing time (null = closed by hand), a closed
   * poll's real closing time, null for a draft.
   */
  closedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  options: z.array(pollOptionDtoSchema),
  /** The option ids the signed-in person picked; empty = has not voted. */
  myVote: z.array(z.uuid()),
  /** Null when the person may not see the results (yet). */
  results: pollResultsDtoSchema.nullable(),
});

export const pollListResponseSchema = z.array(pollDtoSchema);

export type PollDto = z.infer<typeof pollDtoSchema>;
export type PollResultsDto = z.infer<typeof pollResultsDtoSchema>;
