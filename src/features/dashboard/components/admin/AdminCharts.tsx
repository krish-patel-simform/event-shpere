import { Alert, Button } from "@/src/core/ui";
import { ADMIN_ROUTES } from "../../nav-items";
import type { AdminChartsDto } from "../../schemas/admin-dashboard.schemas";
import { PlatformBreakdown } from "./PlatformBreakdown";
import { WeeklySignupsChart } from "./WeeklySignupsChart";

/** The chart takes 3 of 5 columns and the breakdowns 2, from the large breakpoint up. */
const GRID = "grid gap-5 lg:grid-cols-5";

type AdminChartsProps = {
  /** undefined until the first answer arrives. */
  charts: AdminChartsDto | undefined;
  isLoading?: boolean;
  /** The load failed: the message, with a retry. */
  error?: string | null;
  onRetry?: () => void;
};

function SkeletonCard({ className }: { className: string }) {
  return (
    <div
      className={`h-72 animate-pulse rounded-lg border border-line bg-surface-subtle motion-reduce:animate-none ${className}`}
    />
  );
}

/**
 * The sign-ups chart and the two breakdowns, side by side: skeleton while loading, an error with
 * a retry, else the data. They share one request, so they load and fail together.
 */
export function AdminCharts({
  charts,
  isLoading = false,
  error = null,
  onRetry,
}: AdminChartsProps) {
  if (isLoading) {
    return (
      <div role="status" aria-label="Loading charts" className={GRID}>
        <SkeletonCard className="lg:col-span-3" />
        <SkeletonCard className="lg:col-span-2" />
      </div>
    );
  }
  if (error || !charts) {
    return (
      <Alert tone="error" title="We couldn't load the charts">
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
      <div className="min-w-0 lg:col-span-3">
        <WeeklySignupsChart weeks={charts.weeklySignups} />
      </div>
      <div className="min-w-0 lg:col-span-2">
        <PlatformBreakdown
          eventsByStatus={charts.eventsByStatus}
          accountsByRole={charts.accountsByRole}
          usersHref={ADMIN_ROUTES.users}
        />
      </div>
    </div>
  );
}
