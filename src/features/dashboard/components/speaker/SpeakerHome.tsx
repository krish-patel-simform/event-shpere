import { SpeakerChartBlock } from "./SpeakerChartBlock";
import { SpeakerHeroBlock } from "./SpeakerHeroBlock";
import { SpeakerKpisBlock } from "./SpeakerKpisBlock";
import { SpeakerSessionsBlock } from "./SpeakerSessionsBlock";
import { SpeakerTodosBlock } from "./SpeakerTodosBlock";

/**
 * The speaker's dashboard home. Five blocks on live data, each with its own request sent at the
 * same moment (they load in parallel and fail alone): the next-session banner and "Your upcoming
 * sessions" (one shared request to GET /api/me/speaker-sessions), the KPI cards (one request), the
 * registrations chart and the to-do list (whose count also feeds the "Open to-dos" card).
 *
 * "Average rating" has no source yet (no ratings table), so that one card stays, marked Static.
 */
export function SpeakerHome() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <SpeakerHeroBlock />

      <SpeakerKpisBlock />

      {/* The chart and the to-do list share a row (the to-do card stretches to the chart's height),
          and the sessions get a full row below: a short card beside two tall ones left a gap. */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <SpeakerChartBlock />
        </div>
        <div className="min-w-0">
          <SpeakerTodosBlock />
        </div>
      </div>

      <SpeakerSessionsBlock />
    </div>
  );
}
