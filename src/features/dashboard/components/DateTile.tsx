import { cn } from "@/src/core/ui";
import { thumbDate } from "@/src/core/format/format-zoned";
import { formatDayTile, formatMonthTile } from "../utils/home-format";

/** A small calendar tile ("DEC / 3"). Decorative: the full date is always written next to it. */
export function DateTile({
  iso,
  timezone,
  muted = false,
}: {
  /** The date to show; null draws a dashed "TBD" tile for something not scheduled yet. */
  iso: string | null;
  /** The IANA zone the date is read in (an event's own zone). Without it: India, as before. */
  timezone?: string;
  muted?: boolean;
}) {
  const tile =
    iso === null
      ? null
      : timezone
        ? thumbDate(iso, timezone)
        : { month: formatMonthTile(iso), day: formatDayTile(iso) };

  return (
    <div
      aria-hidden="true"
      className={cn(
        "w-14 shrink-0 overflow-hidden rounded-md border text-center",
        tile === null ? "border-dashed border-field" : "border-line",
        muted && "opacity-60",
      )}
    >
      <span className="block bg-surface-subtle py-0.5 text-[11px] font-bold text-danger">
        {tile === null ? "TBD" : tile.month}
      </span>
      <b className="block pb-1 pt-0.5 text-xl">
        {tile === null ? "–" : tile.day}
      </b>
    </div>
  );
}
