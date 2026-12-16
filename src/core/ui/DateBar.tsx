"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { DayPicker } from "react-day-picker";
import "react-day-picker/style.css";
import "./date-picker.css";
import "./date-bar.css";
import { fromDateKey, toDateKey } from "../format/date-key";
import { addDays, dayStart, formatDayLong } from "../format/india-day";
import { cn } from "./cn";

/**
 * Picks one day (an IST day key): arrows for the day before and after, a button that opens a
 * month calendar, and "Today". Days before `min` and after `max` are greyed out and cannot be
 * chosen; any day inside can, with or without sessions. A dot marks the days that have sessions.
 * Used by the agenda pages and the speaker's schedule.
 */
export function DateBar({
  value,
  min,
  max,
  today = min,
  markedDays,
  markedLabel = "Has sessions in your events",
  open,
  onOpenChange,
  onChange,
}: {
  /** Today, for the "Today" button. It is the first day that can be chosen unless said otherwise. */
  today?: string;
  /** What the dot under a day means, in the calendar's legend. */
  markedLabel?: string;
  /** The calendar is open. The page holds it, so "Open calendar" in an empty state can open it. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The chosen day, "2026-12-09". */
  value: string;
  /** The first and the last day that can be chosen. */
  min: string;
  max: string;
  /** Days that have sessions in the person's events. */
  markedDays: readonly string[];
  onChange: (key: string) => void;
}) {
  const panelId = useId();
  const setOpen = onOpenChange;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }
    // Escape closes the calendar and puts focus back on the button that opened it. It is a
    // document listener (not an onKeyDown on the wrapper div) because the wrapper is not an
    // interactive element; the buttons and the calendar inside it are.
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setOpen]);

  const first = fromDateKey(min) ?? undefined;
  const last = fromDateKey(max) ?? undefined;
  const selected = fromDateKey(value) ?? undefined;
  const marked = markedDays
    .map((key) => fromDateKey(key))
    .filter((date): date is Date => date !== null);

  const stepButton =
    "flex size-10 items-center justify-center rounded-md border border-field bg-surface hover:bg-surface-subtle disabled:cursor-not-allowed disabled:text-muted/50 disabled:hover:bg-surface";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-label="Previous day"
        disabled={value <= min}
        onClick={() => onChange(addDays(value, -1))}
        className={stepButton}
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
      </button>

      <div ref={root} className="relative">
        <button
          ref={button}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen(!open)}
          className={cn(
            "flex h-10 min-w-48 items-center justify-between gap-2 rounded-md border bg-surface px-3 text-sm font-semibold",
            open ? "border-brand ring-2 ring-brand/25" : "border-field",
          )}
        >
          <span aria-live="polite">{formatDayLong(dayStart(value))}</span>
          <CalendarDays aria-hidden="true" className="size-4 text-muted" />
        </button>
        {open && (
          <div
            id={panelId}
            role="dialog"
            aria-label="Choose a day"
            className="date-picker absolute z-20 mt-1.5 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-surface p-3 shadow-xl"
          >
            <DayPicker
              mode="single"
              required
              selected={selected}
              onSelect={(date) => {
                onChange(toDateKey(date));
                setOpen(false);
                button.current?.focus();
              }}
              defaultMonth={selected ?? first}
              startMonth={first}
              endMonth={last}
              disabled={[
                ...(first ? [{ before: first }] : []),
                ...(last ? [{ after: last }] : []),
              ]}
              modifiers={{ hasSessions: marked }}
              modifiersClassNames={{ hasSessions: "agenda-has-sessions" }}
              weekStartsOn={1}
              autoFocus
            />
            <div className="mt-2 space-y-1 border-t border-line pt-2 text-xs text-muted">
              <p className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-brand"
                />
                {markedLabel}
              </p>
              <p>
                You can pick days from {formatDayLong(dayStart(min))} to{" "}
                {formatDayLong(dayStart(max))}.
              </p>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        aria-label="Next day"
        disabled={value >= max}
        onClick={() => onChange(addDays(value, 1))}
        className={stepButton}
      >
        <ChevronRight aria-hidden="true" className="size-5" />
      </button>
      <button
        type="button"
        disabled={value === today}
        onClick={() => onChange(today)}
        className="h-10 rounded-md px-3 text-sm font-semibold text-link hover:bg-surface-subtle disabled:text-muted disabled:hover:bg-transparent"
      >
        Today
      </button>
    </div>
  );
}
