"use client";

import { Clock } from "lucide-react";
import { cn } from "@/src/core/ui";
import {
  formatCountdown,
  formatHoldEnd,
  HOLD_WARNING_SECONDS,
} from "../utils/hold-countdown";

type Props = {
  secondsLeft: number;
  /** The server's end of the hold (ISO), shown as a time of day. */
  endsAt: string;
};

/**
 * "Your seat is held for 14:32": how long the seat is kept while the buyer pays. The clock is a
 * timer that screen readers do not read out every second; the sentence under it, with the end time
 * of day, is what they get. In the last two minutes the box turns to the warning colour.
 */
export function HoldCountdown({ secondsLeft, endsAt }: Props) {
  const urgent = secondsLeft <= HOLD_WARNING_SECONDS;

  return (
    <div
      className={cn(
        "flex gap-3 rounded-md border p-3 text-sm",
        urgent
          ? "border-warning/40 bg-warning-soft text-warning"
          : "border-info/30 bg-info-soft text-info",
      )}
    >
      <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-0.5">
        <p className="font-semibold">
          Your seat is held for{" "}
          <span role="timer" className="tabular-nums">
            {formatCountdown(secondsLeft)}
          </span>
        </p>
        <p>
          If you have not paid by {formatHoldEnd(endsAt)} the hold ends and the
          seat is released.
        </p>
      </div>
    </div>
  );
}
