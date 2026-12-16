import { formatCount } from "@/src/core/format/format-number";
import { Alert, Button } from "@/src/core/ui";
import type { OrganizerKpisDto } from "../../schemas/organizer-dashboard.schemas";
import { KpiCard } from "../KpiCard";
import { KpiTextCard } from "../KpiTextCard";

/** Same grid as the real cards, so the page does not jump when the numbers arrive. */
const GRID = "grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4";
const KPI_COUNT = 3;

type OrganizerKpiCardsProps = {
  /** undefined until the first answer arrives. */
  kpis: OrganizerKpisDto | undefined;
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/** The organizer's KPI cards: skeleton while loading, an error with a retry, else the numbers. */
export function OrganizerKpiCards({
  kpis,
  isLoading = false,
  error = null,
  onRetry,
}: OrganizerKpiCardsProps) {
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
        label="Published events"
        value={kpis.publishedEvents}
        trend={{
          text: `${formatCount(kpis.draftEvents)} draft · ${formatCount(kpis.completedEvents)} completed`,
          tone: "neutral",
        }}
      />
      <KpiCard
        label="Event registrations"
        value={kpis.registrations}
        trend={{
          text: `▲ ${formatCount(kpis.registrationsThisWeek)} this week`,
          tone: kpis.registrationsThisWeek > 0 ? "up" : "neutral",
        }}
      />
      <KpiTextCard
        label="Seats filled"
        // null = no published event has a seat limit: a dash, never "0%".
        value={kpis.seatsFilledPct === null ? "–" : `${kpis.seatsFilledPct}%`}
        hint={{
          text:
            kpis.seatsFilledPct === null
              ? "No published event has a seat limit"
              : "Across published events",
          tone: "neutral",
        }}
      />
    </div>
  );
}
