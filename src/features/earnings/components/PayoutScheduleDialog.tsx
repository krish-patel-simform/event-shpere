"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  FilterSelect,
} from "@/src/core/ui";
import {
  payoutScheduleLabel,
  WEEKDAYS,
} from "@/src/core/stripe/payout-schedule-label";
import {
  updatePayoutScheduleBodySchema,
  type PayoutScheduleDto,
  type UpdatePayoutScheduleBody,
} from "@/src/core/stripe/payout-schedule.schemas";

type Interval = "daily" | "weekly" | "monthly";
type Weekday = (typeof WEEKDAYS)[number];

const INTERVAL_OPTIONS: { value: Interval; label: string }[] = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Once a week" },
  { value: "monthly", label: "Once a month" },
];

const capitalise = (word: string) =>
  `${word.charAt(0).toUpperCase()}${word.slice(1)}`;

const WEEKDAY_OPTIONS = WEEKDAYS.map((day) => ({
  value: day,
  label: capitalise(day),
}));

const MONTH_DAY_OPTIONS = Array.from({ length: 31 }, (_, index) => ({
  value: String(index + 1),
  label: String(index + 1),
}));

type Choice = { interval: Interval; weekday: Weekday; monthDay: number };

/** Where the form starts: today's schedule, or Daily when Stripe has none we can offer (manual). */
function startingChoice(current: PayoutScheduleDto | null): Choice {
  const interval: Interval =
    current?.interval === "weekly" || current?.interval === "monthly"
      ? current.interval
      : "daily";
  return {
    interval,
    weekday: current?.weeklyDay ?? "monday",
    monthDay: current?.monthlyDay ?? 1,
  };
}

/** The request for a choice. Each interval carries only its own day. */
function toBody(choice: Choice): UpdatePayoutScheduleBody | null {
  const candidate =
    choice.interval === "daily"
      ? { interval: "daily" }
      : choice.interval === "weekly"
        ? { interval: "weekly", weeklyDay: choice.weekday }
        : { interval: "monthly", monthlyDay: choice.monthDay };
  const parsed = updatePayoutScheduleBodySchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/** True when saving this choice would change nothing. Only the day that applies is compared. */
function isSameAs(choice: Choice, current: PayoutScheduleDto | null): boolean {
  if (!current || current.interval !== choice.interval) return false;
  if (choice.interval === "weekly") return current.weeklyDay === choice.weekday;
  if (choice.interval === "monthly")
    return current.monthlyDay === choice.monthDay;
  return true;
}

function ScheduleForm({
  intro,
  current,
  currentLabel,
  onClose,
  onSave,
  isPending,
  errorMessage,
}: Omit<Props, "open" | "title">) {
  const [choice, setChoice] = useState<Choice>(() => startingChoice(current));
  const body = toBody(choice);
  const unchanged = isSameAs(choice, current);
  const afterLabel = payoutScheduleLabel({
    interval: choice.interval,
    weeklyDays: [choice.weekday],
    monthlyDays: [choice.monthDay],
  });

  // After a failed save, move keyboard focus to the message (it is announced as an alert too).
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (errorMessage) errorBox.current?.focus();
  }, [errorMessage]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (body && !unchanged && !isPending) onSave(body);
      }}
    >
      <DialogBody>
        <p>{intro}</p>
        <p className="text-sm text-muted">
          Now:{" "}
          <strong className="text-foreground">
            {currentLabel ?? "Not set"}
          </strong>
        </p>

        {current?.interval === "manual" && (
          <Alert tone="info">
            Payouts are set to manual on Stripe, so money only leaves when
            someone asks for a payout. Choosing an interval below turns
            automatic payouts on.
          </Alert>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <FilterSelect
            label="How often"
            value={choice.interval}
            options={INTERVAL_OPTIONS}
            onChange={(interval) => setChoice({ ...choice, interval })}
          />
          {choice.interval === "weekly" && (
            <FilterSelect
              label="Day of the week"
              value={choice.weekday}
              options={WEEKDAY_OPTIONS}
              onChange={(weekday) => setChoice({ ...choice, weekday })}
            />
          )}
          {choice.interval === "monthly" && (
            <FilterSelect
              label="Day of the month"
              value={String(choice.monthDay)}
              options={MONTH_DAY_OPTIONS}
              onChange={(day) =>
                setChoice({ ...choice, monthDay: Number(day) })
              }
            />
          )}
        </div>

        {choice.interval === "monthly" && choice.monthDay > 28 && (
          <p className="text-sm text-muted">
            In months with fewer days, the payout goes out on the last day of
            the month.
          </p>
        )}

        <p className="rounded-md bg-surface-subtle px-3 py-2 text-sm">
          After you save: <strong>{afterLabel ?? "—"}</strong>
        </p>
        <p className="text-sm text-muted">
          Payouts already on their way are not changed. The new interval applies
          to the next ones.
        </p>

        {errorMessage && (
          <Alert tone="error" ref={errorBox}>
            {errorMessage}
          </Alert>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          isPending={isPending}
          disabled={!body || unchanged}
        >
          {isPending
            ? "Saving…"
            : unchanged
              ? "No change to save"
              : "Save interval"}
        </Button>
      </DialogFooter>
    </form>
  );
}

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** One sentence on whose money this is and where it goes. */
  intro: string;
  /** The schedule Stripe has now, for the form to start from; null when Stripe did not say. */
  current: PayoutScheduleDto | null;
  /** The same schedule in words ("Daily"). */
  currentLabel: string | null;
  /** Called with a request that already passed the shared Zod schema. */
  onSave: (body: UpdatePayoutScheduleBody) => void;
  isPending: boolean;
  /** Why the last save failed, in our words; null when it did not. */
  errorMessage: string | null;
};

/**
 * "Change payout interval": how often Stripe pays out, with a live preview of the result in
 * words. Shared by the organizer's Earnings screen and the admin's Payouts tab, which only differ
 * in the words around it and in the endpoint behind `onSave`. The form lives inside the dialog, so
 * it starts from the current schedule every time the dialog opens. Manual is never offered.
 */
export function PayoutScheduleDialog({ open, onClose, title, ...form }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <ScheduleForm {...form} onClose={onClose} />
    </Dialog>
  );
}
