"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { formatCount } from "@/src/core/format/format-number";
import {
  Alert,
  Button,
  Card,
  DescriptionList,
  SourceBadge,
  TextField,
} from "@/src/core/ui";
import {
  NEW_POLL_VALUES,
  pollEditorSchema,
  toEditorValues,
  toPollBody,
  type PollEditorValues,
} from "../schemas/poll-editor.schema";
import { POLL_MAX_OPTIONS, POLL_MIN_OPTIONS } from "../schemas/poll-limits";
import type {
  CreatePollBody,
  PollClosing,
  PollDto,
} from "../schemas/poll.schemas";
import type { SessionPollContext } from "../types/session-polls.types";
import {
  NO_AUTO_CLOSE,
  resolveAutoClose,
  type AutoCloseValue,
} from "../utils/auto-close";
import { editScope } from "../utils/session-polls";
import { AutoCloseField } from "./AutoCloseField";
import { PollPhonePreview } from "./PollPhonePreview";

type PollEditorProps = {
  context: SessionPollContext;
  /** The poll being edited; leave out to create a new one. */
  poll?: PollDto;
  /** Why "Open now" is off (another poll of the session is open), or null when it can be used. */
  openBlockedReason?: string | null;
  /** True while the request runs: the buttons are off and the one that was pressed shows a spinner. */
  isPending?: boolean;
  /** Why the last save failed, in words; shown above the buttons so the form is never lost. */
  submitError?: string | null;
  /**
   * "save" keeps it as a draft (or saves the change), "open" saves it and opens it to the room.
   * `closing` is how an opened poll closes by itself (a length, or a typed time), or null; it is
   * always null for "save".
   */
  onSave: (
    body: CreatePollBody,
    then: "save" | "open",
    closing: PollClosing | null,
  ) => void;
  onCancel: () => void;
};

const QUESTION_LIMIT = 200;

/**
 * "Create poll" and "Edit poll" in one form. What can change follows the API: a new poll or a
 * draft changes fully; an open poll only changes who sees the results (question, options and type
 * are locked, which keeps the results honest); a closed poll is not edited at all.
 * "Close automatically" is used by "Open now": the poll closes by itself at the chosen time. A
 * draft does not keep it. Settings the API has no field for yet (up to N choices, default chart,
 * "only organizers") are shown off, with a Static badge.
 */
export function PollEditor({
  context,
  poll,
  openBlockedReason = null,
  isPending = false,
  submitError = null,
  onSave,
  onCancel,
}: PollEditorProps) {
  // Which button was pressed, so only that one shows the spinner.
  const [sent, setSent] = useState<"save" | "open">("save");
  const scope = poll ? editScope(poll) : "all";
  const locked = scope !== "all";
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<PollEditorValues>({
    resolver: zodResolver(pollEditorSchema),
    defaultValues: poll ? toEditorValues(poll) : NEW_POLL_VALUES,
  });
  const { fields, append, remove } = useFieldArray({
    control,
    name: "options",
  });
  const question = useWatch({ control, name: "question" });
  const type = useWatch({ control, name: "type" });
  const showResults = useWatch({ control, name: "showResults" });
  const options = useWatch({ control, name: "options" });
  const resultsName = useId();
  const [autoClose, setAutoClose] = useState<AutoCloseValue>(NO_AUTO_CLOSE);
  const [autoCloseError, setAutoCloseError] = useState<string | null>(null);

  const submitAs = (then: "save" | "open") =>
    handleSubmit((values) => {
      // Only "Open now" uses the closing time; a draft is saved without one.
      let closing: PollClosing | null = null;
      if (then === "open") {
        // Checked against the clock now: a time that was fine when typed may have passed.
        const resolved = resolveAutoClose(autoClose, context.timeZone);
        if (resolved.error) {
          setAutoCloseError(resolved.error);
          return;
        }
        closing = resolved.closing;
      }
      setAutoCloseError(null);
      setSent(then);
      onSave(toPollBody(values), then, closing);
    });
  const optionsError = errors.options?.root?.message ?? errors.options?.message;
  const votes = poll?.results?.options.map((row) => row.votes);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <Card
        title={poll ? "Edit poll" : "Create poll"}
        description={`For ${context.sessionTitle}`}
        className="min-w-0"
      >
        <form
          noValidate
          onSubmit={submitAs("save")}
          className="space-y-6"
          aria-label={poll ? "Edit poll" : "Create poll"}
        >
          {scope === "show-results" && poll?.results && (
            <Alert
              tone="info"
              title={`${formatCount(poll.results.voters)} ${poll.results.voters === 1 ? "person has" : "people have"} voted on this poll`}
            >
              To keep the results honest, the question, the options and the
              answer type are locked. You can still change who sees the results.
            </Alert>
          )}

          {/* A disabled fieldset locks the input without react-hook-form dropping its value. */}
          <fieldset disabled={locked} className="min-w-0 space-y-1.5">
            <TextField
              label="Question"
              placeholder="Ask the audience something"
              autoComplete="off"
              error={errors.question?.message}
              hint="One question, plain words. People read it on a phone."
              {...register("question")}
            />
            <p className="text-right text-xs tabular-nums text-muted">
              {question.length} / {QUESTION_LIMIT}
            </p>
          </fieldset>

          <fieldset className="space-y-2" disabled={locked}>
            <legend className="text-sm font-semibold">Answer type</legend>
            <ChoiceRow
              label="Single choice"
              description="Each person picks one option."
              value="single_choice"
              {...register("type")}
            />
            <ChoiceRow
              label="Multiple choice"
              description="Each person can pick more than one."
              value="multiple_choice"
              {...register("type")}
            />
            {type === "multiple_choice" && (
              <StaticSelect
                label="People can pick"
                value="Any number of options"
              />
            )}
          </fieldset>

          <fieldset className="min-w-0 space-y-3" disabled={locked}>
            <legend className="text-sm font-semibold">
              Options{" "}
              <span className="font-normal text-muted">
                ({fields.length} of {POLL_MAX_OPTIONS})
              </span>
            </legend>
            {fields.map((field, index) => (
              <div key={field.id} className="flex items-start gap-2">
                <TextField
                  label={`Option ${index + 1}`}
                  autoComplete="off"
                  className="min-w-0 flex-1"
                  error={errors.options?.[index]?.value?.message}
                  trailing={
                    votes?.[index] !== undefined ? (
                      <span className="pr-3 text-xs text-muted">
                        {formatCount(votes[index])} votes
                      </span>
                    ) : undefined
                  }
                  {...register(`options.${index}.value`)}
                />
                <Button
                  variant="secondary"
                  aria-label={`Remove option ${index + 1}`}
                  disabled={locked || fields.length <= POLL_MIN_OPTIONS}
                  onClick={() => remove(index)}
                  className="mt-7 px-3"
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </Button>
              </div>
            ))}
            {optionsError && (
              <p role="alert" className="text-sm text-danger">
                {optionsError}
              </p>
            )}
            <Button
              variant="secondary"
              disabled={locked || fields.length >= POLL_MAX_OPTIONS}
              onClick={() => append({ value: "" })}
            >
              <Plus aria-hidden="true" className="size-4" />
              Add option
            </Button>
            <p className="text-sm text-muted">
              From {POLL_MIN_OPTIONS} to {POLL_MAX_OPTIONS} options.
            </p>
          </fieldset>

          <fieldset
            className="space-y-2"
            disabled={scope === "none"}
            aria-describedby={`${resultsName}-hint`}
          >
            <legend className="text-sm font-semibold">
              Who can see the results
            </legend>
            <ChoiceRow
              label="While people vote"
              description="Attendees see the chart move live."
              name={resultsName}
              checked={showResults}
              onChange={() => setValue("showResults", true)}
            />
            <ChoiceRow
              label="After the poll closes"
              description="Attendees see results once you close it."
              name={resultsName}
              checked={!showResults}
              onChange={() => setValue("showResults", false)}
            />
            <ChoiceRow
              label="Only organizers and speakers"
              description="Attendees never see the results."
              name={resultsName}
              checked={false}
              disabled
              badge={<SourceBadge source="static" />}
            />
            <p id={`${resultsName}-hint`} className="text-sm text-muted">
              You and the organizers always see the results.
            </p>
          </fieldset>

          {scope === "all" && (
            <div className="space-y-2">
              <AutoCloseField
                value={autoClose}
                timeZone={context.timeZone}
                error={autoCloseError}
                disabled={isPending}
                onChange={(next) => {
                  setAutoClose(next);
                  setAutoCloseError(null);
                }}
              />
              <p className="text-sm text-muted">
                Used when you press Open now. A draft does not keep it.
              </p>
            </div>
          )}

          <div className="space-y-3 rounded-md border border-dashed border-line p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              More settings
              <SourceBadge source="static" />
            </p>
            <p className="text-sm text-muted">
              Shown as in the design. They do nothing until the API has a field
              for them.
            </p>
            <StaticSelect label="Chart shown by default" value="Bar" />
          </div>

          {context.live && !poll && (
            <p className="text-sm text-muted">
              Opening it shows it to everyone in the room straight away.
            </p>
          )}

          {submitError && (
            <Alert tone="error" title="We could not save the poll">
              {submitError}
            </Alert>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
            {openBlockedReason && scope === "all" && (
              <p className="mr-auto text-sm text-muted">{openBlockedReason}</p>
            )}
            <Button variant="secondary" disabled={isPending} onClick={onCancel}>
              Cancel
            </Button>
            {scope !== "none" && (
              <Button
                type="submit"
                variant={scope === "all" && !poll ? "secondary" : "primary"}
                disabled={isPending}
                isPending={isPending && sent === "save"}
              >
                {poll ? "Save changes" : "Save as draft"}
              </Button>
            )}
            {scope === "all" && (
              <Button
                disabled={openBlockedReason !== null || isPending}
                isPending={isPending && sent === "open"}
                onClick={submitAs("open")}
              >
                Open now
              </Button>
            )}
          </div>
        </form>
      </Card>

      <div className="min-w-0 space-y-5">
        <Card title="What attendees see">
          <PollPhonePreview
            question={question}
            type={type}
            options={options.map((option) => option.value)}
          />
        </Card>
        <Card title="This poll belongs to">
          <DescriptionList
            labelWidth="sm"
            items={[
              { label: "Event", value: context.eventTitle },
              { label: "Session", value: context.sessionTitle },
              ...(context.whenLabel
                ? [{ label: "When", value: context.whenLabel }]
                : []),
              ...(context.place
                ? [{ label: "Hall", value: context.place }]
                : []),
            ]}
          />
          <p className="mt-4 text-sm text-muted">
            This poll is saved to this session of this event. It can&apos;t be
            moved to another session.
          </p>
        </Card>
      </div>
    </div>
  );
}

/** A radio with a title and one line of help, in a bordered row. Spread `register(...)` on it. */
function ChoiceRow({
  label,
  description,
  badge,
  ...inputProps
}: {
  label: string;
  description: string;
  badge?: ReactNode;
} & Omit<ComponentProps<"input">, "type" | "id">) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line p-3 has-checked:border-brand has-checked:bg-brand-soft has-disabled:cursor-not-allowed has-disabled:opacity-70">
      <input type="radio" className="mt-1 size-4" {...inputProps} />
      <span className="space-y-0.5">
        <span className="flex items-center gap-2 text-sm font-semibold">
          {label}
          {badge}
        </span>
        <span className="block text-sm text-muted">{description}</span>
      </span>
    </label>
  );
}

/** A disabled select for a design-only setting: it shows its value and does nothing. */
function StaticSelect({ label, value }: { label: string; value: string }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      <select
        id={id}
        disabled
        className="w-full rounded-md border border-field bg-surface px-3 py-2 text-sm disabled:opacity-70"
      >
        <option>{value}</option>
      </select>
    </div>
  );
}
