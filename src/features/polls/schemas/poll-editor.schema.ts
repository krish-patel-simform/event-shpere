import { z } from "zod";
import { POLL_MAX_OPTIONS, POLL_MIN_OPTIONS } from "./poll-limits";
import { pollTypeSchema, type CreatePollBody } from "./poll.schemas";

/**
 * Form values of "Create poll" / "Edit poll". Options are objects, which is what useFieldArray
 * needs; `toPollBody` turns them into the body the API takes. The limits are the API's own.
 */
export const pollEditorSchema = z
  .object({
    question: z
      .string()
      .trim()
      .min(1, "Write the question")
      .max(200, "Keep the question under 200 characters"),
    type: pollTypeSchema,
    /** true = attendees see the chart while people vote; false = only after the poll closes. */
    showResults: z.boolean(),
    options: z
      .array(
        z.object({
          value: z
            .string()
            .trim()
            .max(100, "Keep the option under 100 characters"),
        }),
      )
      .max(POLL_MAX_OPTIONS, `Add up to ${POLL_MAX_OPTIONS} options`),
  })
  .superRefine((form, ctx) => {
    if (form.options.length < POLL_MIN_OPTIONS) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: `Add at least ${POLL_MIN_OPTIONS} options`,
      });
    }
    const seen = new Set<string>();
    form.options.forEach((option, index) => {
      const key = option.value.toLowerCase();
      if (!option.value) {
        ctx.addIssue({
          code: "custom",
          path: ["options", index, "value"],
          message: "Write this option or remove it",
        });
      } else if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["options", index, "value"],
          message: "This option is already in the list",
        });
      }
      seen.add(key);
    });
  });

export type PollEditorValues = z.infer<typeof pollEditorSchema>;

export const NEW_POLL_VALUES: PollEditorValues = {
  question: "",
  type: "single_choice",
  showResults: false,
  options: [{ value: "" }, { value: "" }],
};

export function toPollBody(values: PollEditorValues): CreatePollBody {
  return {
    question: values.question,
    type: values.type,
    showResults: values.showResults,
    options: values.options.map((option) => option.value),
  };
}

export function toEditorValues(poll: {
  question: string;
  type: PollEditorValues["type"];
  showResults: boolean;
  options: readonly { label: string }[];
}): PollEditorValues {
  return {
    question: poll.question,
    type: poll.type,
    showResults: poll.showResults,
    options: poll.options.map((option) => ({ value: option.label })),
  };
}
