"use client";

import { useGetSpeakerRegistrationsChart } from "../../hooks/useGetSpeakerRegistrationsChart";
import { RegistrationsTrendCard } from "./RegistrationsTrendCard";

/** The registrations chart with its own request, independent of the other blocks. */
export function SpeakerChartBlock() {
  const { data, isPending, isError, error, refetch } =
    useGetSpeakerRegistrationsChart();

  return (
    <RegistrationsTrendCard
      chart={data}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
