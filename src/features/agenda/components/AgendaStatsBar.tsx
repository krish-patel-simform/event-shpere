import type { AgendaStats } from "../types/agenda.types";
import { formatDuration } from "../utils/agenda-time";

/** The four numbers above the agenda. The clash count has a note under it when it is not zero. */
export function AgendaStatsBar({ stats }: { stats: AgendaStats }) {
  const items = [
    { label: "Sessions planned", value: String(stats.planned) },
    {
      label: "Time planned",
      value:
        stats.plannedMinutes === 0
          ? "0 min"
          : formatDuration(stats.plannedMinutes),
    },
    { label: "Seats booked", value: String(stats.seatsBooked) },
    { label: "Clash to resolve", value: String(stats.clashes) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-y-4 rounded-lg border border-line bg-surface py-4 sm:grid-cols-4">
      {items.map(({ label, value }) => (
        <div
          key={label}
          className="flex flex-col-reverse border-line px-6 sm:border-l sm:first:border-l-0"
        >
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
