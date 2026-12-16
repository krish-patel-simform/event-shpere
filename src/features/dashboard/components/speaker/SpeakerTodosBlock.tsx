"use client";

import { useGetSpeakerTodos } from "../../hooks/useGetSpeakerTodos";
import { SpeakerTodoCard } from "./SpeakerTodoCard";

/**
 * The to-do list with its own request. The KPI row's "Open to-dos" card reads the same query (same
 * hook, same key), so the list is fetched once.
 */
export function SpeakerTodosBlock() {
  const { data, isPending, isError, error, refetch } = useGetSpeakerTodos();

  return (
    <SpeakerTodoCard
      todos={data ?? []}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
