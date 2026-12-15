"use client";

import { useGetPublishReadiness } from "../../hooks/useGetPublishReadiness";
import { PublishReadinessCard } from "./PublishReadinessCard";

/** "Ready to publish?" with its own request, independent of the other blocks. */
export function PublishReadinessBlock() {
  const { data, isPending, isError, error, refetch } = useGetPublishReadiness();

  return (
    <PublishReadinessCard
      readiness={data}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
