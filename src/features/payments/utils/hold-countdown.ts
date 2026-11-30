// The seat-hold clock on the checkout page. The END of the hold is decided by the server
// (`expiresAt`); the browser only counts down to it so the buyer can see how long is left.

/** Whole seconds from `now` to the end of the hold. Never below 0: a past end is just 0. */
export function secondsUntil(expiresAt: string, now: Date): number {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.ceil(ms / 1000));
}

/** 1721 seconds → "28:41". An hour or more shows hours too ("1:05:00"). */
export function formatCountdown(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${rest}`;
  }
  return `${String(minutes).padStart(2, "0")}:${rest}`;
}

/** The time of day the hold ends, in the buyer's own time zone: "14:32". */
export function formatHoldEnd(expiresAt: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(expiresAt));
}

/** The last two minutes: the countdown changes colour so it is not missed. */
export const HOLD_WARNING_SECONDS = 120;
