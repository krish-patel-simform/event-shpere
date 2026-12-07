import { Coffee } from "lucide-react";
import type { AgendaBlock, AgendaSession } from "../types/agenda.types";
import { formatDuration, formatRange } from "../utils/agenda-time";
import { AgendaCard, AgendaTime, type CardActions } from "./AgendaCard";
import { ClashGroup } from "./ClashGroup";

/** The element id of a clash group, so the banner's "Go to clash" can find it. */
export function clashElementId(sessions: readonly AgendaSession[]): string {
  return `clash-${[...sessions.map((s) => s.id)].sort().join("-")}`;
}

/**
 * One day of the agenda in time order: sessions, clash groups and the free time between them.
 * Free time is a quiet dashed line, not a card, so the sessions stay the main thing.
 */
export function AgendaTimeline({
  blocks,
  actions,
  onReorderClash,
}: {
  blocks: readonly AgendaBlock[];
  actions: CardActions;
  /** The clash's session ids in their new order. */
  onReorderClash: (nextIds: string[]) => void;
}) {
  return (
    <ul className="space-y-2.5">
      {blocks.map((block) => {
        if (block.kind === "gap") {
          return (
            <li
              key={`gap-${block.startsAt}`}
              className="ml-[78px] flex items-center gap-1.5 rounded-md border border-dashed border-field px-3 py-1.5 text-sm text-muted"
            >
              <Coffee aria-hidden="true" className="size-4" />
              Free · {formatRange(block.startsAt, block.endsAt)} ·{" "}
              {formatDuration(block.minutes)}
            </li>
          );
        }
        if (block.kind === "clash") {
          return (
            <li key={clashElementId(block.sessions)}>
              <ClashGroup
                id={clashElementId(block.sessions)}
                sessions={block.sessions}
                startsAt={block.startsAt}
                endsAt={block.endsAt}
                actions={actions}
                onReorder={onReorderClash}
              />
            </li>
          );
        }
        return (
          <li key={block.session.id} className="flex gap-3.5">
            <AgendaTime session={block.session} />
            <div className="min-w-0 flex-1">
              <AgendaCard session={block.session} actions={actions} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
