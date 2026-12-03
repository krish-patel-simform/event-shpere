"use client";

import { useState } from "react";
import { Button } from "@/src/core/ui";
import {
  daysIn,
  formatRange,
  presetRange,
  RANGE_LABEL,
  validateRange,
  type DateRange,
  type RangePreset,
} from "../utils/revenue-view";

const FIELD =
  "rounded-md border border-field bg-surface px-3 py-2.5 text-sm text-foreground";

/**
 * The date range of the revenue pages: a ready-made range or two dates typed in, up to 12 months,
 * in India time. Apply stays off until the range is valid, and the page keeps showing the last good
 * range while the person is still choosing. A preset fills in its dates, which can then be edited.
 */
export function DateRangeControl({
  range,
  now,
  onApply,
}: {
  /** The range the page is showing now. */
  range: DateRange;
  /** The moment presets are counted from; tests pass a fixed one. */
  now: Date;
  onApply: (range: DateRange) => void;
}) {
  const [preset, setPreset] = useState<RangePreset>("last_month");
  const [draft, setDraft] = useState<DateRange>(range);

  const check = validateRange(draft);
  const unchanged = draft.from === range.from && draft.to === range.to;

  function choosePreset(next: RangePreset) {
    setPreset(next);
    const fromPreset = presetRange(next, now);
    if (fromPreset) setDraft(fromPreset);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Date range
          <select
            value={preset}
            onChange={(event) =>
              choosePreset(event.target.value as RangePreset)
            }
            className={FIELD}
          >
            {(Object.keys(RANGE_LABEL) as RangePreset[]).map((key) => (
              <option key={key} value={key}>
                {RANGE_LABEL[key]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          From
          <input
            type="date"
            value={draft.from}
            onChange={(event) => {
              setPreset("custom");
              setDraft({ ...draft, from: event.target.value });
            }}
            aria-invalid={!check.ok || undefined}
            className={FIELD}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          To
          <input
            type="date"
            value={draft.to}
            onChange={(event) => {
              setPreset("custom");
              setDraft({ ...draft, to: event.target.value });
            }}
            aria-invalid={!check.ok || undefined}
            className={FIELD}
          />
        </label>
        <Button
          variant="secondary"
          disabled={!check.ok || unchanged}
          onClick={() => onApply(draft)}
        >
          Apply
        </Button>
      </div>

      {!check.ok ? (
        <p role="alert" className="text-sm text-danger">
          {check.message}
        </p>
      ) : (
        <p className="text-sm text-muted">
          {formatRange(draft)} · {daysIn(draft)}{" "}
          {daysIn(draft) === 1 ? "day" : "days"}. Up to 12 months. India time.
          Charts group by day up to 31 days, then by week.
        </p>
      )}
    </div>
  );
}
