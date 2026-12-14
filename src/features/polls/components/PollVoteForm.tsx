"use client";

import { useId, useState } from "react";
import { NeedsConnectionNote } from "@/src/core/network/NeedsConnectionNote";
import { useIsOffline } from "@/src/core/network/use-is-offline";
import { Button } from "@/src/core/ui";
import type { PollDto } from "../schemas/poll.schemas";

/**
 * The answer box of an open poll: one option for a single-choice poll (radio buttons), any number
 * for a multiple-choice one (checkboxes). Submit stays off until something is chosen.
 */
export function PollVoteForm({
  poll,
  onSubmit,
  isPending = false,
}: {
  poll: PollDto;
  onSubmit: (optionIds: string[]) => void;
  isPending?: boolean;
}) {
  const name = useId();
  // A vote is a request: switched off offline, with the reason under the button.
  const offline = useIsOffline();
  const [chosen, setChosen] = useState<string[]>([]);
  const multiple = poll.type === "multiple_choice";

  const toggle = (optionId: string) =>
    setChosen((current) =>
      multiple
        ? current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId]
        : [optionId],
    );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen.length > 0) onSubmit(chosen);
      }}
      className="space-y-4"
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm text-muted">
          {multiple ? "Pick as many as you like" : "Pick one"}
        </legend>
        {poll.options.map((option) => {
          const selected = chosen.includes(option.id);
          return (
            <label
              key={option.id}
              className={
                selected
                  ? "flex cursor-pointer items-center gap-3 rounded-md border border-brand bg-brand-soft px-4 py-3 text-brand-soft-foreground"
                  : "flex cursor-pointer items-center gap-3 rounded-md border border-line px-4 py-3 hover:bg-surface-subtle"
              }
            >
              <input
                type={multiple ? "checkbox" : "radio"}
                name={name}
                checked={selected}
                onChange={() => toggle(option.id)}
                className="size-4 accent-brand"
              />
              <span className="font-medium">{option.label}</span>
            </label>
          );
        })}
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Votes are anonymous. You can take your vote back while the poll is
          open.
        </p>
        <Button
          type="submit"
          disabled={chosen.length === 0 || offline}
          isPending={isPending}
        >
          Submit vote
        </Button>
      </div>
      <NeedsConnectionNote action="vote" />
    </form>
  );
}
