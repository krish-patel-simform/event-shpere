"use client";

import { CalendarCheck, CalendarPlus } from "lucide-react";
import { Button } from "@/src/core/ui";

/**
 * The "Add to my agenda" control for a session page or a programme list. It only says whether the
 * session is in the person's agenda and asks to change it: the page owns the state (and, later,
 * the API call). It never books a seat.
 */
export function AddToAgendaButton({
  sessionTitle,
  inAgenda,
  onToggle,
  disabled = false,
  isPending = false,
}: {
  sessionTitle: string;
  inAgenda: boolean;
  onToggle: () => void;
  /** The session is cancelled, or the person is offline. */
  disabled?: boolean;
  isPending?: boolean;
}) {
  return (
    <Button
      variant={inAgenda ? "secondary" : "primary"}
      aria-pressed={inAgenda}
      aria-label={
        inAgenda
          ? `In my agenda: ${sessionTitle}. Remove`
          : `Add to my agenda: ${sessionTitle}`
      }
      disabled={disabled}
      isPending={isPending}
      onClick={onToggle}
    >
      {inAgenda ? (
        <CalendarCheck aria-hidden="true" className="size-4" />
      ) : (
        <CalendarPlus aria-hidden="true" className="size-4" />
      )}
      {inAgenda ? "In my agenda" : "Add to my agenda"}
    </Button>
  );
}
