import type { QueryClient } from "@tanstack/react-query";

/** One place for the keys of the agenda feature. */
export const agendaQueryKeys = {
  all: ["agenda"] as const,
  /** The signed-in user's whole agenda. */
  mine: ["agenda", "mine"] as const,
  /** The sessions the user can still plan (registered events, not over, a month ahead). */
  plannable: ["agenda", "plannable"] as const,
};

/**
 * After any change to the agenda: the agenda and the programme's "in my agenda" marks are read
 * again. Both are private and never cached by the CDN, so a refetch always gets the answer.
 */
export function invalidateAgenda(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: agendaQueryKeys.all });
}
