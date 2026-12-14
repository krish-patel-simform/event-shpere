"use client";

import { useGetPendingOrganizers } from "../../hooks/useGetPendingOrganizers";
import { ADMIN_ROUTES } from "../../nav-items";
import { OrganizerApprovalQueue } from "./OrganizerApprovalQueue";

/**
 * The approval queue with its own request: it loads, fails and retries on its own, so a slow or
 * failed block never holds back the others (each block of the dashboard sends its own request).
 */
export function PendingOrganizersBlock() {
  const { data, isPending, isError, error, refetch } =
    useGetPendingOrganizers();

  return (
    <OrganizerApprovalQueue
      organizers={data?.items ?? []}
      total={data?.meta.total ?? 0}
      viewAllHref={ADMIN_ROUTES.organizers}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
