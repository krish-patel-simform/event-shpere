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

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <SpeakerChartBlock />
          <SpeakerSessionsBlock />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <SpeakerTodosBlock />
        </div>
      </div>
    </div>
  );
}
