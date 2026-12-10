"use client";

import { useId, useState } from "react";
import { zoneLabel } from "@/src/core/format/format-zoned";
import { TextField } from "@/src/core/ui";
import {
  AUTO_CLOSE_CHOICES,
  earliestClosingInput,
  type AutoCloseChoice,
  type AutoCloseValue,
} from "../utils/auto-close";

type AutoCloseFieldProps = {
  value: AutoCloseValue;
  onChange: (value: AutoCloseValue) => void;
  /** The session's zone: a time typed here is read on its clock. */
  timeZone: string;
  /** Why the chosen time cannot be used (shown under the time input). */
  error?: string | null;
  disabled?: boolean;
};

/**
 * "Close automatically": never, a few minutes after opening, or at a set time. It only collects
 * the choice; `resolveAutoClose` turns it into the closing time and checks that it is after now
 * (and the API checks it again).
 */
export function AutoCloseField({
  value,
  onChange,
  timeZone,
  error = null,
  disabled = false,
}: AutoCloseFieldProps) {
  const selectId = useId();
  // The first minute a typed time may have. Read once: it only guides the picker, and the
  // submit checks the real clock.
  const [earliest] = useState(() => earliestClosingInput(new Date(), timeZone));

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor={selectId} className="block text-sm font-semibold">
          Close automatically
        </label>
        <select
          id={selectId}
          value={value.choice}
          disabled={disabled}
          // The browser gives a string; it can only be one of the options we rendered.
          onChange={(event) =>
            onChange({
              ...value,
              choice: event.target.value as AutoCloseChoice,
            })
          }
          className="w-full rounded-md border border-field bg-surface px-3 py-2 text-sm disabled:opacity-70"
        >
          {AUTO_CLOSE_CHOICES.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      </div>

      {value.choice === "custom" && (
        <TextField
          type="datetime-local"
          label="Closes at"
          min={earliest}
          value={value.at}
          disabled={disabled}
          error={error ?? undefined}
          hint={`On the session's clock (${zoneLabel(timeZone)}). It must be after now.`}
          className="max-w-xs"
          onChange={(event) => onChange({ ...value, at: event.target.value })}
        />
      )}
    </div>
  );
}
