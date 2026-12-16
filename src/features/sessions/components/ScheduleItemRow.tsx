import Link from "next/link";
import {
  durationMinutes,
  formatClock,
  formatDuration,
} from "@/src/core/format/india-day";
import { Badge, cn } from "@/src/core/ui";
import { publicSessionHref } from "@/src/features/events";
import { sessionHref } from "../routes";
import type { ScheduleItemDto } from "../schemas/speaker-schedule.schemas";
import {
  isLiveNow,
  placeAndType,
  presentersText,
  seatsText,
} from "../utils/speaker-schedule-display";

/**
 * One session of the day. The speaker's own sessions are tinted with a brand edge and say
 * "Your session" and how many seats are taken; the other speakers' sessions (Full programme) are
 * plain and link to the public session page. A cancelled session stays, struck through, so the
 * speaker sees it was cancelled. `now` is in ms, so the "Live now" badge follows the clock.
 */
export function ScheduleItemRow({
  item,
  now,
}: {
  item: ScheduleItemDto;
  now: number;
}) {
  const cancelled = item.status === "cancelled";
  const eventCancelled = !cancelled && item.event.status === "cancelled";
  const presenters = presentersText(item);
  const href = item.isMine
    ? sessionHref(item.id)
    : publicSessionHref(item.event.slug, item.id);

  return (
    <li
      className={cn(
        "flex flex-wrap gap-x-4 gap-y-2 border-b border-line border-l-4 px-5 py-4 last:border-b-0",
        item.isMine
          ? "border-l-brand bg-brand-soft/40"
          : "border-l-transparent",
      )}
    >
      <div className="w-24 shrink-0">
        <p
          className={cn(
            "text-sm font-semibold",
            item.isMine && "text-brand",
            cancelled && "line-through",
          )}
        >
          {formatClock(item.startAt)}
        </p>
        <p className="text-xs text-muted">
          {formatDuration(durationMinutes(item.startAt, item.endAt))}
        </p>
      </div>

      <div className="min-w-0 flex-1">
        <Link
          href={href}
          className={cn(
            "font-semibold hover:underline",
            item.isMine ? "text-base" : "text-foreground",
            cancelled && "text-muted line-through",
          )}
        >
          {item.title}
        </Link>
        <p className="text-sm text-muted">
          {[
            placeAndType(item),
            presenters,
            item.isMine ? seatsText(item) : "",
            item.event.title,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      <div className="flex shrink-0 flex-wrap items-start gap-1.5">
        {isLiveNow(item, now) && <Badge tone="success">Live now</Badge>}
        {cancelled && <Badge tone="danger">Cancelled</Badge>}
        {eventCancelled && <Badge tone="danger">Event cancelled</Badge>}
        {item.isMine && !cancelled && <Badge tone="brand">Your session</Badge>}
      </div>
    </li>
  );
}
