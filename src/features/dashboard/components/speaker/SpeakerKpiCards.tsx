import { formatCount } from "@/src/core/format/format-number";
import { Alert, Button, SourceBadge } from "@/src/core/ui";
import type { SpeakerKpisDto } from "../../schemas/speaker-dashboard.schemas";
import { KpiCard } from "../KpiCard";
import { KpiTextCard } from "../KpiTextCard";

/** Same grid as the real cards, so the page does not jump when the numbers arrive. */
const GRID = "grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4";
const KPI_COUNT = 4;

type SpeakerKpiCardsProps = {
  /** undefined until the first answer arrives. */
  kpis: SpeakerKpisDto | undefined;
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
  /**
   * How many to-dos are open. It comes from its own request: null while that one loads or when it
   * failed (the card then shows a dash), so a late or failed list never hides the other cards.
   */
  openTodos: number | null;
};

/**
 * The speaker's KPI cards: skeleton while loading, an error with a retry, else the numbers.
 * "Average rating" has no source yet (there is no ratings table), so it stays, marked Static.
 */
export function SpeakerKpiCards({
  kpis,
  isLoading = false,
  error = null,
  onRetry,
  openTodos,
}: SpeakerKpiCardsProps) {
  if (isLoading) {
    return (
      <div role="status" aria-label="Loading your numbers" className={GRID}>
        {Array.from({ length: KPI_COUNT }, (_, index) => (
          <div
            key={index}
            className="h-24 animate-pulse rounded-lg border border-line bg-surface-subtle motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  }
  if (error || !kpis) {
    return (
      <Alert tone="error" title="We couldn't load your numbers">
        {error ?? "Try again."}
        {onRetry && (
          <Button variant="secondary" onClick={onRetry} className="mt-3">
            Try again
          </Button>
        )}
      </Alert>
    );
  }
  return (
    <div className={GRID}>
      <KpiCard
        label="Upcoming sessions"
        value={kpis.upcomingSessions}
        trend={{
          text: `${formatCount(kpis.draftSessions)} not scheduled yet`,
          tone: "neutral",
        }}
      />
      <KpiCard
        label="Total registrations"
        value={kpis.registrations}
        trend={{
          text: `▲ ${formatCount(kpis.registrationsThisWeek)} this week`,
          tone: kpis.registrationsThisWeek > 0 ? "up" : "neutral",
        }}
      />
      <KpiTextCard
        label="Average rating"
        value="–"
        badge={<SourceBadge source="static" />}
        hint={{ text: "Ratings are not collected yet", tone: "neutral" }}
      />
      {openTodos === null ? (
        <KpiTextCard
          label="Open to-dos"
          value="–"
          hint={{ text: "Not available right now", tone: "neutral" }}
        />
      ) : (
        <KpiCard
          label="Open to-dos"
          value={openTodos}
          trend={
            openTodos === 0
              ? { text: "All done", tone: "neutral" }
              : { text: "Needs your attention", tone: "warning" }
          }
        />
      )}
    </div>
  );
}
