"use client";

import { useGetSpeakerKpis } from "../../hooks/useGetSpeakerKpis";
import { useGetSpeakerTodos } from "../../hooks/useGetSpeakerTodos";
import { SpeakerKpiCards } from "./SpeakerKpiCards";

/**
 * The KPI cards with their own request: ONE call for the numbers (the server counts them
 * together). The "Open to-dos" card reuses the to-do list's request (same hook, same key, so no
 * extra call); while that one loads or fails the card shows a dash and the others stay.
 */
export function SpeakerKpisBlock() {
  const { data, isPending, isError, error, refetch } = useGetSpeakerKpis();
  const todos = useGetSpeakerTodos();

  return (
    <SpeakerKpiCards
      kpis={data}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
      openTodos={todos.data ? todos.data.length : null}
    />
  );
}
