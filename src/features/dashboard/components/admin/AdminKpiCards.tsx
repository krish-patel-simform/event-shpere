import { formatCount } from "@/src/core/format/format-number";
import { Alert, Button } from "@/src/core/ui";
import type { AdminKpisDto } from "../../schemas/admin-dashboard.schemas";
import { KpiCard, type KpiTrend } from "../KpiCard";

/** Same grid as the real cards, so the page does not jump when the numbers arrive. */
const GRID = "grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4";
const KPI_COUNT = 5;

export function registrationsTrend(changePct: number | null): KpiTrend {
  // No registrations in the period before: there is nothing to compare with, and "+0%" would lie.
  if (changePct === null) {
    return { text: "No earlier period to compare", tone: "neutral" };
  }
  if (changePct > 0) {
    return { text: `▲ ${changePct}% vs last period`, tone: "up" };
  }
  if (changePct < 0) {
    return {
      text: `▼ ${Math.abs(changePct)}% vs last period`,
      tone: "warning",
    };
  }
  return { text: "Same as last period", tone: "neutral" };
}

function kpiCards(kpis: AdminKpisDto) {
  return [
    {
      label: "Total users",
      value: kpis.totalUsers,
      trend: { text: `▲ ${formatCount(kpis.newUsers)} new`, tone: "up" },
    },
    {
      label: "Approved organizers",
      value: kpis.approvedOrganizers,
      trend: {
        text: `${formatCount(kpis.pendingOrganizers)} awaiting approval`,
        tone: kpis.pendingOrganizers > 0 ? "warning" : "neutral",
      },
    },
    {
      label: "Published events",
      value: kpis.publishedEvents,
      trend: {
        text: `${formatCount(kpis.draftEvents)} drafts in progress`,
        tone: "neutral",
      },
    },
    {
      label: "Event registrations",
      value: kpis.registrations,
      trend: registrationsTrend(kpis.registrationsChangePct),
    },
    {
      label: "Suspended users",
      value: kpis.suspendedUsers,
      trend: { text: "Suspended right now", tone: "neutral" },
    },
  ] satisfies { label: string; value: number; trend: KpiTrend }[];
}

type AdminKpiCardsProps = {
  /** undefined until the first answer arrives. */
  kpis: AdminKpisDto | undefined;
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

/** The admin's KPI cards: skeleton while loading, an error with a retry, else the five numbers. */
export function AdminKpiCards({
  kpis,
  isLoading = false,
  error = null,
  onRetry,
}: AdminKpiCardsProps) {
  if (isLoading) {
    return (
      <div role="status" aria-label="Loading platform numbers" className={GRID}>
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
      <Alert tone="error" title="We couldn't load the platform numbers">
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
      {kpiCards(kpis).map((card) => (
        <KpiCard key={card.label} {...card} />
      ))}
    </div>
  );
}
