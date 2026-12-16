import { Alert, Button } from "@/src/core/ui";
import type { AttendeeKpisDto } from "../../schemas/attendee-dashboard.schemas";
import { KpiCard } from "../KpiCard";

/** Same grid as the real cards, so the page does not jump when the numbers arrive. */
const GRID = "grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4";
const KPI_COUNT = 3;

type AttendeeKpiCardsProps = {
  /** undefined until the first answer arrives. */
  kpis: AttendeeKpisDto | undefined;
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/** The attendee's KPI cards: skeleton while loading, an error with a retry, else the numbers. */
export function AttendeeKpiCards({
  kpis,
  isLoading = false,
  error = null,
  onRetry,
}: AttendeeKpiCardsProps) {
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
      <KpiCard label="Upcoming events" value={kpis.upcomingEvents} />
      <KpiCard
        label="Sessions booked"
        value={kpis.sessionsBooked}
        trend={{ text: "In your current and upcoming events", tone: "neutral" }}
      />
      <KpiCard label="Polls voted" value={kpis.pollsVoted} />
    </div>
  );
}
